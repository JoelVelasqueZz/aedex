package ec.vectortrack.auth.autenticacion;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.MACSigner;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.sun.net.httpserver.HttpServer;
import ec.vectortrack.auth.usuario.Rol;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.function.Consumer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

/** Entrar con Google con claves RSA de prueba servidas en local: nunca llama a Google. */
@SpringBootTest(properties = {
        "app.jwt.secret=clave-de-prueba-de-al-menos-32-bytes",
        "app.admin.email=admin@test.ec",
        "app.admin.password=Admin12345",
        "app.google.client-id=" + GoogleFlowTest.CLIENTE
})
@AutoConfigureMockMvc
@Testcontainers
@ExtendWith(OutputCaptureExtension.class)
class GoogleFlowTest {

    static final String CLIENTE = "aedex-prueba.apps.googleusercontent.com";
    private static final String CLAVE = "Secreto123";
    private static final RSAKey GOOGLE = clave("k1");
    private static final HttpServer CLAVES = servirClaves();

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>(
            DockerImageName.parse("postgis/postgis:16-3.4").asCompatibleSubstituteFor("postgres"));

    @Container
    static GenericContainer<?> redis = new GenericContainer<>("redis:7-alpine").withExposedPorts(6379);

    @DynamicPropertySource
    static void propiedades(DynamicPropertyRegistry r) {
        r.add("spring.data.redis.host", redis::getHost);
        r.add("spring.data.redis.port", () -> redis.getMappedPort(6379));
        r.add("app.google.jwks-uri", () -> "http://localhost:" + CLAVES.getAddress().getPort() + "/certs");
    }

    @Autowired
    MockMvc mvc;
    @Autowired
    ObjectMapper json;
    @Autowired
    JdbcTemplate jdbc;
    @Autowired
    AuthService auth;
    @Autowired
    StringRedisTemplate almacen;

    @BeforeEach
    void limpiar() {
        jdbc.update("DELETE FROM usuario WHERE email <> 'admin@test.ec'");
        jdbc.update("UPDATE usuario SET google_sub = NULL");
    }

    @AfterAll
    static void cerrar() {
        CLAVES.stop(0);
    }

    // --- Inicio y verificación del token ---

    @Test
    void elInicioDaElIdentificadorPublicoYUnNonceDistintoCadaVez() throws Exception {
        JsonNode a = cuerpo(mvc.perform(post("/api/auth/google/inicio")).andExpect(status().isOk()));
        assertThat(a.get("activo").asBoolean()).isTrue();
        assertThat(a.get("clientId").asText()).isEqualTo(CLIENTE);
        assertThat(a.get("nonce").asText()).hasSize(43).isNotEqualTo(nonce());
        assertThat(almacen.getExpire("auth:google:nonce:" + a.get("nonce").asText())).isBetween(1700L, 1800L);
    }

    @Test
    void rechazaTokensQueNoSonDeGoogleParaEstaApp() throws Exception {
        List<String> malos = new ArrayList<>(List.of("basura", "a.b.c"));
        malos.add(firmar(clave("k1"), datos("s", "a@gmail.com", nonce()).build())); // otra clave con el mismo id
        malos.add(token("s", "a@gmail.com", c -> c.audience("otra-app.apps.googleusercontent.com")));
        malos.add(token("s", "a@gmail.com", c -> c.audience((String) null)));
        malos.add(token("s", "a@gmail.com", c -> c.issuer("https://accounts.google.com.malo.ec")));
        malos.add(token("s", "a@gmail.com", c -> c.expirationTime(Date.from(Instant.now().minusSeconds(120)))));
        malos.add(token("s", "a@gmail.com", c -> c.expirationTime(null)));
        malos.add(token("s", "a@gmail.com", c -> c.claim("nonce", null)));
        malos.add(token("s", "a@gmail.com", c -> c.claim("nonce", "inventado")));
        malos.add(token(null, "a@gmail.com", c -> { }));
        malos.add(token("s", null, c -> { }));
        SignedJWT hmac = new SignedJWT(new JWSHeader(JWSAlgorithm.HS256), datos("s", "a@gmail.com", nonce()).build());
        hmac.sign(new MACSigner("clave-de-prueba-de-al-menos-32-bytes"));
        malos.add(hmac.serialize());
        for (int i = 0; i < malos.size(); i++) {
            assertThat(google(malos.get(i), true, null).andReturn().getResponse().getStatus()).as("caso " + i).isEqualTo(401);
        }
        assertThat(cuentas()).isEqualTo(1);
    }

    @Test
    void aceptaLosDosEmisoresDeGoogle() throws Exception {
        google(token("s1", "uno@gmail.com", c -> c.issuer("accounts.google.com")), true, null).andExpect(status().isOk());
        google(token("s2", "dos@gmail.com", c -> c.issuer("https://accounts.google.com")), true, null).andExpect(status().isOk());
    }

