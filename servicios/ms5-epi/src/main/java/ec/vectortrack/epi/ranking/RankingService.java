package ec.vectortrack.epi.ranking;

import ec.vectortrack.epi.indicadores.Conteos;
import ec.vectortrack.epi.indicadores.Fila;
import ec.vectortrack.epi.indicadores.IndicadoresService;
import ec.vectortrack.epi.semana.SemanaEpi;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.RedisOperations;
import org.springframework.data.redis.core.ScanOptions;
import org.springframework.data.redis.core.SessionCallback;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ZSetOperations.TypedTuple;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Service;

/**
 * Ranking de zonas por IPO en el sorted set {@code ranking:ipo:{semana}}. Es derivado: la fuente es
 * {@code conteos_huevos}. El puntaje de una zona se recalcula y se reemplaza (nunca se incrementa),
 * y una clave ausente se reconstruye entera, para que no quede un ranking a medias. Las escrituras
 * van en serie: se asume una sola instancia, como en el resto del servicio.
 */
@Service
public class RankingService {

    private static final Logger LOG = LoggerFactory.getLogger(RankingService.class);
    static final Duration TTL = Duration.ofDays(90);

    /** Solo toca una clave que ya existe. ARGV: zona y puntaje (vacío: quitar la zona). */
    private static final DefaultRedisScript<Long> ACTUALIZAR = new DefaultRedisScript<>("""
            if redis.call('EXISTS', KEYS[1]) == 0 then return 0 end
            if ARGV[2] == '' then redis.call('ZREM', KEYS[1], ARGV[1])
            else redis.call('ZADD', KEYS[1], ARGV[2], ARGV[1]) end
            return 1
            """, Long.class);

    public record Zona(String zonaId, String zonaNombre, String parroquia, double indicePositividad,
            int ovitrampasLeidas, int ovitrampasPositivas, String origen) {}

    public record SinLecturas(String zonaId, String zonaNombre) {}

    /** {@code calculadoCon}: «redis», o «mongodb» si Redis no respondió. */
    public record Ranking(String semana, String calculadoCon, List<Zona> zonas, List<SinLecturas> sinLecturas) {}

    private final StringRedisTemplate redis;
    private final Conteos conteos;
    private final IndicadoresService indicadores;

    public RankingService(StringRedisTemplate redis, Conteos conteos, IndicadoresService indicadores) {
        this.redis = redis;
        this.conteos = conteos;
        this.indicadores = indicadores;
    }

    static String clave(SemanaEpi semana) {
        return "ranking:ipo:" + semana;
    }

    public Ranking consultar(SemanaEpi semana) {
        List<Fila> filas = indicadores.frescas(conteos.idsDeZonas(), semana);
        Map<String, Double> puntajes;
        String con = "redis";
        try {
            puntajes = leer(semana);
            if (puntajes.isEmpty()) {
                puntajes = cargar(semana, filas);
            }
        } catch (DataAccessException e) {
            LOG.warn("Ranking desde MongoDB; Redis no responde: {}", e.getMessage());
            puntajes = ordenar(filas);
            con = "mongodb";
        }
        return armar(semana, con, filas, puntajes);
    }

    /** Reconstruye la clave desde MongoDB. Lanza DataAccessException si Redis no responde. */
    public Ranking reconstruir(SemanaEpi semana) {
        List<Fila> filas = indicadores.frescas(conteos.idsDeZonas(), semana);
        return armar(semana, "redis", filas, cargar(semana, filas));
    }

    /** Recalcula una zona tras un evento. Repetirlo deja el mismo puntaje. */
    public synchronized void actualizar(String zonaId, SemanaEpi semana) {
        Fila fila = indicadores.frescas(List.of(zonaId), semana).get(0);
        String puntaje = fila.ovitrampasLeidas() == 0 ? "" : String.valueOf(fila.indicePositividad());
        Long existia = redis.execute(ACTUALIZAR, List.of(clave(semana)), zonaId, puntaje);
        if (existia == null || existia == 0) {
            cargar(semana, indicadores.frescas(conteos.idsDeZonas(), semana));
        }
    }

    /** Tras un borrado: las claves ausentes se reconstruyen al leerlas. */
    public synchronized void olvidar() {
        try (var claves = redis.scan(ScanOptions.scanOptions().match("ranking:ipo:*").count(200).build())) {
            claves.forEachRemaining(redis::delete);
        }
    }

    private synchronized Map<String, Double> cargar(SemanaEpi semana, List<Fila> filas) {
        Map<String, Double> puntajes = ordenar(filas);
        String clave = clave(semana);
        redis.execute(new SessionCallback<List<Object>>() {
            @Override
            @SuppressWarnings("unchecked")
            public <K, V> List<Object> execute(RedisOperations<K, V> operaciones) {
                var o = (RedisOperations<String, String>) operaciones;
                o.multi();
                o.delete(clave);
                puntajes.forEach((zona, puntaje) -> o.opsForZSet().add(clave, zona, puntaje));
                o.expire(clave, TTL);
                return o.exec();
            }
        });
        return puntajes;
    }

    private Map<String, Double> leer(SemanaEpi semana) {
        Map<String, Double> puntajes = new LinkedHashMap<>();
        var tuplas = redis.opsForZSet().reverseRangeWithScores(clave(semana), 0, -1);
        if (tuplas != null) {
            for (TypedTuple<String> t : tuplas) {
                puntajes.put(t.getValue(), t.getScore());
            }
        }
        return puntajes;
    }

    /** El mismo orden de ZRANGE REV: mayor puntaje y, si empatan, id de zona de la Z a la A. */
    private static Map<String, Double> ordenar(List<Fila> filas) {
        Map<String, Double> puntajes = new LinkedHashMap<>();
        filas.stream().filter(f -> f.ovitrampasLeidas() > 0)
                .sorted(Comparator.comparing(Fila::indicePositividad).thenComparing(Fila::zonaId).reversed())
                .forEach(f -> puntajes.put(f.zonaId(), f.indicePositividad()));
        return puntajes;
    }

    private static Ranking armar(SemanaEpi semana, String con, List<Fila> filas, Map<String, Double> puntajes) {
        Map<String, Fila> porZona = filas.stream().collect(Collectors.toMap(Fila::zonaId, Function.identity()));
        List<Zona> zonas = new ArrayList<>();
        puntajes.forEach((id, puntaje) -> {
            Fila f = porZona.get(id);
            if (f != null && f.ovitrampasLeidas() > 0) {
                zonas.add(new Zona(id, f.zonaNombre(), f.parroquia(), puntaje, f.ovitrampasLeidas(),
                        f.ovitrampasPositivas(), f.origen()));
            }
        });
        List<SinLecturas> sin = filas.stream().filter(f -> f.ovitrampasLeidas() == 0)
                .map(f -> new SinLecturas(f.zonaId(), f.zonaNombre())).toList();
        return new Ranking(semana.toString(), con, zonas, sin);
    }
}
