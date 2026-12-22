package ec.vectortrack.epi;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nimbusds.jose.jwk.source.ImmutableSecret;
import ec.vectortrack.epi.indicadores.Conteos;
import ec.vectortrack.epi.semana.SemanaEpi;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;
import javax.crypto.spec.SecretKeySpec;
import org.bson.Document;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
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

/** Tendencia por cantón para cualquier rol con sesión. Todos los datos son SIMULADOS. */
@SpringBootTest
@AutoConfigureMockMvc
class CantonTest {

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
    }

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired Conteos conteos;

    static final SemanaEpi ACTUAL = SemanaEpi.de(Instant.now()).sumar(-1);
    static final SemanaEpi ANTERIOR = ACTUAL.sumar(-1);

    private String token(String rol) {
        var clave = new SecretKeySpec(SECRETO.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
        var claims = JwtClaimsSet.builder().subject("1").claim("rol", rol)
                .expiresAt(Instant.now().plusSeconds(120)).build();
        return "Bearer " + new NimbusJwtEncoder(new ImmutableSecret<>(clave))
                .encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims))
                .getTokenValue();
    }

    private void zona(String id, String canton) {
        conteos.guardarZona(id, "Zona " + id, canton, new Document("type", "Polygon"), Instant.now(), null);
    }

    /** {@code leidas} ovitrampas distintas en la semana, {@code positivas} con huevos. */
    private void lecturas(String zona, SemanaEpi semana, int leidas, int positivas, String origen) {
        Instant momento = semana.desde().plus(1, ChronoUnit.DAYS);
        for (int i = 0; i < leidas; i++) {
            conteos.insertar(UUID.randomUUID().toString(), zona, UUID.randomUUID().toString(),
                    i < positivas ? 12 : 0, momento, semana.toString(), origen);
        }
    }

    private JsonNode consultar(String canton, String rol) throws Exception {
        String cuerpo = mvc.perform(get("/api/epi/canton/semana").param("canton", canton)
                        .header("Authorization", token(rol)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return json.readTree(cuerpo);
    }

    private JsonNode caso(String canton, int l0, int p0, int l1, int p1) throws Exception {
        String z = "z-" + UUID.randomUUID();
        zona(z, canton);
        lecturas(z, ANTERIOR, l0, p0, "SIMULADO");
        lecturas(z, ACTUAL, l1, p1, "SIMULADO");
        return consultar(canton, "CIUDADANO");
    }

    @Test
    void sube_y_baja_con_el_cambio_del_indice() throws Exception {
        JsonNode sube = caso("Machala", 10, 1, 10, 5); // 10 % a 50 %: +40 puntos, +4 ovitrampas
        assertThat(sube.get("tendencia").asText()).isEqualTo("SUBE");
        assertThat(sube.get("lecturas").get("anterior").asInt()).isEqualTo(10);
        assertThat(sube.get("lecturas").get("actual").asInt()).isEqualTo(10);
        assertThat(sube.get("semana_actual").asText()).isEqualTo(ACTUAL.toString());
        assertThat(sube.get("origen").asText()).isEqualTo("SIMULADO");
        assertThat(caso("Huaquillas", 10, 6, 10, 2).get("tendencia").asText()).isEqualTo("BAJA");
    }

    @Test
    void sin_cambio_suficiente_es_estable() throws Exception {
        assertThat(caso("Pasaje", 10, 3, 10, 4).get("tendencia").asText()).isEqualTo("ESTABLE"); // +10 puntos
    }

    @Test
    void con_15_puntos_pero_una_sola_ovitrampa_de_diferencia_es_estable() throws Exception {
        // 2 de 30 (6,7 %) contra 3 de 8 (37,5 %): +30 puntos, pero solo +1 ovitrampa positiva
        assertThat(caso("Santa Rosa", 30, 2, 8, 3).get("tendencia").asText()).isEqualTo("ESTABLE");
    }

    @Test
    void el_limite_es_de_8_lecturas_en_cada_semana() throws Exception {
        JsonNode justo = caso("Zaruma", 8, 0, 8, 4);
        assertThat(justo.get("tendencia").asText()).isEqualTo("SUBE");
        JsonNode corto = caso("Piñas", 8, 0, 7, 5);
        assertThat(corto.get("tendencia").isNull()).isTrue();
        assertThat(corto.get("motivo").asText()).isEqualTo("POCAS_LECTURAS");
        assertThat(corto.get("lecturas").get("actual").asInt()).isEqualTo(7);
        JsonNode otro = caso("Portovelo", 7, 0, 20, 10);
        assertThat(otro.get("motivo").asText()).isEqualTo("POCAS_LECTURAS");
    }

    @Test
    void suma_las_zonas_del_canton_y_no_las_de_otro() throws Exception {
        String a = "z-" + UUID.randomUUID();
        String b = "z-" + UUID.randomUUID();
        String ajena = "z-" + UUID.randomUUID();
        zona(a, "Arenillas");
        zona(b, "Arenillas");
        zona(ajena, "Balsas");
        lecturas(a, ANTERIOR, 4, 0, "SIMULADO");
        lecturas(b, ANTERIOR, 4, 0, "SIMULADO");
        lecturas(a, ACTUAL, 4, 2, "SIMULADO");
        lecturas(b, ACTUAL, 4, 2, "SIMULADO");
        lecturas(ajena, ANTERIOR, 50, 50, "SIMULADO");
        lecturas(ajena, ACTUAL, 50, 0, "SIMULADO");
        JsonNode r = consultar("Arenillas", "TECNICO");
        assertThat(r.get("lecturas").get("anterior").asInt()).isEqualTo(8);
        assertThat(r.get("tendencia").asText()).isEqualTo("SUBE");
    }

    @Test
    void origen_mixto_si_hay_simulado_y_de_campo() throws Exception {
        String z = "z-" + UUID.randomUUID();
        zona(z, "Chilla");
        lecturas(z, ANTERIOR, 8, 1, "SIMULADO");
        lecturas(z, ACTUAL, 8, 1, "CAMPO");
        assertThat(consultar("Chilla", "SUPERVISOR").get("origen").asText()).isEqualTo("MIXTO");
    }

    @Test
    void no_devuelve_indices_zonas_ni_ovitrampas() throws Exception {
        JsonNode r = caso("Las Lajas", 10, 1, 10, 5);
        assertThat(r.fieldNames()).toIterable().containsExactlyInAnyOrder(
                "canton", "semana_anterior", "semana_actual", "lecturas", "tendencia", "motivo", "origen");
        assertThat(r.toString()).doesNotContain("z-", "indice", "huevos", "objeto");
    }

    @Test
    void cantones_sin_zonas_o_desconocidos() throws Exception {
        JsonNode vacio = consultar("Atahualpa", "CIUDADANO");
        assertThat(vacio.get("motivo").asText()).isEqualTo("POCAS_LECTURAS");
        assertThat(vacio.get("origen").isNull()).isTrue();
        mvc.perform(get("/api/epi/canton/semana").param("canton", "Quito").header("Authorization", token("CIUDADANO")))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/api/epi/canton/semana").header("Authorization", token("CIUDADANO")))
                .andExpect(status().isBadRequest());
    }

    @Test
    void el_canton_no_distingue_mayusculas_ni_tildes_y_responde_con_el_nombre_oficial() throws Exception {
        for (String escrito : List.of("MACHALA", "machala", " Machala ")) {
            assertThat(consultar(escrito, "CIUDADANO").get("canton").asText()).isEqualTo("Machala");
        }
        assertThat(consultar("PIÑAS", "TECNICO").get("canton").asText()).isEqualTo("Piñas");
        assertThat(consultar("pinas", "TECNICO").get("canton").asText()).isEqualTo("Piñas");
    }

    @Test
    void permisos_cualquier_rol_con_token_y_el_resto_de_rutas_siguen_cerradas() throws Exception {
        mvc.perform(get("/api/epi/canton/semana").param("canton", "Machala")).andExpect(status().isUnauthorized());
        for (String rol : List.of("CIUDADANO", "TECNICO", "SUPERVISOR", "ADMIN")) {
            mvc.perform(get("/api/epi/canton/semana").param("canton", "Machala").header("Authorization", token(rol)))
                    .andExpect(status().isOk());
        }
        for (String ruta : List.of("/api/epi/indicadores", "/api/epi/ranking")) {
            mvc.perform(get(ruta).header("Authorization", token("CIUDADANO"))).andExpect(status().isForbidden());
            mvc.perform(get(ruta).header("Authorization", token("TECNICO"))).andExpect(status().isForbidden());
        }
    }
}