    @Test
    void unCorreoSinVerificarNoEntra() throws Exception {
        for (Object v : new Object[] {false, null}) {
            google(token("s", "a@gmail.com", c -> c.claim("email_verified", v)), true, null)
                    .andExpect(status().isForbidden()).andExpect(jsonPath("$.codigo").value("CORREO_SIN_VERIFICAR"));
        }
        assertThat(cuentas()).isEqualTo(1);
    }

    @Test
    void elMismoTokenNoSirveDosVeces() throws Exception {
        String t = token("s", "a@gmail.com");
        google(t, true, null).andExpect(status().isOk());
        google(t, true, null).andExpect(status().isUnauthorized());
    }

    @Test
    void elTokenDeGoogleNoValeComoSesion() throws Exception {
        mvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + token("1", "admin@test.ec")))
                .andExpect(status().isUnauthorized());
    }

    // --- Alta ---

    @Test
    void sinCuentaPideConfirmarYDespuesCreaCiudadaniaConLoJusto() throws Exception {
        String t = token("s", "Nueva@Gmail.com", c -> c.claim("picture", "https://foto"));
        google(t, false, null).andExpect(status().isNotFound()).andExpect(jsonPath("$.codigo").value("SIN_CUENTA"));
        assertThat(cuentas()).isEqualTo(1);

        String sesion = sesion(google(t, true, null));
        yo(sesion).andExpect(jsonPath("$.rol").value("CIUDADANO")).andExpect(jsonPath("$.email").value("nueva@gmail.com"))
                .andExpect(jsonPath("$.nombre").value("Persona de Prueba"))
                .andExpect(jsonPath("$.tienePassword").value(false)).andExpect(jsonPath("$.tieneGoogle").value(true));

        // Volver a entrar no crea otra, aunque el correo de Google haya cambiado
        sesion(google(token("s", "cambiado@gmail.com"), false, null));
        assertThat(cuentas()).isEqualTo(2);
    }

    @Test
    void unRolEnLaPeticionOEnElTokenSeIgnora() throws Exception {
        String t = token("s", "listo@gmail.com", c -> c.claim("rol", "ADMIN"));
        String r = mvc.perform(post("/api/auth/google").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("googleToken", t, "crear", true, "rol", "ADMIN"))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(claims(json.readTree(r).get("accessToken").asText()).get("rol").asText()).isEqualTo("CIUDADANO");
        assertThat(jdbc.queryForObject("SELECT rol FROM usuario WHERE google_sub = 's'", String.class)).isEqualTo("CIUDADANO");
    }

    @Test
    void dosAltasSimultaneasCreanUnaSolaCuentaYElCorreoNoQuedaEnElLog(CapturedOutput registro) throws Exception {
        for (int vuelta = 0; vuelta < 5; vuelta++) {
            String sub = "doble-" + vuelta;
            String correo = sub + "@gmail.com";
            CyclicBarrier salida = new CyclicBarrier(2);
            try (ExecutorService hilos = Executors.newFixedThreadPool(2)) {
                List<Future<Integer>> r = new ArrayList<>();
                for (String t : List.of(token(sub, correo), token(sub, correo))) {
                    r.add(hilos.submit(() -> {
                        salida.await();
                        return google(t, true, null).andReturn().getResponse().getStatus();
                    }));
                }
                for (Future<Integer> f : r) {
                    assertThat(f.get()).isEqualTo(200);
                }
            }
            assertThat(jdbc.queryForObject("SELECT count(*) FROM usuario WHERE email = ?", Integer.class, correo)).isEqualTo(1);
        }
        assertThat(registro.getAll()).doesNotContain("doble-");
    }

    // --- Unir una cuenta que ya existe ---

    @ParameterizedTest
    @EnumSource(Rol.class)
    void uneConLaContrasenaUnaVezYConservaElRol(Rol rol) throws Exception {
        auth.crear("Luis", "luis@gmail.com", CLAVE, rol);
        String t = token("s-luis", "luis@gmail.com");

        google(t, true, null).andExpect(status().isConflict()).andExpect(jsonPath("$.codigo").value("CORREO_CON_CUENTA"));
        google(t, true, "equivocada1").andExpect(status().isForbidden()).andExpect(jsonPath("$.codigo").value("PASSWORD_INCORRECTA"));
        assertThat(sub("luis@gmail.com")).isNull();

        assertThat(claims(sesion(google(t, false, CLAVE))).get("rol").asText()).isEqualTo(rol.name());
        assertThat(sub("luis@gmail.com")).isEqualTo("s-luis");
        // Después sirve cualquiera de las dos formas
        assertThat(claims(sesion(google(token("s-luis", "luis@gmail.com"), false, null))).get("rol").asText()).isEqualTo(rol.name());
        login("luis@gmail.com", CLAVE).andExpect(status().isOk());
    }

    @Test
    void unirRespetaElTopeDeIntentos() throws Exception {
        auth.crear("Eva", "eva@gmail.com", CLAVE, Rol.CIUDADANO);
        String t = token("s-eva", "eva@gmail.com");
        for (int i = 0; i < 5; i++) {
            google(t, false, "mala-" + i).andExpect(status().isForbidden());
        }
        google(t, false, CLAVE).andExpect(status().isTooManyRequests());
        assertThat(sub("eva@gmail.com")).isNull();
    }

    @Test
    void otraCuentaDeGoogleNoReemplazaALaUnida() throws Exception {
        auth.crear("Sol", "sol@gmail.com", CLAVE, Rol.CIUDADANO);
        sesion(google(token("s-1", "sol@gmail.com"), false, CLAVE));
        google(token("s-2", "sol@gmail.com"), true, CLAVE)
                .andExpect(status().isConflict()).andExpect(jsonPath("$.codigo").value("OTRA_CUENTA_GOOGLE"));
        assertThat(sub("sol@gmail.com")).isEqualTo("s-1");
    }

    @Test
    void unaCuentaDesactivadaNoEntraNiSeUne() throws Exception {
        auth.crear("Leo", "leo@gmail.com", CLAVE, Rol.TECNICO);
        jdbc.update("UPDATE usuario SET activo = false WHERE email = 'leo@gmail.com'");
        google(token("s-leo", "leo@gmail.com"), false, CLAVE).andExpect(status().isForbidden());
        assertThat(sub("leo@gmail.com")).isNull();

        jdbc.update("UPDATE usuario SET google_sub = 's-leo' WHERE email = 'leo@gmail.com'");
        google(token("s-leo", "leo@gmail.com"), true, null).andExpect(status().isForbidden());
    }

    // --- Cuenta sin contraseña ---

    @Test
    void unaCuentaDeGoogleNoEntraConNingunaContrasena() throws Exception {
        String sesion = sesion(google(token("s", "sinclave@gmail.com"), true, null));
        // «sin-usuario» es el texto del hash señuelo
        for (String p : List.of("sin-usuario", CLAVE, "null")) {
            login("sinclave@gmail.com", p).andExpect(status().isUnauthorized());
        }
        con(put("/api/auth/me/password"), sesion, Map.of("passwordActual", "sin-usuario", "passwordNueva", "Nueva12345"))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"X\",\"email\":\"sinclave@gmail.com\",\"password\":\"Secreto123\"}"))
                .andExpect(status().isConflict());
    }

    @Test
    void seEliminaConfirmandoConLaMismaCuentaDeGoogleYSePuedeRepetir() throws Exception {
        String sesion = sesion(google(token("s", "borra@gmail.com"), true, null));

        // Otra persona, un token repetido o una contraseña inventada no sirven, y no cierran la sesión (403, no 401)
        con(delete("/api/auth/me"), sesion, Map.of("googleToken", token("otra", "otra@gmail.com"))).andExpect(status().isForbidden());
        con(delete("/api/auth/me"), sesion, Map.of("googleToken", token("s", "borra@gmail.com", c -> c.claim("nonce", "usado"))))
                .andExpect(status().isForbidden());
        con(delete("/api/auth/me"), sesion, Map.of("password", "sin-usuario")).andExpect(status().isForbidden());
        assertThat(cuentas()).isEqualTo(2);

        Map<String, String> confirmacion = Map.of("googleToken", token("s", "borra@gmail.com"));
        con(post("/api/auth/me/verificar"), sesion, confirmacion).andExpect(status().isNoContent());
        con(delete("/api/auth/me"), sesion, confirmacion).andExpect(status().isNoContent());
        assertThat(cuentas()).isEqualTo(1);
        con(delete("/api/auth/me"), sesion, confirmacion).andExpect(status().isNoContent());

        google(token("s", "borra@gmail.com"), false, null).andExpect(status().isNotFound());
    }

    @Test
    void laConfirmacionEsExactamenteUna() throws Exception {
        String sesion = sesion(google(token("s", "una@gmail.com"), true, null));
        for (Map<String, String> c : List.of(Map.<String, String>of(), Map.of("password", " "),
                Map.of("password", CLAVE, "googleToken", "x"))) {
            con(delete("/api/auth/me"), sesion, c).andExpect(status().isBadRequest());
            con(post("/api/auth/me/verificar"), sesion, c).andExpect(status().isBadRequest());
        }
    }

    @Test
    void elPersonalUnidoTampocoSeBorraPorAqui() throws Exception {
        auth.crear("Luis", "luis@gmail.com", CLAVE, Rol.TECNICO);
        String sesion = sesion(google(token("s", "luis@gmail.com"), false, CLAVE));
        con(delete("/api/auth/me"), sesion, Map.of("googleToken", token("s", "luis@gmail.com"))).andExpect(status().isForbidden());
        assertThat(cuentas()).isEqualTo(2);
    }

    @Test
    void niTokensNiCorreosNiContrasenasQuedanEnLosLogs(CapturedOutput salida) throws Exception {
        auth.crear("Luz", "luz-logs@gmail.com", "Clave-Logs-1", Rol.CIUDADANO);
        String t = token("sub-secreto", "luz-logs@gmail.com");
        google(t, false, "Mala-Logs-2").andExpect(status().isForbidden());
        google(t, false, "Clave-Logs-1").andExpect(status().isOk());
        String alta = token("sub-alta", "alta-logs@gmail.com");
        google(alta, true, null).andExpect(status().isOk());
        assertThat(salida.getAll()).contains("cuenta unida con Google", "cuenta creada con Google")
                .doesNotContain(t, alta, "sub-secreto", "sub-alta", "luz-logs@", "alta-logs@", "Mala-Logs-2", "Clave-Logs-1");
    }

    // --- Ayudas ---

    private static RSAKey clave(String id) {
        try {
            return new RSAKeyGenerator(2048).keyID(id).generate();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static HttpServer servirClaves() {
        try {
            HttpServer s = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
            byte[] cuerpo = new JWKSet(GOOGLE.toPublicJWK()).toString().getBytes(StandardCharsets.UTF_8);
            s.createContext("/certs", x -> {
                x.getResponseHeaders().add("Content-Type", "application/json");
                x.sendResponseHeaders(200, cuerpo.length);
                x.getResponseBody().write(cuerpo);
                x.close();
            });
            s.start();
            return s;
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static JWTClaimsSet.Builder datos(String sub, String email, String nonce) {
        return new JWTClaimsSet.Builder().subject(sub).issuer("https://accounts.google.com").audience(CLIENTE)
                .issueTime(new Date()).expirationTime(Date.from(Instant.now().plusSeconds(3600)))
                .claim("email", email).claim("email_verified", true).claim("name", " Persona de Prueba ").claim("nonce", nonce);
    }

    private static String firmar(RSAKey clave, JWTClaimsSet datos) throws Exception {
        SignedJWT jwt = new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.RS256).keyID(clave.getKeyID()).build(), datos);
        jwt.sign(new RSASSASigner(clave));
        return jwt.serialize();
    }

    private String token(String sub, String email) throws Exception {
        return token(sub, email, c -> { });
    }

    private String token(String sub, String email, Consumer<JWTClaimsSet.Builder> cambio) throws Exception {
        JWTClaimsSet.Builder c = datos(sub, email, nonce());
        cambio.accept(c);
        return firmar(GOOGLE, c.build());
    }

    private String nonce() throws Exception {
        return cuerpo(mvc.perform(post("/api/auth/google/inicio"))).get("nonce").asText();
    }

    private ResultActions google(String token, boolean crear, String password) throws Exception {
        var c = json.createObjectNode().put("googleToken", token).put("crear", crear);
        if (password != null) {
            c.put("password", password);
        }
        return mvc.perform(post("/api/auth/google").contentType(MediaType.APPLICATION_JSON).content(c.toString()));
    }

    private ResultActions login(String email, String password) throws Exception {
        return mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("email", email, "password", password))));
    }

    private ResultActions yo(String sesion) throws Exception {
        return mvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + sesion)).andExpect(status().isOk());
    }

    private ResultActions con(MockHttpServletRequestBuilder req, String sesion, Map<String, String> cuerpo) throws Exception {
        return mvc.perform(req.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(cuerpo))
                .header("Authorization", "Bearer " + sesion));
    }

    private JsonNode cuerpo(ResultActions r) throws Exception {
        return json.readTree(r.andReturn().getResponse().getContentAsString());
    }

    private String sesion(ResultActions r) throws Exception {
        return cuerpo(r.andExpect(status().isOk())).get("accessToken").asText();
    }

    private JsonNode claims(String token) throws Exception {
        return json.readTree(Base64.getUrlDecoder().decode(token.split("\\.")[1]));
    }

    private String sub(String email) {
        return jdbc.queryForObject("SELECT google_sub FROM usuario WHERE email = ?", String.class, email);
    }

    private int cuentas() {
        return jdbc.queryForObject("SELECT count(*) FROM usuario", Integer.class);
    }
}
