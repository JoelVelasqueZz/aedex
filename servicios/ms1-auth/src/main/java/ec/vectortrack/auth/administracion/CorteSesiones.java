package ec.vectortrack.auth.administracion;

import ec.vectortrack.auth.autenticacion.JwtService;
import java.time.Duration;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.connection.RedisConnection;
import org.springframework.data.redis.core.RedisCallback;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/**
 * Anota en Redis `auth:corte:{id}`: el gateway rechaza los tokens de esa persona emitidos hasta ese
 * milisegundo. Caduca cuando ya no puede quedar ninguno vigente.
 */
@Component
public class CorteSesiones {

    private static final Logger log = LoggerFactory.getLogger(CorteSesiones.class);
    private static final Duration MARGEN = Duration.ofMinutes(5);
    private static final int INTENTOS_AL_ARRANCAR = 10;

    /** Un corte nunca retrocede, aunque dos cambios lleguen a Redis en otro orden. */
    private static final RedisScript<Long> ANOTAR = RedisScript.of("""
            local actual = tonumber(redis.call('GET', KEYS[1]) or '0')
            if actual < tonumber(ARGV[1]) then redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[2]) end
            return 1""", Long.class);

    private final StringRedisTemplate redis;
    private final long caducidad;

    public CorteSesiones(StringRedisTemplate redis, JwtService jwt) {
        this.redis = redis;
        this.caducidad = jwt.expiraEnSegundos() + MARGEN.toSeconds();
    }

    /** `false` si Redis no responde: el cambio vale igual, pero el token sigue hasta que venza. */
    public boolean cortar(long id, long momentoMs) {
        try {
            redis.execute(ANOTAR, List.of("auth:corte:" + id), String.valueOf(momentoMs), String.valueOf(caducidad));
            return true;
        } catch (DataAccessException e) {
            log.warn("Redis no responde: la sesión del usuario {} no se pudo cortar", id);
            return false;
        }
    }

    /** El corte anotado, o 0. Lanza 503 sin Redis: quien pregunta no puede dar por bueno lo que no sabe. */
    public long corte(long id) {
        try {
            String v = redis.opsForValue().get("auth:corte:" + id);
            return v == null ? 0 : Long.parseLong(v);
        } catch (DataAccessException e) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "No disponible ahora. Inténtalo más tarde");
        }
    }

    /** Solo informa, sin frenar el arranque: iniciar sesión no depende de Redis. */
    @EventListener(ApplicationReadyEvent.class)
    void comprobar() {
        Thread.ofVirtual().name("redis-ping").start(() -> {
            for (int i = 0; i < INTENTOS_AL_ARRANCAR; i++) {
                try {
                    redis.execute((RedisCallback<String>) RedisConnection::ping);
                    log.info("Redis disponible para el corte de sesiones");
                    return;
                } catch (DataAccessException e) {
                    try {
                        Thread.sleep(2000);
                    } catch (InterruptedException fin) {
                        return;
                    }
                }
            }
            log.warn("Redis no responde: al desactivar a alguien su sesión no se cortará");
        });
    }
}
