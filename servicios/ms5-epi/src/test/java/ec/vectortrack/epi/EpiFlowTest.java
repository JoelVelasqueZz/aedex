package ec.vectortrack.epi;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.mongodb.ExplainVerbosity;
import com.nimbusds.jose.jwk.source.ImmutableSecret;
import ec.vectortrack.epi.indicadores.CacheIndicadores;
import ec.vectortrack.epi.indicadores.Conteos;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import javax.crypto.spec.SecretKeySpec;
import org.bson.Document;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.redis.connection.stream.StreamRecords;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.MongoDBContainer;

/** Con MongoDB 8 y Redis 7 reales: eventos, time-series, pipeline, caché y roles. */
@SpringBootTest
@AutoConfigureMockMvc
class EpiFlowTest {

    static final String SECRETO = "secreto-de-pruebas-con-mas-de-32-bytes!!";
    static final MongoDBContainer MONGO = new MongoDBContainer("mongo:8");
    static final GenericContainer<?> REDIS = new GenericContainer<>("redis:7-alpine").withExposedPorts(6379);

    static {
        MONGO.start();
        REDIS.start();
    }

    @DynamicPropertySource
    static void propiedades(DynamicPropertyRegistry r) {
        r.add("spring.data.mongodb.uri", MONGO::getReplicaSetUrl);
        r.add("spring.data.redis.host", REDIS::getHost);
        r.add("spring.data.redis.port", () -> REDIS.getMappedPort(6379));
        r.add("app.jwt.secret", () -> SECRETO);
        r.add("app.consumo.reintento-ms", () -> 100);
    }

    @Autowired StringRedisTemplate redis;
    @Autowired MongoTemplate mongo;
    @Autowired Conteos conteos;
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;

    /** Una zona nueva por prueba: no comparten datos. */
    String zona;

    @BeforeEach
    void zonaNueva() {
        zona = "z-" + UUID.randomUUID();
    }

    private void publicar(String stream, Map<String, String> campos) {
        redis.opsForStream().add(StreamRecords.mapBacked(campos).withStreamKey(stream));
    }

    private Map<String, String> inspeccion(String id, String objeto, String tipo, int huevos, String momento) {
        return new HashMap<>(Map.of("evento", "inspection.created", "inspeccion_id", id, "objeto_id", objeto,
                "zona_id", zona, "tipo", tipo, "huevos", String.valueOf(huevos), "timestamp", momento));
    }

    private Map<String, String> zonaEvento(String nombre, String momento) {
        return Map.of("evento", "zona.updated", "zona_id", zona, "nombre", nombre, "parroquia", "Machala",
                "geom", "{\"type\":\"Polygon\",\"coordinates\":[]}", "timestamp", momento);
    }

    private void leer(String objeto, String tipo, int huevos) {
        publicar("eventos:inspecciones",
                inspeccion(UUID.randomUUID().toString(), objeto, tipo, huevos, "2026-12-15T15:00:00Z"));
    }

    private void esperarPuntos(int cuantos) {
        await().atMost(Duration.ofSeconds(10)).untilAsserted(() -> assertThat(mongo.getDb()
                .getCollection(Conteos.COLECCION).countDocuments(new Document("meta.zona_id", zona)))
                .isEqualTo(cuantos));
    }

