package ec.vectortrack.auth.autenticacion;

import ec.vectortrack.auth.usuario.Usuario;
import ec.vectortrack.auth.usuario.UsuarioRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * Emite el token con la fila bloqueada en modo compartido: si alguien está cambiando ese usuario, espera.
 * Así el token lleva el rol viejo y queda antes del corte, o el nuevo y queda después; nunca una mezcla.
 */
@Component
public class EmisorTokens {

    private final UsuarioRepository usuarios;
    private final JwtService jwt;

    public EmisorTokens(UsuarioRepository usuarios, JwtService jwt) {
        this.usuarios = usuarios;
        this.jwt = jwt;
    }

    /** Llamar solo después de comprobar la contraseña. */
    @Transactional
    public Dtos.Token emitir(Long id) {
        Usuario usuario = usuarios.leerSinCambios(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Credenciales inválidas"));
        if (!usuario.isActivo()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Tu cuenta está desactivada");
        }
        return new Dtos.Token(jwt.emitir(usuario), "Bearer", jwt.expiraEnSegundos());
    }
}
