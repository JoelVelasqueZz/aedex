package ec.vectortrack.auth.autenticacion;

import java.security.SecureRandom;
import java.time.Duration;
import java.util.Base64;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/**
 * Números de un solo uso (`auth:google:nonce:{n}`): el servidor entrega uno, Google lo firma dentro del
 * token y aquí se gasta. Un token robado o repetido no vuelve a servir. Sin Redis no hay inicio con Google;
 * el de correo y contraseña sigue igual.
 */
@Component
public class NoncesGoogle {

    private static final Logger log = LoggerFactory.getLogger(NoncesGoogle.class);
    static final Duration VIGENCIA = Duration.ofMinutes(30);
    private static final String PREFIJO = "auth:google:nonce:";

    private final StringRedisTemplate redis;
    private final SecureRandom azar = new SecureRandom();

    public NoncesGoogle(StringRedisTemplate redis) {
        this.redis = redis;
    }

    Optional<String> crear() {
        byte[] bytes = new byte[32];
        azar.nextBytes(bytes);
        String nonce = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        try {
            redis.opsForValue().set(PREFIJO + nonce, "1", VIGENCIA);
            return Optional.of(nonce);
        } catch (DataAccessException e) {
            log.warn("Redis no responde: el inicio con Google queda apagado");
            return Optional.empty();
        }
    }

    /** Lanza 401 si no lo entregó este servidor, ya se gastó o venció. */
    void exigir(String nonce) {
        try {
            if (!Boolean.TRUE.equals(redis.hasKey(PREFIJO + nonce))) {
                throw VerificadorGoogle.invalido();
            }
        } catch (DataAccessException e) {
            throw sinRedis();
        }
    }

    /** Lo borra: solo uno de dos usos simultáneos lo consigue. */
    void gastar(String nonce) {
        try {
            if (!Boolean.TRUE.equals(redis.delete(PREFIJO + nonce))) {
                throw VerificadorGoogle.invalido();
            }
        } catch (DataAccessException e) {
            throw sinRedis();
        }
    }

    private static ResponseStatusException sinRedis() {
        return new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "El inicio con Google no está disponible ahora");
    }
}
