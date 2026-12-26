package ec.vectortrack.auth.autenticacion;

import ec.vectortrack.auth.usuario.Rol;
import ec.vectortrack.auth.usuario.Usuario;
import ec.vectortrack.auth.usuario.UsuarioRepository;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.function.Consumer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class AuthService {

    /** BCrypt solo usa los primeros 72 bytes. */
    private static final int MAX_BYTES_PASSWORD = 72;

    private final UsuarioRepository usuarios;
    private final PasswordEncoder encoder;
    private final EmisorTokens tokens;
    private final LimitadorIntentos limitador;
    private final String hashSenuelo;
    private static final Logger log = LoggerFactory.getLogger(AuthService.class);

    public AuthService(UsuarioRepository usuarios, PasswordEncoder encoder, JwtService jwt) {
        this(usuarios, encoder, new EmisorTokens(usuarios, jwt), new LimitadorIntentos());
    }

    @Autowired
    public AuthService(UsuarioRepository usuarios, PasswordEncoder encoder, EmisorTokens tokens, LimitadorIntentos limitador) {
        this.limitador = limitador;
        this.usuarios = usuarios;
        this.encoder = encoder;
        this.tokens = tokens;
        this.hashSenuelo = encoder.encode("sin-usuario");
    }

    public Dtos.Perfil crear(String nombre, String email, String password, Rol rol) {
        if (excedeLimite(password)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "La contraseña es demasiado larga");
        }
        String correo = normalizar(email);
        if (usuarios.existsByEmail(correo)) {
            throw emailRepetido();
        }
        try {
            Usuario nuevo = new Usuario(nombre.trim(), correo, encoder.encode(password), rol);
            return Dtos.Perfil.de(usuarios.saveAndFlush(nuevo));
        } catch (DataIntegrityViolationException e) {
            // Dos registros simultáneos con el mismo email
            throw emailRepetido();
        }
    }

    public Dtos.Token login(String email, String password) {
        Usuario usuario = usuarios.findByEmail(normalizar(email)).orElse(null);
        // Se compara siempre, para no delatar por tiempo si el email existe o no tiene contraseña
        boolean sinClave = usuario == null || usuario.getPasswordHash() == null;
        String hash = sinClave ? hashSenuelo : usuario.getPasswordHash();
        boolean coincide = !excedeLimite(password) && encoder.matches(password, hash);
        if (sinClave || !coincide) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Credenciales inválidas");
        }
        // Que está desactivada solo se dice con la contraseña correcta: así no revela qué correos existen
        return tokens.emitir(usuario.getId());
    }

    public Dtos.Perfil perfil(Long id) {
        return usuarios.findById(id)
                .filter(Usuario::isActivo)
                .map(Dtos.Perfil::de)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Usuario no disponible"));
    }

    /** En una transacción: leer y guardar por separado volvería a escribir `activo` y `rol` antiguos. */
    @Transactional
    public Dtos.Perfil renombrar(Long id, String nombre) {
        Usuario u = activo(id);
        u.renombrar(nombre.trim());
        return Dtos.Perfil.de(usuarios.saveAndFlush(u));
    }

    @Transactional
    public void cambiarPassword(Long id, String actual, String nueva) {
        if (excedeLimite(nueva)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "La contraseña es demasiado larga");
        }
        Usuario u = activo(id);
        confirmar(u, actual);
        if (encoder.matches(nueva, u.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "La contraseña nueva debe ser distinta de la actual");
        }
        u.cambiarPasswordHash(encoder.encode(nueva));
        usuarios.saveAndFlush(u);
        log.info("contraseña cambiada, usuario {}", id);
    }

    /** Comprueba la contraseña sin cambiar nada (la app lo pide antes de borrar los reportes). */
    public void verificar(Long id, String password) {
        confirmar(activo(id), password);
    }

    /**
     * Borra la cuenta de una persona con rol CIUDADANO. El personal lo pide a la administración.
     * Se puede repetir: si la cuenta ya no está, responde igual que la primera vez.
     * `confirmacion` comprueba la contraseña o la cuenta de Google y lanza si no vale.
     */
    public void borrarCuenta(Long id, String rolDelToken, Consumer<Usuario> confirmacion) {
        if (!Rol.CIUDADANO.name().equals(rolDelToken)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "El personal pide la baja de su cuenta a la administración");
        }
        Usuario u = usuarios.findById(id).orElse(null);
        if (u == null) {
            return;
        }
        if (u.getRol() != Rol.CIUDADANO) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "El personal pide la baja de su cuenta a la administración");
        }
        confirmacion.accept(u);
        usuarios.deleteById(id);
        limitador.acierto(id);
        log.info("cuenta de ciudadanía borrada, usuario {}", id);
    }

    Usuario activo(Long id) {
        return usuarios.findById(id)
                .filter(Usuario::isActivo)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Usuario no disponible"));
    }

    /** Contraseña actual correcta, con tope de intentos fallidos. Un fallo responde 403, no 401: la sesión sigue. */
    void confirmar(Usuario u, String password) {
        if (limitador.bloqueado(u.getId())) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Demasiados intentos. Espera unos minutos");
        }
        if (excedeLimite(password) || u.getPasswordHash() == null || !encoder.matches(password, u.getPasswordHash())) {
            limitador.fallo(u.getId());
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Contraseña incorrecta");
        }
        limitador.acierto(u.getId());
    }

    public static String normalizar(String email) {
        return email.trim().toLowerCase(Locale.ROOT);
    }

    private static boolean excedeLimite(String password) {
        return password.getBytes(StandardCharsets.UTF_8).length > MAX_BYTES_PASSWORD;
    }

    private static ResponseStatusException emailRepetido() {
        return new ResponseStatusException(HttpStatus.CONFLICT, "El email ya está registrado");
    }
}
