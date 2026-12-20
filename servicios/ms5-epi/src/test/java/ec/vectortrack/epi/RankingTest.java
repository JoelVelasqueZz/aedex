package ec.vectortrack.epi;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nimbusds.jose.jwk.source.ImmutableSecret;
import ec.vectortrack.epi.indicadores.Conteos;
import ec.vectortrack.epi.ranking.RankingService;
import ec.vectortrack.epi.semana.SemanaEpi;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import javax.crypto.spec.SecretKeySpec;
import org.bson.Document;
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

/** Ranking de zonas por IPO en un sorted set: derivado de MongoDB y reconstruible. */
@SpringBootTest
@AutoConfigureMockMvc
class RankingTest {

    static final String SECRETO = "secreto-de-pruebas-con-mas-de-32-bytes!!";
    static final MongoDBContainer MONGO = new MongoDBContainer("mongo:8");
    /** Puerto fijo para poder detener y volver a levantar el mismo contenedor. */
    static final int PUERTO = ThreadLocalRandom.current().nextInt(20_000, 40_000);
    static final GenericContainer<?> REDIS = new GenericContainer<>("redis:7-alpine")
            .withExposedPorts(6379)
            .withCommand("redis-server", "--appendonly", "yes", "--appendfsync", "always");

    static {
        REDIS.setPortBindings(List.of(PUERTO + ":6379"));
        MONGO.start();
        REDIS.start();
    }

    @DynamicPropertySource
    static void propiedades(DynamicPropertyRegistry r) {
        r.add("spring.data.mongodb.uri", MONGO::getReplicaSetUrl);
        r.add("spring.data.redis.host", REDIS::getHost);
        r.add("spring.data.redis.port", () -> PUERTO);
        r.add("app.jwt.secret", () -> SECRETO);
        r.add("app.consumo.reintento-ms", () -> 100);
    }

    @Autowired StringRedisTemplate redis;
    @Autowired MongoTemplate mongo;
    @Autowired RankingService ranking;
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;

    /** Cada prueba usa su propia semana y sus zonas. */
    private static String clave(String semana) {
        return "ranking:ipo:" + semana;
    }

    private static String zonaNueva() {
        return "z-" + UUID.randomUUID();
    }

    private static String momento(String semana) {
        return SemanaEpi.leer(semana).desde().plus(1, ChronoUnit.DAYS).toString();
    }

    private Map<String, String> evento(String zona, String objeto, int huevos, String momento) {
        return new HashMap<>(Map.of("evento", "inspection.created", "inspeccion_id", UUID.randomUUID().toString(),
                "objeto_id", objeto, "zona_id", zona, "tipo", "OVITRAMPA", "huevos", String.valueOf(huevos),
                "timestamp", momento));
    }

    private void publicar(Map<String, String> campos) {
        redis.opsForStream().add(StreamRecords.mapBacked(campos).withStreamKey("eventos:inspecciones"));
    }

    private void leer(String zona, int huevos, String semana) {
        publicar(evento(zona, UUID.randomUUID().toString(), huevos, momento(semana)));
    }

    private Double puntaje(String semana, String zona) {
        return redis.opsForZSet().score(clave(semana), zona);
    }

    private void esperarPuntaje(String semana, String zona, double esperado) {
        await().atMost(Duration.ofSeconds(15)).untilAsserted(() -> assertThat(puntaje(semana, zona)).isEqualTo(esperado));
    }

