package ec.vectortrack.epi;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import ec.vectortrack.epi.indicadores.Conteos;
import ec.vectortrack.epi.ranking.RankingService;
import ec.vectortrack.epi.semana.SemanaEpi;
import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.bson.Document;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.redis.connection.stream.StreamRecords;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.MongoDBContainer;

/** Los datos de demostración se marcan y se borran solo por su lote. */
@SpringBootTest
class DemoBorradoTest {

    static final MongoDBContainer MONGO = new MongoDBContainer("mongo:8");
    static final GenericContainer<?> REDIS = new GenericContainer<>("redis:7-alpine").withExposedPorts(6379);
    static final String SEMANA = "2026-50";

    static {
        MONGO.start();
        REDIS.start();
    }

    @DynamicPropertySource
    static void propiedades(DynamicPropertyRegistry r) {
        r.add("spring.data.mongodb.uri", MONGO::getReplicaSetUrl);
        r.add("spring.data.redis.host", REDIS::getHost);
        r.add("spring.data.redis.port", () -> REDIS.getMappedPort(6379));
        r.add("app.jwt.secret", () -> "secreto-de-pruebas-con-mas-de-32-bytes!!");
        r.add("app.consumo.reintento-ms", () -> 100);
        // Con datos de campo: lo que trae lote es simulado de todos modos
        r.add("app.datos-simulados", () -> false);
    }

    @Autowired StringRedisTemplate redis;
    @Autowired MongoTemplate mongo;
    @Autowired Conteos conteos;
    @Autowired RankingService ranking;

    private void publicar(String stream, Map<String, String> campos) {
        redis.opsForStream().add(StreamRecords.mapBacked(campos).withStreamKey(stream));
    }

    private void zona(String id, String lote) {
        var campos = new HashMap<>(Map.of("evento", "zona.updated", "zona_id", id, "nombre", id, "parroquia", "Machala",
                "geom", "{\"type\":\"Polygon\",\"coordinates\":[]}", "timestamp", "2026-12-01T00:00:00Z"));
        if (lote != null) {
            campos.put("lote", lote);
        }
        publicar("eventos:zonas", campos);
    }

    private void lectura(String zona, String lote) {
        var campos = new HashMap<>(Map.of("evento", "inspection.created", "inspeccion_id", UUID.randomUUID().toString(),
                "objeto_id", UUID.randomUUID().toString(), "zona_id", zona, "tipo", "OVITRAMPA", "huevos", "8",
                "timestamp", "2026-12-14T15:00:00Z"));
        if (lote != null) {
            campos.put("lote", lote);
        }
        publicar("eventos:inspecciones", campos);
    }

    private long puntos(Document filtro) {
        return mongo.getDb().getCollection(Conteos.COLECCION).countDocuments(filtro);
    }

    @Test
    void marcaYBorraSoloElLote() {
        zona("sim-a", "datos-demo");
        zona("z-real", null);
        lectura("sim-a", "datos-demo");
        lectura("sim-a", "datos-demo");
        lectura("z-real", null);

        await().atMost(Duration.ofSeconds(20)).untilAsserted(() -> {
            assertThat(puntos(new Document("lote", "datos-demo").append("origen", "SIMULADO"))).isEqualTo(2);
            assertThat(puntos(new Document("origen", "CAMPO").append("lote", null))).isEqualTo(1);
            assertThat(conteos.zona("sim-a")).isNotNull().containsEntry("lote", "datos-demo");
            assertThat(conteos.zona("z-real")).isNotNull().doesNotContainKey("lote");
        });
        SemanaEpi semana = SemanaEpi.leer(SEMANA);
        assertThat(ranking.consultar(semana).zonas()).extracting("zonaId").containsExactlyInAnyOrder("sim-a", "z-real");

        publicar("eventos:inspecciones", Map.of("evento", "demo.borrado")); // sin lote: no borra nada
        publicar("eventos:inspecciones", Map.of("evento", "demo.borrado", "lote", "datos-demo"));
        publicar("eventos:zonas", Map.of("evento", "demo.borrado", "lote", "datos-demo"));

        await().atMost(Duration.ofSeconds(20)).untilAsserted(() -> {
            assertThat(puntos(new Document())).isEqualTo(1);
            assertThat(conteos.zona("sim-a")).isNull();
            assertThat(conteos.zona("z-real")).isNotNull();
            assertThat(ranking.consultar(semana).zonas()).extracting("zonaId").containsExactly("z-real");
            assertThat(conteos.idsDeZonas()).containsExactly("z-real");
        });
    }
}
