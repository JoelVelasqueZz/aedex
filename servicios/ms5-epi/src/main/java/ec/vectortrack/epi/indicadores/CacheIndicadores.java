package ec.vectortrack.epi.indicadores;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.Cursor;
import org.springframework.data.redis.core.ScanOptions;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

/** {@code cache:indicadores:{zona}:{semana}}. Si Redis falla, se responde desde MongoDB. */
@Component
public class CacheIndicadores {

    private static final Logger LOG = LoggerFactory.getLogger(CacheIndicadores.class);

    private final StringRedisTemplate redis;
    private final ObjectMapper json;
    private final Duration ttl;

    public CacheIndicadores(StringRedisTemplate redis, ObjectMapper json,
            @Value("${app.cache.ttl-segundos}") long ttlSegundos) {
        this.redis = redis;
        this.json = json;
        this.ttl = Duration.ofSeconds(ttlSegundos);
    }

    public static String clave(String zona, String semana) {
        return "cache:indicadores:" + zona + ":" + semana;
    }

    /** Devuelve una posición por clave; null donde no hay valor. */
    List<Fila> leer(List<String> claves) {
        List<Fila> filas = new ArrayList<>(Collections.nCopies(claves.size(), (Fila) null));
        try {
            List<String> valores = redis.opsForValue().multiGet(claves);
            for (int i = 0; valores != null && i < valores.size(); i++) {
                if (valores.get(i) != null) {
                    filas.set(i, json.readValue(valores.get(i), Fila.class));
                }
            }
        } catch (DataAccessException | JsonProcessingException e) {
            LOG.warn("Caché no disponible: {}", e.getMessage());
        }
        return filas;
    }

    void guardar(Fila fila) {
        try {
            redis.opsForValue().set(clave(fila.zonaId(), fila.semana()), json.writeValueAsString(fila), ttl);
        } catch (DataAccessException | JsonProcessingException e) {
            LOG.warn("No se guardó en la caché: {}", e.getMessage());
        }
    }

    public void borrar(String zona, String semana) {
        redis.delete(clave(zona, semana));
    }

    public void borrarZona(String zona) {
        String patron = "cache:indicadores:" + zona.replaceAll("([*?\\[\\]\\\\])", "\\\\$1") + ":*";
        try (Cursor<String> claves = redis.scan(ScanOptions.scanOptions().match(patron).count(500).build())) {
            claves.forEachRemaining(redis::delete);
        }
    }
}
