package ec.vectortrack.auth.autenticacion;

import com.fasterxml.jackson.annotation.JsonInclude;
import ec.vectortrack.auth.usuario.Rol;
import ec.vectortrack.auth.usuario.Usuario;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public final class Dtos {

    private Dtos() {
    }

    public record Registro(
            @NotBlank @Size(max = 120) String nombre,
            @NotBlank @Email @Size(max = 160) String email,
            @NotBlank @Size(min = 8, max = 72) String password) {
    }

    public record NuevoUsuario(
            @NotBlank @Size(max = 120) String nombre,
            @NotBlank @Email @Size(max = 160) String email,
            @NotBlank @Size(min = 8, max = 72) String password,
            @NotNull Rol rol) {
    }

    public record CambioNombre(@NotBlank @Size(max = 120) String nombre) {
    }

    public record CambioPassword(
            @NotBlank @Size(max = 72) String passwordActual,
            @NotBlank @Size(min = 8, max = 72) String passwordNueva) {
    }

    /**
     * Confirma una operación delicada (borrar la cuenta, el segundo factor) con la contraseña actual o, si la
     * cuenta está unida a Google, con un ID token recién emitido. Exactamente una de las dos.
     */
    public record Confirmacion(@Size(max = 72) String password, @Size(max = 4096) String googleToken) {
        @AssertTrue(message = "Envía la contraseña o la confirmación de Google, solo una")
        public boolean isUnaSolaForma() {
            return vacio(password) != vacio(googleToken);
        }

        public boolean conGoogle() {
            return !vacio(googleToken);
        }
    }

    /** `crear` solo abre una cuenta de ciudadanía; `password` solo sirve para unir una cuenta que ya existe. */
    public record EntrarGoogle(
            @NotBlank @Size(max = 4096) String googleToken,
            boolean crear,
            @Size(max = 72) String password) {
    }

    /** Lo que panel y app necesitan para mostrar el botón. Sin credenciales, solo `activo: false`. */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record InicioGoogle(boolean activo, String clientId, String nonce) {
        static InicioGoogle apagado() {
            return new InicioGoogle(false, null, null);
        }
    }

    private static boolean vacio(String s) {
        return s == null || s.isBlank();
    }

    public record Login(@NotBlank String email, @NotBlank String password) {
    }

    public record Token(String accessToken, String tokenType, long expiresIn) {
    }

    public record Perfil(Long id, String nombre, String email, Rol rol, boolean tienePassword, boolean tieneGoogle) {
        static Perfil de(Usuario u) {
            return new Perfil(u.getId(), u.getNombre(), u.getEmail(), u.getRol(),
                    u.getPasswordHash() != null, u.getGoogleSub() != null);
        }
    }
}