    private String token(String rol) {
        var clave = new SecretKeySpec(SECRETO.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
        var claims = JwtClaimsSet.builder().subject("1").claim("rol", rol)
                .expiresAt(Instant.now().plusSeconds(60)).build();
        return "Bearer " + new NimbusJwtEncoder(new ImmutableSecret<>(clave))
                .encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims))
                .getTokenValue();
    }

    private JsonNode consultar(String semana) throws Exception {
        String cuerpo = mvc.perform(get("/api/epi/indicadores").param("zona", zona)
                        .param("desde", semana).param("hasta", semana).header("Authorization", token("SUPERVISOR")))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return json.readTree(cuerpo).get("filas").get(0);
    }

    @Test
    void calculaLosIndicadoresSinDuplicarNiContarOtrosTipos() throws Exception {
        String a = UUID.randomUUID().toString();
        var primera = inspeccion(UUID.randomUUID().toString(), a, "OVITRAMPA", 10, "2026-12-14T15:00:00Z");
        publicar("eventos:zonas", zonaEvento("Centro", "2026-12-01T00:00:00Z"));
        publicar("eventos:inspecciones", primera);
        publicar("eventos:inspecciones", primera); // reentrega
        leer(a, "OVITRAMPA", 5); // la misma ovitrampa, otra visita
        leer(UUID.randomUUID().toString(), "VIVIENDA", 99);
        leer(UUID.randomUUID().toString(), "OVITRAMPA", 0);
        esperarPuntos(3);

        await().atMost(Duration.ofSeconds(10)).untilAsserted(() -> {
            redis.delete(CacheIndicadores.clave(zona, "2026-50"));
            JsonNode f = consultar("2026-50");
            assertThat(f.get("zona_nombre").asText()).isEqualTo("Centro");
            assertThat(f.get("ovitrampas_leidas").asInt()).isEqualTo(2);
            assertThat(f.get("ovitrampas_positivas").asInt()).isEqualTo(1);
            assertThat(f.get("indice_positividad").asDouble()).isEqualTo(50);
            assertThat(f.get("huevos").asInt()).isEqualTo(15);
            assertThat(f.get("promedio_huevos").asDouble()).isEqualTo(7.5);
            assertThat(f.get("densidad_huevos").asDouble()).isEqualTo(15);
            assertThat(f.get("origen").asText()).isEqualTo("SIMULADO");
        });
    }

    @Test
    void sinLecturasLosIndicesYElOrigenSonNulos() throws Exception {
        JsonNode f = consultar("2026-40");
        assertThat(f.get("ovitrampas_leidas").asInt()).isZero();
        assertThat(f.get("indice_positividad").isNull()).isTrue();
        assertThat(f.get("densidad_huevos").isNull()).isTrue();
        assertThat(f.get("origen").isNull()).isTrue();
    }

    @Test
    void unaCorreccionRepetidaNoCambiaElDato() throws Exception {
        String id = UUID.randomUUID().toString();
        String objeto = UUID.randomUUID().toString();
        publicar("eventos:inspecciones", inspeccion(id, objeto, "OVITRAMPA", 10, "2026-12-14T15:00:00Z"));
        esperarPuntos(1);
        publicar("eventos:inspecciones", inspeccion(id, objeto, "OVITRAMPA", 0, "2026-12-14T15:00:00Z"));
        leer(UUID.randomUUID().toString(), "OVITRAMPA", 1); // detrás: confirma que el anterior ya se procesó
        esperarPuntos(2);
        assertThat(conteos.buscar(id).getInteger("huevos")).isEqualTo(10);
        redis.delete(CacheIndicadores.clave(zona, "2026-50"));
        assertThat(consultar("2026-50").get("huevos").asInt()).isEqualTo(11);
    }

    @Test
    void elOrigenEsElGuardadoConCadaPunto() throws Exception {
        Instant momento = Instant.parse("2026-12-07T15:00:00Z"); // SE 49
        conteos.insertar("i1-" + zona, zona, "o1", 1, momento, "2026-49", "CAMPO");
        assertThat(consultar("2026-49").get("origen").asText()).isEqualTo("CAMPO");
        conteos.insertar("i2-" + zona, zona, "o2", 1, momento, "2026-49", "SIMULADO");
        redis.delete(CacheIndicadores.clave(zona, "2026-49"));
        assertThat(consultar("2026-49").get("origen").asText()).isEqualTo("MIXTO");
    }

    @Test
    void unaLecturaNuevaInvalidaLaCache() throws Exception {
        leer(UUID.randomUUID().toString(), "OVITRAMPA", 3);
        esperarPuntos(1);
        await().atMost(Duration.ofSeconds(5)).untilAsserted(() ->
                assertThat(consultar("2026-50").get("huevos").asInt()).isEqualTo(3));
        assertThat(redis.getExpire(CacheIndicadores.clave(zona, "2026-50"))).isBetween(1L, 300L);

        leer(UUID.randomUUID().toString(), "OVITRAMPA", 4);
        await().atMost(Duration.ofSeconds(10)).untilAsserted(() ->
                assertThat(consultar("2026-50").get("huevos").asInt()).isEqualTo(7));
    }

    @Test
    void unaZonaMasViejaNoPisaALaNueva() {
        publicar("eventos:zonas", zonaEvento("Nueva", "2026-12-10T00:00:00Z"));
        publicar("eventos:zonas", zonaEvento("Vieja", "2026-12-01T00:00:00Z"));
        publicar("eventos:zonas", zonaEvento("Última", "2026-12-11T00:00:00Z"));
        await().atMost(Duration.ofSeconds(10)).untilAsserted(() ->
                assertThat(conteos.zona(zona).getString("nombre")).isEqualTo("Última"));
        publicar("eventos:zonas", zonaEvento("Vieja", "2026-12-01T00:00:00Z"));
        await().during(Duration.ofSeconds(1)).atMost(Duration.ofSeconds(3)).untilAsserted(() ->
                assertThat(conteos.zona(zona).getString("nombre")).isEqualTo("Última"));
    }

    @Test
    void unEventoInvalidoTerminaEnLaColaDeErrores() {
        publicar("eventos:inspecciones", inspeccion(UUID.randomUUID().toString(), UUID.randomUUID().toString(),
                "OVITRAMPA", -1, "2026-12-14T15:00:00Z"));
        await().atMost(Duration.ofSeconds(30)).untilAsserted(() -> assertThat(redis.opsForStream()
                .size("eventos:inspecciones:dlq:epi")).isEqualTo(1));
        await().atMost(Duration.ofSeconds(5)).untilAsserted(() -> assertThat(redis.opsForStream()
                .pending("eventos:inspecciones", "epi-service").getTotalPendingMessages()).isZero());
    }

    @Test
    void soloSupervisorYAdministradorConsultan() throws Exception {
        mvc.perform(get("/api/epi/indicadores")).andExpect(status().isUnauthorized());
        for (String rol : List.of("TECNICO", "CIUDADANO")) {
            mvc.perform(get("/api/epi/indicadores").header("Authorization", token(rol)))
                    .andExpect(status().isForbidden());
        }
        mvc.perform(get("/api/epi/indicadores").header("Authorization", token("ADMIN"))).andExpect(status().isOk());
        mvc.perform(get("/api/epi/indicadores").param("desde", "2025-01").param("hasta", "2026-50")
                .header("Authorization", token("ADMIN"))).andExpect(status().isBadRequest());
    }

    @Test
    void elPipelineUsaElIndicePorZona() {
        conteos.insertar("x-" + zona, zona, "o1", 1, Instant.parse("2026-12-14T15:00:00Z"), "2026-50", "SIMULADO");
        Document plan = conteos.consulta(List.of(zona), Instant.parse("2026-12-13T05:00:00Z"),
                        Instant.parse("2026-12-20T05:00:00Z"))
                .explain(ExplainVerbosity.EXECUTION_STATS);
        // Solo el plan ganador: los descartados no cuentan
        String ganador = buscar(plan, "winningPlan").toJson();
        assertThat(ganador).contains("IXSCAN").contains(Conteos.INDICE_ZONA);
    }

    private static Document buscar(Object nodo, String campo) {
        if (nodo instanceof Document d) {
            if (d.get(campo) instanceof Document hallado) {
                return hallado;
            }
            nodo = d.values();
        }
        if (nodo instanceof Iterable<?> lista) {
            for (Object hijo : lista) {
                Document hallado = buscar(hijo, campo);
                if (hallado != null) {
                    return hallado;
                }
            }
        }
        return null;
    }
}
