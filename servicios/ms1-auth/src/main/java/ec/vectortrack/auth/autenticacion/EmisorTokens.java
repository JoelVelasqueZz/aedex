package ec.vectortrack.auth.autenticacion;

import ec.vectortrack.auth.usuario.Usuario;
import ec.vectortrack.auth.usuario.UsuarioRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * Emite el token con la fila bloqueada en modo compartido: si alguien está cambiando ese usuario, espera.
 * Así el token lleva el rol viejo y queda antes del corte, o el nuevo y queda después; nunca una mezcla.
 * Es el único sitio donde se emiten, así que ninguna forma de entrar se salta el segundo factor.
 */
@Component
public class EmisorTokens {

    private final UsuarioRepository usuarios;
    private final JwtService jwt;
    private final PasoExtra paso;

    @Autowired
    public EmisorTokens(UsuarioRepository usuarios, JwtService jwt, PasoExtra paso) {
        this.usuarios = usuarios;
        this.jwt = jwt;
        this.paso = paso;
    }

    /** Sin segundo factor: solo para las pruebas unitarias de este paquete. */
    EmisorTokens(UsuarioRepository usuarios, JwtService jwt) {
        this(usuarios, jwt, (u, google) -> {
        });
    }

    /** Llamar solo después de comprobar la contraseña o el token de Google. */
    @Transactional
    public Dtos.Token emitir(Long id) {
        Usuario usuario = vigente(id);
        paso.exigir(usuario, null);
        return token(usuario);
    }

    /** Solo para quien acaba de comprobar el segundo factor. */
    @Transactional
    public Dtos.Token emitirTrasSegundoFactor(Long id) {
        return token(vigente(id));
    }

    private Usuario vigente(Long id) {
        Usuario usuario = usuarios.leerSinCambios(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Credenciales inválidas"));
        if (!usuario.isActivo()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Tu cuenta está desactivada");
        }
        return usuario;
    }

    private Dtos.Token token(Usuario usuario) {
        return new Dtos.Token(jwt.emitir(usuario), "Bearer", jwt.expiraEnSegundos());
    }
}
