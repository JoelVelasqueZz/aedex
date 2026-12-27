package ec.vectortrack.auth.segundofactor;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import ec.vectortrack.auth.autenticacion.Dtos;
import jakarta.validation.Valid;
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


    record Codigo(@NotBlank @Size(max = 20) String codigo) {
    }

    /** La persona (ver `Confirmacion`) y además un código: el de la app o uno de recuperación. */
    record Desactivacion(String password, String googleToken, @Size(max = 20) String codigo,
            @Size(max = 40) String recuperacion) {
        @Valid
        public Dtos.Confirmacion getPersona() {
            return new Dtos.Confirmacion(password, googleToken);
        }

        @AssertTrue(message = "Envía el código de la app o uno de recuperación, solo uno")
        public boolean isUnSoloCodigo() {
            return vacio(codigo) != vacio(recuperacion);
        }
    }

    record Regeneracion(String password, String googleToken, @NotBlank @Size(max = 20) String codigo) {
        @Valid
        public Dtos.Confirmacion getPersona() {
            return new Dtos.Confirmacion(password, googleToken);
        }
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