    private String token(String rol) {
        var clave = new SecretKeySpec(SECRETO.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
        var claims = JwtClaimsSet.builder().subject("1").claim("rol", rol)
                .expiresAt(Instant.now().plusSeconds(120)).build();
        return "Bearer " + new NimbusJwtEncoder(new ImmutableSecret<>(clave))
                .encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims))
                .getTokenValue();
    }

    private JsonNode consultar(String semana) throws Exception {
        String cuerpo = mvc.perform(get("/api/epi/ranking").param("semana", semana)
                        .header("Authorization", token("SUPERVISOR")))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return json.readTree(cuerpo);
    }

    /** Las filas de las zonas pedidas, en el orden en que salen. */
    private static List<JsonNode> filas(JsonNode respuesta, String campo, String... zonas) {
        List<JsonNode> salida = new ArrayList<>();
        respuesta.get(campo).forEach(f -> {
            if (List.of(zonas).contains(f.get("zona_id").asText())) {
                salida.add(f);
            }
        });
        return salida;
    }

    private static List<String> ids(List<JsonNode> filas) {
        return filas.stream().map(f -> f.get("zona_id").asText()).toList();
    }

    @Test
    void ordenaPorIpoConLecturasYOrigen() throws Exception {
        String semana = "2026-10", baja = zonaNueva(), alta = zonaNueva();
        leer(baja, 4, semana);
        leer(baja, 0, semana);
        leer(alta, 7, semana);
        esperarPuntaje(semana, baja, 50);
        esperarPuntaje(semana, alta, 100);

        JsonNode r = consultar(semana);
        assertThat(r.get("semana").asText()).isEqualTo(semana);
        assertThat(r.get("calculado_con").asText()).isEqualTo("redis");
        List<JsonNode> mias = filas(r, "zonas", baja, alta);
        assertThat(ids(mias)).containsExactly(alta, baja);
        assertThat(mias.get(1).get("indice_positividad").asDouble()).isEqualTo(50);
        assertThat(mias.get(1).get("ovitrampas_leidas").asInt()).isEqualTo(2);
        assertThat(mias.get(1).get("ovitrampas_positivas").asInt()).isEqualTo(1);
        assertThat(mias.get(1).get("origen").asText()).isEqualTo("SIMULADO");
        assertThat(redis.getExpire(clave(semana))).isBetween(89L * 86_400, 90L * 86_400);
    }

    @Test
    void laReentregaNoDuplicaYElPuntajeSeReemplaza() throws Exception {
        String semana = "2026-11", zona = zonaNueva();
        var repetido = evento(zona, UUID.randomUUID().toString(), 3, momento(semana));
        publicar(repetido);
        leer(zona, 0, semana);
        esperarPuntaje(semana, zona, 50);
        publicar(repetido);
        publicar(repetido);
        leer(zona, 1, semana); // detrás: confirma que las reentregas ya se procesaron
        esperarPuntaje(semana, zona, 66.67);
        assertThat(filas(consultar(semana), "zonas", zona).get(0).get("ovitrampas_leidas").asInt()).isEqualTo(3);
    }

    @Test
    void unaZonaSinLecturasNoEntraComoCero() throws Exception {
        String semana = "2026-12", conDatos = zonaNueva(), sinDatos = zonaNueva();
        leer(sinDatos, 5, "2026-09"); // existe, pero en otra semana
        leer(conDatos, 0, semana);
        esperarPuntaje(semana, conDatos, 0);
        esperarPuntaje("2026-09", sinDatos, 100);

        JsonNode r = consultar(semana);
        assertThat(puntaje(semana, sinDatos)).isNull();
        assertThat(ids(filas(r, "zonas", conDatos, sinDatos))).containsExactly(conDatos);
        assertThat(ids(filas(r, "sin_lecturas", conDatos, sinDatos))).containsExactly(sinDatos);
    }

    @Test
    void unaZonaQueSeQuedaSinLecturasSaleDelRanking() {
        String semana = "2026-13", queda = zonaNueva(), sale = zonaNueva();
        leer(queda, 1, semana);
        leer(sale, 1, semana);
        esperarPuntaje(semana, queda, 100);
        esperarPuntaje(semana, sale, 100);

        mongo.getDb().getCollection(Conteos.COLECCION).deleteMany(new Document("meta.zona_id", sale));
        ranking.actualizar(sale, SemanaEpi.leer(semana));

        assertThat(puntaje(semana, sale)).isNull();
        assertThat(puntaje(semana, queda)).isEqualTo(100);
    }

    @Test
    void trasBorrarLaClaveElResultadoEsIgual() throws Exception {
        String semana = "2026-14", a = zonaNueva(), b = zonaNueva();
        leer(a, 1, semana);
        leer(b, 0, semana);
        esperarPuntaje(semana, a, 100);
        esperarPuntaje(semana, b, 0);
        JsonNode antes = consultar(semana);

        redis.delete(clave(semana));
        assertThat(consultar(semana)).isEqualTo(antes);
        assertThat(puntaje(semana, a)).isEqualTo(100);
    }

    @Test
    void unEventoSobreUnaClaveBorradaNoDejaUnRankingParcial() {
        String semana = "2026-15", a = zonaNueva(), b = zonaNueva();
        leer(a, 1, semana);
        esperarPuntaje(semana, a, 100);
        redis.delete(clave(semana));

        leer(b, 0, semana);
        esperarPuntaje(semana, b, 0);
        assertThat(puntaje(semana, a)).isEqualTo(100);
    }

    @Test
    void laSemanaEsLaDeEcuador() {
        String zona = zonaNueva();
        // Domingo 04:00 UTC todavía es sábado en Ecuador: semana 49
        publicar(evento(zona, UUID.randomUUID().toString(), 1, "2026-12-13T04:00:00Z"));
        esperarPuntaje("2026-49", zona, 100);
        assertThat(puntaje("2026-50", zona)).isNull();
    }

    @Test
    void conRedisCaidoRespondeDesdeMongoYTrasReiniciarVuelveARedis() throws Exception {
        String semana = "2026-16", a = zonaNueva(), b = zonaNueva();
        leer(a, 1, semana);
        leer(b, 0, semana);
        esperarPuntaje(semana, a, 100);
        esperarPuntaje(semana, b, 0);
        JsonNode antes = consultar(semana);

        var docker = REDIS.getDockerClient();
        docker.stopContainerCmd(REDIS.getContainerId()).exec();
        try {
            long inicio = System.currentTimeMillis();
            JsonNode sinRedis = consultar(semana);
            assertThat(System.currentTimeMillis() - inicio).isLessThan(10_000);
            assertThat(sinRedis.get("calculado_con").asText()).isEqualTo("mongodb");
            assertThat(sinRedis.get("zonas")).isEqualTo(antes.get("zonas"));
            assertThat(sinRedis.get("sin_lecturas")).isEqualTo(antes.get("sin_lecturas"));
            mvc.perform(post("/api/epi/ranking/reconstruir").param("semana", semana)
                    .header("Authorization", token("ADMIN"))).andExpect(status().isServiceUnavailable());
        } finally {
            docker.startContainerCmd(REDIS.getContainerId()).exec();
        }
        await().atMost(Duration.ofSeconds(20)).ignoreExceptions()
                .untilAsserted(() -> assertThat(consultar(semana)).isEqualTo(antes));
    }

    @Test
    void consultanSupervisorYAdministradorYSoloElAdministradorReconstruye() throws Exception {
        mvc.perform(get("/api/epi/ranking")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/epi/ranking/reconstruir")).andExpect(status().isUnauthorized());
        for (String rol : List.of("TECNICO", "CIUDADANO")) {
            mvc.perform(get("/api/epi/ranking").header("Authorization", token(rol))).andExpect(status().isForbidden());
        }
        for (String rol : List.of("SUPERVISOR", "TECNICO", "CIUDADANO")) {
            mvc.perform(post("/api/epi/ranking/reconstruir").header("Authorization", token(rol)))
                    .andExpect(status().isForbidden());
        }
        mvc.perform(get("/api/epi/ranking").header("Authorization", token("ADMIN"))).andExpect(status().isOk());
        mvc.perform(post("/api/epi/ranking/reconstruir").header("Authorization", token("ADMIN")))
                .andExpect(status().isOk());
        mvc.perform(get("/api/epi/ranking").param("semana", "2026-99").header("Authorization", token("ADMIN")))
                .andExpect(status().isBadRequest());
    }
}
