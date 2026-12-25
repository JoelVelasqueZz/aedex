package ec.vectortrack.auth.segundofactor;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.stereotype.Component;

/**
 * Lo que dura minutos, en Redis: el ingreso a medias (`auth:2fa:pendiente:{sha256}`), el alta sin confirmar
 * (`auth:2fa:alta:{id}`, cifrada) y los fallos (`auth:2fa:fallos:{id}` seguidos y `auth:2fa:diario:{id}` en 24
 * horas). Sin Redis no se entra con segundo factor.
 */
@Component
class AlmacenTemporal {

    private static final Logger log = LoggerFactory.getLogger(AlmacenTemporal.class);

    static final Duration VIGENCIA = Duration.ofMinutes(5);
    static final Duration VIGENCIA_ALTA = Duration.ofMinutes(10);
    static final Duration BLOQUEO = Duration.ofMinutes(15);
    static final int MAX_FALLOS = 5;
    /** Tope de códigos errados en 24 horas: con él, quien tenga la contraseña no puede ir probando. */
    static final Duration VENTANA_DIA = Duration.ofHours(24);
    static final int MAX_FALLOS_DIA = 15;

    private static final String PENDIENTE = "auth:2fa:pendiente:";
    private static final String ALTA = "auth:2fa:alta:";
    private static final String FALLOS = "auth:2fa:fallos:";
    private static final String DIARIO = "auth:2fa:diario:";

    /**
     * Cuenta el intento antes de comprobarlo, en los 5 seguidos y en el tope del día; lo que no se llega a
     * comprobar no cuenta. Devuelve {se comprueba, segundos de espera (0 si fallar no detiene la cuenta)}.
     */
    @SuppressWarnings("rawtypes")
    private static final RedisScript<List> CONTAR = RedisScript.of("""
            local tope = tonumber(ARGV[4])
            if tonumber(redis.call('GET', KEYS[2]) or '0') >= tope then return {0, redis.call('TTL', KEYS[2])} end
            local seguidos = tonumber(ARGV[2])
            local n = redis.call('INCR', KEYS[1])
            if n == 1 or n == seguidos then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
            if n > seguidos then return {0, redis.call('TTL', KEYS[1])} end
            local dia = redis.call('INCR', KEYS[2])
            if dia == 1 or dia == tope then redis.call('EXPIRE', KEYS[2], ARGV[3]) end
            if dia == tope then return {1, redis.call('TTL', KEYS[2])} end
            if n == seguidos then return {1, redis.call('TTL', KEYS[1])} end
            return {1, 0}""", List.class);

    /** Un código bueno no gasta el tope del día. No crea la clave si ya no está. */
    private static final RedisScript<Long> DESCONTAR = RedisScript.of(
            "if redis.call('EXISTS', KEYS[1]) == 1 then return redis.call('DECR', KEYS[1]) end return 0", Long.class);

    enum Tipo {
        VERIFICAR, ALTA
    }

    record Pendiente(long usuarioId, Tipo tipo, String googleSub, long creadoMs) {
    }

    /** `espera`: si no se comprueba, lo que falta; si se comprueba, lo que costará fallar (0, nada aún). */
    record Intento(boolean seComprueba, long esperaSegundos) {
    }

    private final StringRedisTemplate redis;
    private final ObjectMapper json;
    private final SecureRandom azar = new SecureRandom();

    AlmacenTemporal(StringRedisTemplate redis, ObjectMapper json) {
        this.redis = redis;
        this.json = json;
    }

    /** El ticket es aleatorio y no es un JWT: no abre nada. Aquí solo se guarda su huella. */
    String crear(long usuario, Tipo tipo, String googleSub) {
        byte[] bytes = new byte[32];
        azar.nextBytes(bytes);
        String ticket = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        Pendiente p = new Pendiente(usuario, tipo, googleSub, System.currentTimeMillis());
        try {
            String valor = json.writeValueAsString(p);
            conRedis(() -> {
                redis.opsForValue().set(clavePendiente(ticket), valor, VIGENCIA);
                return null;
            });
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
        return ticket;
    }

    Optional<Pendiente> leer(String ticket) {
        String valor = conRedis(() -> redis.opsForValue().get(clavePendiente(ticket)));
        if (valor == null) {
            return Optional.empty();
        }
        try {
            return Optional.of(json.readValue(valor, Pendiente.class));
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Lo borra: solo uno de dos usos simultáneos lo consigue. */
    boolean gastar(String ticket) {
        return Boolean.TRUE.equals(conRedis(() -> redis.delete(clavePendiente(ticket))));
    }

    void guardarAlta(long usuario, byte[] secretoCifrado) {
        conRedis(() -> {
            redis.opsForValue().set(ALTA + usuario, Base64.getEncoder().encodeToString(secretoCifrado), VIGENCIA_ALTA);
            return null;
        });
    }

    Optional<byte[]> alta(long usuario) {
        String valor = conRedis(() -> redis.opsForValue().get(ALTA + usuario));
        return Optional.ofNullable(valor).map(Base64.getDecoder()::decode);
    }

    void borrarAlta(long usuario) {
        limpiar(ALTA + usuario);
    }

    /** Gasta un ticket cuando lo importante ya está guardado. El de un solo uso es {@link #gastar}. */
    void descartar(String ticket) {
        limpiar(clavePendiente(ticket));
    }

    Intento contar(long usuario) {
        List<?> r = conRedis(() -> redis.execute(CONTAR, List.of(FALLOS + usuario, DIARIO + usuario),
                String.valueOf(BLOQUEO.toSeconds()), String.valueOf(MAX_FALLOS),
                String.valueOf(VENTANA_DIA.toSeconds()), String.valueOf(MAX_FALLOS_DIA)));
        boolean seComprueba = ((Number) r.get(0)).longValue() == 1;
        long espera = ((Number) r.get(1)).longValue();
        return new Intento(seComprueba, seComprueba ? espera : Math.max(1, espera));
    }

    void acertado(long usuario) {
        limpiar(FALLOS + usuario);
        try {
            redis.execute(DESCONTAR, List.of(DIARIO + usuario));
        } catch (DataAccessException e) {
            log.warn("Redis no responde: un código bueno queda contado en el tope del día");
        }
    }

    /** Al restablecer: que no quede un alta a medias ni una espera. Si Redis no responde, caducan solas. */
    void olvidar(long usuario) {
        try {
            redis.delete(List.of(ALTA + usuario, FALLOS + usuario, DIARIO + usuario));
        } catch (DataAccessException e) {
            log.warn("Redis no responde: el segundo factor del usuario {} caducará solo", usuario);
        }
    }

    /** Limpieza que no puede tumbar lo ya hecho: si Redis no responde, la clave caduca sola. */
    private void limpiar(String clave) {
        try {
            redis.delete(clave);
        } catch (DataAccessException e) {
            log.warn("Redis no responde: una clave del segundo factor caducará sola");
        }
    }

    private static String clavePendiente(String ticket) {
        try {
            byte[] huella = MessageDigest.getInstance("SHA-256").digest(ticket.getBytes(StandardCharsets.UTF_8));
            return PENDIENTE + HexFormat.of().formatHex(huella);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static <T> T conRedis(Supplier<T> accion) {
        try {
            return accion.get();
        } catch (DataAccessException e) {
            throw AjustesSegundoFactor.noDisponible();
        }
    }
}
