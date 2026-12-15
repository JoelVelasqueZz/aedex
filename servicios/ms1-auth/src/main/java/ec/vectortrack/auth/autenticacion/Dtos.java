package ec.vectortrack.auth.autenticacion;

import ec.vectortrack.auth.usuario.Rol;
import ec.vectortrack.auth.usuario.Usuario;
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

    public record Login(@NotBlank String email, @NotBlank String password) {
    }

    public record Token(String accessToken, String tokenType, long expiresIn) {
    }

    public record Perfil(Long id, String nombre, String email, Rol rol) {
        static Perfil de(Usuario u) {
            return new Perfil(u.getId(), u.getNombre(), u.getEmail(), u.getRol());
        }
    }
}
