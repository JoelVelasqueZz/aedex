package ec.vectortrack.auth.administracion;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.annotation.JsonUnwrapped;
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

    /** Respuesta a un cambio. `sesion_cortada` solo va si había que cortar; `false`: Redis no respondió. */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record UsuarioCambiado(@JsonUnwrapped UsuarioAdmin usuario, @JsonProperty("sesion_cortada") Boolean sesionCortada) {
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
