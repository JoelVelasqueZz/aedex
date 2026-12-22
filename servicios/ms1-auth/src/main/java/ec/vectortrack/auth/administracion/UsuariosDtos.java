package ec.vectortrack.auth.administracion;

import com.fasterxml.jackson.annotation.JsonProperty;
import ec.vectortrack.auth.usuario.Rol;
import ec.vectortrack.auth.usuario.Usuario;
import java.time.Instant;
import java.util.List;

public final class UsuariosDtos {

    private UsuariosDtos() {
    }

    /** Lo que ve la administración. El hash de la contraseña no sale nunca. */
    public record UsuarioAdmin(Long id, String nombre, String email, Rol rol, boolean activo,
            @JsonProperty("creado_en") Instant creadoEn) {
        static UsuarioAdmin de(Usuario u) {
            return new UsuarioAdmin(u.getId(), u.getNombre(), u.getEmail(), u.getRol(), u.isActivo(), u.getCreadoEn());
        }
    }

    public record Pagina(List<UsuarioAdmin> items, int pagina, int tamano, long total) {
    }

    /** Solo cambia lo que venga. */
    public record Cambio(Boolean activo, Rol rol) {
    }

    /** Lo único que se expone a supervisión. */
    public record Nombre(Long id, String nombre) {
    }
}
