package ec.vectortrack.auth.segundofactor;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;

final class SegundoFactorDtos {

    private SegundoFactorDtos() {
    }

    record Ticket(@NotBlank @Size(max = 100) String pendiente) {
    }

    /** El código de la app o uno de recuperación, solo uno. */
    record Verificacion(@NotBlank @Size(max = 100) String pendiente, @Size(max = 20) String codigo,
            @Size(max = 40) String recuperacion) {
        @AssertTrue(message = "Envía el código de la app o uno de recuperación, solo uno")
        public boolean isUnSoloCodigo() {
            return vacio(codigo) != vacio(recuperacion);
        }
    }

    record ConfirmacionAlta(@NotBlank @Size(max = 100) String pendiente, @NotBlank @Size(max = 20) String codigo) {
    }

    record Password(@NotBlank @Size(max = 72) String password) {
    }

    record Codigo(@NotBlank @Size(max = 20) String codigo) {
    }

    record Desactivacion(@NotBlank @Size(max = 72) String password, @Size(max = 20) String codigo,
            @Size(max = 40) String recuperacion) {
        @AssertTrue(message = "Envía el código de la app o uno de recuperación, solo uno")
        public boolean isUnSoloCodigo() {
            return vacio(codigo) != vacio(recuperacion);
        }
    }

    record Regeneracion(@NotBlank @Size(max = 72) String password, @NotBlank @Size(max = 20) String codigo) {
    }

    /** Lo que se muestra una vez para configurar la app autenticadora. */
    record Alta(String secreto, String uri) {
    }

    /** Los códigos de recuperación, también una sola vez. */
    record Codigos(List<String> codigosRecuperacion) {
    }

    record SesionNueva(String accessToken, String tokenType, long expiresIn, List<String> codigosRecuperacion) {
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    record Estado(boolean disponible, boolean activo, Instant desde, Integer codigosRestantes, boolean obligatorio) {
    }

    record Desactivado(boolean activo, boolean sesionCerrada) {
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    record EstadoDeOtro(boolean activo, Instant desde) {
    }

    record Restablecido(boolean activo, @JsonProperty("sesion_cortada") boolean sesionCortada) {
    }

    private static boolean vacio(String s) {
        return s == null || s.isBlank();
    }
}
