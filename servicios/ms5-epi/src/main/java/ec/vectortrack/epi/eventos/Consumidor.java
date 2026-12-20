package ec.vectortrack.epi.eventos;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.SmartLifecycle;
import org.springframework.data.domain.Range;
import org.springframework.data.redis.connection.stream.Consumer;
import org.springframework.data.redis.connection.stream.MapRecord;
import org.springframework.data.redis.connection.stream.ReadOffset;
import org.springframework.data.redis.connection.stream.StreamOffset;
import org.springframework.data.redis.connection.stream.StreamReadOptions;
import org.springframework.data.redis.connection.stream.StreamRecords;
import org.springframework.data.redis.core.StreamOperations;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

/**
 * Un hilo por stream. XACK solo después de aplicar el evento; si falla queda pendiente, se reclama
 * (XPENDING y XCLAIM) y a la quinta entrega pasa a la cola de errores.
 */
@Component
public class Consumidor implements SmartLifecycle {

    static final String GRUPO = "epi-service";
    private static final int MAX_ENTREGAS = 5;
    private static final Logger LOG = LoggerFactory.getLogger(Consumidor.class);

    private final StringRedisTemplate redis;
    private final Eventos eventos;
    private final Duration reintento;
    private final String nombre = nombreDelEquipo();
    private final List<Thread> hilos = new ArrayList<>();
    private volatile boolean activo;

    public Consumidor(StringRedisTemplate redis, Eventos eventos,
            @Value("${app.consumo.reintento-ms}") long reintentoMs) {
        this.redis = redis;
        this.eventos = eventos;
        this.reintento = Duration.ofMillis(reintentoMs);
    }

    @Override
    public void start() {
        activo = true;
        lanzar("eventos:inspecciones", "eventos:inspecciones:dlq:epi", eventos::inspeccion);
        lanzar("eventos:zonas", "eventos:zonas:dlq", eventos::zona);
    }

    private void lanzar(String stream, String dlq, java.util.function.Consumer<Map<String, String>> accion) {
        hilos.add(Thread.ofPlatform().name("consumidor-" + stream).start(() -> consumir(stream, dlq, accion)));
    }

    @Override
    public void stop() {
        activo = false;
        for (Thread hilo : hilos) {
            try {
                hilo.join(Duration.ofSeconds(5));
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }
        hilos.clear();
    }

    @Override
    public boolean isRunning() {
        return activo;
    }

    private StreamOperations<String, String, String> streams() {
        return redis.opsForStream();
    }

    private void consumir(String stream, String dlq, java.util.function.Consumer<Map<String, String>> accion) {
        boolean conGrupo = false;
        var opciones = StreamReadOptions.empty().count(10)
                .block(Duration.ofMillis(Math.min(reintento.toMillis(), 2000)));
        var grupo = Consumer.from(GRUPO, nombre);
        while (activo) {
            try {
                if (!conGrupo) {
                    crearGrupo(stream);
                    conGrupo = true;
                }
                reclamar(stream, dlq, accion);
                var nuevas = streams().read(grupo, opciones, StreamOffset.create(stream, ReadOffset.lastConsumed()));
                if (nuevas != null) {
                    nuevas.forEach(r -> procesar(r, 1, dlq, accion));
                }
            } catch (RuntimeException e) {
                if (!activo) {
                    return;
                }
                LOG.error("Error leyendo {}: {}", stream, causa(e));
                conGrupo = false;
                pausa();
            }
        }
    }

    /** Desde 0: también los eventos anteriores a la primera vez que arranca. */
    private void crearGrupo(String stream) {
        try {
            streams().createGroup(stream, ReadOffset.from("0"), GRUPO);
        } catch (RuntimeException e) {
            if (!causa(e).contains("BUSYGROUP")) {
                throw e;
            }
        }
    }

    private void reclamar(String stream, String dlq, java.util.function.Consumer<Map<String, String>> accion) {
        for (var pendiente : streams().pending(stream, GRUPO, Range.unbounded(), 10)) {
            if (pendiente.getElapsedTimeSinceLastDelivery().compareTo(reintento) < 0) {
                continue;
            }
            List<MapRecord<String, String, String>> reclamadas =
                    streams().claim(stream, GRUPO, nombre, reintento, pendiente.getId());
            int entregas = (int) pendiente.getTotalDeliveryCount() + 1;
            reclamadas.forEach(r -> procesar(r, entregas, dlq, accion));
        }
    }

    private void procesar(MapRecord<String, String, String> registro, int entregas, String dlq,
            java.util.function.Consumer<Map<String, String>> accion) {
        try {
            accion.accept(registro.getValue());
        } catch (RuntimeException e) {
            LOG.warn("Evento {} (entrega {}): {}", registro.getId(), entregas, causa(e));
            if (entregas < MAX_ENTREGAS) {
                return; // queda pendiente
            }
            Map<String, String> fallido = new HashMap<>(registro.getValue());
            fallido.put("id_original", registro.getId().getValue());
            fallido.put("error", causa(e));
            streams().add(StreamRecords.mapBacked(fallido).withStreamKey(dlq));
            streams().trim(dlq, 1000, true);
        }
        streams().acknowledge(registro.getRequiredStream(), GRUPO, registro.getId());
    }

    private static String causa(Throwable e) {
        while (e.getCause() != null) {
            e = e.getCause();
        }
        return String.valueOf(e.getMessage());
    }

    private void pausa() {
        try {
            Thread.sleep(1000);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            activo = false;
        }
    }

    private static String nombreDelEquipo() {
        try {
            return InetAddress.getLocalHost().getHostName();
        } catch (UnknownHostException e) {
            return "epi";
        }
    }
}
