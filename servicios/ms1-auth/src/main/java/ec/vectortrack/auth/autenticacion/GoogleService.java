package ec.vectortrack.auth.autenticacion;

import ec.vectortrack.auth.errores.Errores;
import ec.vectortrack.auth.usuario.Usuario;
import ec.vectortrack.auth.usuario.UsuarioRepository;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.ErrorResponseException;
import org.springframework.web.server.ResponseStatusException;

/**
 * Entrar con Google. Con Google solo se crean cuentas de ciudadanía y nunca se cambia un rol: el rol sale
 * siempre de la fila. Una cuenta que ya existe con contraseña se une solo si la persona la escribe una vez.
 * El nonce se gasta al completar, no al pedir la contraseña o la confirmación del alta.
 */
@Service
public class GoogleService {

    private static final Logger log = LoggerFactory.getLogger(GoogleService.class);

    private final VerificadorGoogle verificador;
    private final NoncesGoogle nonces;
    private final UsuarioRepository usuarios;
    private final EmisorTokens tokens;
    private final AuthService auth;
    private final PasoExtra paso;

    /** Sin segundo factor: solo para las pruebas unitarias de este paquete. */
    GoogleService(VerificadorGoogle verificador, NoncesGoogle nonces, UsuarioRepository usuarios,
            EmisorTokens tokens, AuthService auth) {
        this(verificador, nonces, usuarios, tokens, auth, (u, google) -> {
        });
    }

    @Autowired
    public GoogleService(VerificadorGoogle verificador, NoncesGoogle nonces, UsuarioRepository usuarios,
            EmisorTokens tokens, AuthService auth, PasoExtra paso) {
        this.paso = paso;
        this.verificador = verificador;
        this.nonces = nonces;
        this.usuarios = usuarios;
        this.tokens = tokens;
        this.auth = auth;
    }

    public Dtos.InicioGoogle inicio() {
        if (!verificador.activo()) {
            return Dtos.InicioGoogle.apagado();
        }
        return nonces.crear()
                .map(n -> new Dtos.InicioGoogle(true, verificador.clientId(), n))
                .orElseGet(Dtos.InicioGoogle::apagado);
    }

    public Dtos.Token entrar(String googleToken, boolean crear, String password) {
        VerificadorGoogle.Identidad quien = verificar(googleToken);

        Optional<Usuario> unida = usuarios.findByGoogleSub(quien.sub());
        if (unida.isPresent()) {
            nonces.gastar(quien.nonce());
            return tokens.emitir(unida.get().getId());
        }
        Usuario mismoCorreo = usuarios.findByEmail(quien.email()).orElse(null);
        if (mismoCorreo != null) {
            return unirYEntrar(mismoCorreo, quien, password);
        }
        if (!crear) {
            throw Errores.con(HttpStatus.NOT_FOUND, "SIN_CUENTA", "No hay una cuenta con ese correo");
        }
        return crearYEntrar(quien);
    }

    /**
     * Para borrar la cuenta sin contraseña: el token debe ser de la cuenta de Google unida a ella.
     * Un fallo responde 403, no 401: la sesión de AEDEX sigue siendo válida.
     */
    void confirmar(Usuario u, String googleToken, boolean gastar) {
        try {
            VerificadorGoogle.Identidad quien = verificar(googleToken);
            if (!quien.sub().equals(u.getGoogleSub())) {
                throw Errores.con(HttpStatus.FORBIDDEN, "OTRA_CUENTA_GOOGLE", "Esa no es la cuenta de Google con la que entras en AEDEX");
            }
            if (gastar) {
                nonces.gastar(quien.nonce());
            }
        } catch (ResponseStatusException e) {
            if (e.getStatusCode() != HttpStatus.UNAUTHORIZED) {
                throw e;
            }
            throw Errores.con(HttpStatus.FORBIDDEN, "GOOGLE_NO_VALIDO", "No se pudo confirmar con Google. Vuelve a intentarlo");
        }
    }

    private VerificadorGoogle.Identidad verificar(String googleToken) {
        VerificadorGoogle.Identidad quien = verificador.verificar(googleToken);
        nonces.exigir(quien.nonce());
        return quien;
    }

    private Dtos.Token unirYEntrar(Usuario u, VerificadorGoogle.Identidad quien, String password) {
        if (u.getGoogleSub() != null) {
            throw otraCuenta();
        }
        if (password == null || password.isBlank()) {
            throw Errores.con(HttpStatus.CONFLICT, "CORREO_CON_CUENTA",
                    "Ese correo ya tiene una cuenta. Escribe su contraseña para unirla con Google");
        }
        try {
            auth.confirmar(u, password);
        } catch (ResponseStatusException e) {
            if (e.getStatusCode() != HttpStatus.FORBIDDEN) {
                throw e;
            }
            throw Errores.con(HttpStatus.FORBIDDEN, "PASSWORD_INCORRECTA", "Contraseña incorrecta");
        }
        // Que está desactivada solo se dice con la contraseña correcta, y entonces no se une
        if (!u.isActivo()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Tu cuenta está desactivada");
        }
        nonces.gastar(quien.nonce());
        // Con segundo factor, la cuenta de Google se une cuando el código sea correcto, no antes
        paso.exigir(u, quien.sub());
        if (usuarios.unirGoogle(u.getId(), quien.sub()) == 0) {
            throw otraCuenta();
        }
        log.info("cuenta unida con Google, usuario {}", u.getId());
        return tokens.emitir(u.getId());
    }

    private Dtos.Token crearYEntrar(VerificadorGoogle.Identidad quien) {
        if (quien.email().length() > 160) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "El correo es demasiado largo");
        }
        nonces.gastar(quien.nonce());
        Long id;
        try {
            id = usuarios.saveAndFlush(Usuario.deGoogle(nombreDe(quien), quien.email(), quien.sub())).getId();
            log.info("cuenta creada con Google, usuario {}", id);
        } catch (DataIntegrityViolationException e) {
            // Otra petición la creó a la vez: entra en la que quedó, si es de esta misma cuenta de Google
            id = usuarios.findByGoogleSub(quien.sub()).map(Usuario::getId)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.CONFLICT, "El email ya está registrado"));
        }
        return tokens.emitir(id);
    }

    private static String nombreDe(VerificadorGoogle.Identidad quien) {
        String nombre = quien.nombre() == null ? "" : quien.nombre().trim();
        if (nombre.isEmpty()) {
            nombre = quien.email().split("@")[0];
        }
        return nombre.length() > 120 ? nombre.substring(0, 120) : nombre;
    }

    private static ErrorResponseException otraCuenta() {
        return Errores.con(HttpStatus.CONFLICT, "OTRA_CUENTA_GOOGLE", "Esa cuenta ya está unida a otra cuenta de Google");
    }
}
