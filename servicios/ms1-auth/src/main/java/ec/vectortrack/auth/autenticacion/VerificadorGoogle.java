package ec.vectortrack.auth.autenticacion;

import ec.vectortrack.auth.errores.Errores;
import java.time.Duration;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.server.ResponseStatusException;

/**
 * Comprueba el ID token de Google en el servidor: firma con las claves públicas de Google, `aud`, `iss`,
 * vencimiento y correo verificado. Nada de lo que diga la app se toma por bueno.
 * No es un bean `JwtDecoder` a propósito: el de la API solo acepta los tokens propios.
 */
@Component
public class VerificadorGoogle {

    private static final Logger log = LoggerFactory.getLogger(VerificadorGoogle.class);
    private static final List<String> EMISORES = List.of("https://accounts.google.com", "accounts.google.com");

    /** Lo único que se toma de Google. */
    record Identidad(String sub, String email, String nombre, String nonce) {
    }

    private final String clientId;
    private final NimbusJwtDecoder decoder;

    public VerificadorGoogle(
            @Value("${app.google.client-id:}") String clientId,
            @Value("${app.google.jwks-uri:https://www.googleapis.com/oauth2/v3/certs}") String jwksUri) {
        this.clientId = clientId.trim();
        // Sin tiempos de espera, una red caída dejaría colgada la petición
        SimpleClientHttpRequestFactory red = new SimpleClientHttpRequestFactory();
        red.setConnectTimeout(Duration.ofSeconds(3));
        red.setReadTimeout(Duration.ofSeconds(3));
        this.decoder = NimbusJwtDecoder.withJwkSetUri(jwksUri).restOperations(new RestTemplate(red)).build();
        OAuth2TokenValidator<Jwt> paraNosotros = jwt ->
                EMISORES.contains(jwt.getClaimAsString("iss"))
                        && jwt.getAudience() != null && jwt.getAudience().contains(this.clientId)
                        && jwt.getExpiresAt() != null
                        ? OAuth2TokenValidatorResult.success()
                        : OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token"));
        this.decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(new JwtTimestampValidator(), paraNosotros));
    }

    String clientId() {
        return clientId;
    }

    boolean activo() {
        return !clientId.isEmpty();
    }

    Identidad verificar(String token) {
        if (!activo()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "El inicio con Google no está disponible");
        }
        Jwt jwt;
        try {
            jwt = decoder.decode(token);
        } catch (BadJwtException e) {
            throw invalido();
        } catch (JwtException e) {
            log.warn("No se pudieron leer las claves públicas de Google");
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "No se pudo comprobar con Google. Inténtalo más tarde");
        }
        String sub = jwt.getSubject();
        String email = jwt.getClaimAsString("email");
        String nonce = jwt.getClaimAsString("nonce");
        if (sub == null || sub.isBlank() || sub.length() > 255 || email == null || email.isBlank() || nonce == null) {
            throw invalido();
        }
        if (!Boolean.TRUE.equals(jwt.getClaimAsBoolean("email_verified"))) {
            throw Errores.con(HttpStatus.FORBIDDEN, "CORREO_SIN_VERIFICAR", "Google no ha verificado ese correo");
        }
        return new Identidad(sub, AuthService.normalizar(email), jwt.getClaimAsString("name"), nonce);
    }

    static ResponseStatusException invalido() {
        return new ResponseStatusException(HttpStatus.UNAUTHORIZED, "No se pudo verificar la cuenta de Google. Vuelve a intentarlo");
    }
}
