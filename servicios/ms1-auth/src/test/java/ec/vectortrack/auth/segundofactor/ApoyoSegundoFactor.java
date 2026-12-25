package ec.vectortrack.auth.segundofactor;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.sun.net.httpserver.HttpServer;
import ec.vectortrack.auth.autenticacion.AuthService;
import ec.vectortrack.auth.usuario.Rol;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.apache.commons.codec.binary.Base32;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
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
import org.testcontainers.utility.DockerImageName;

/**
 * Lo común de las pruebas del segundo factor: contenedores (uno para todas las clases), un reloj que las
 * pruebas adelantan, Google con claves RSA de prueba y una implementación propia del RFC 6238, para que
 * los códigos no los calcule el mismo código que se está probando.
 */
@AutoConfigureMockMvc
abstract class ApoyoSegundoFactor {

    static final String CLIENTE = "aedex-prueba.apps.googleusercontent.com";
    static final String CLAVE_CIFRADO = "clave-de-prueba-del-segundo-factor-0123456789";
    static final String CLAVE = "Secreto123";
    static final String ADMIN = "admin@test.ec";
    static final String CLAVE_ADMIN = "Admin12345";

    @ServiceConnection
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>(
            DockerImageName.parse("postgis/postgis:16-3.4").asCompatibleSubstituteFor("postgres"));

    static final GenericContainer<?> redis = new GenericContainer<>("redis:7-alpine").withExposedPorts(6379);

    private static final RSAKey GOOGLE = claveRsa();
    private static final HttpServer CLAVES = servirClaves();

    static {
        postgres.start();
        redis.start();
    }

    @DynamicPropertySource
    static void propiedades(DynamicPropertyRegistry r) {
        r.add("spring.data.redis.host", redis::getHost);
        r.add("spring.data.redis.port", () -> redis.getMappedPort(6379));
        r.add("app.google.jwks-uri", () -> "http://localhost:" + CLAVES.getAddress().getPort() + "/certs");
    }

    static final class RelojDePrueba implements Reloj {
        private volatile Duration adelanto = Duration.ZERO;

        @Override
        public Instant ahora() {
            return Instant.now().plus(adelanto);
        }

        void adelantar(Duration cuanto) {
            adelanto = adelanto.plus(cuanto);
        }
    }

    @TestConfiguration
    static class ConReloj {
        @Bean
        @Primary
        RelojDePrueba relojDePrueba() {
            return new RelojDePrueba();
        }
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
    @Autowired
    RelojDePrueba reloj;

    @BeforeEach
    void vaciar() {
        jdbc.update("DELETE FROM usuario WHERE email <> ?", ADMIN);
        jdbc.update("UPDATE usuario SET google_sub = NULL, activo = true");
        jdbc.update("DELETE FROM segundo_factor");
        jdbc.update("DELETE FROM segundo_factor_registro");
        var claves = almacen.keys("auth:*");
        if (claves != null && !claves.isEmpty()) {
            almacen.delete(claves);
        }
    }

    // --- Cuentas y peticiones ---

    long crear(String email, Rol rol) {
        return auth.crear("Persona " + rol, email, CLAVE, rol).id();
    }

    long idDe(String email) {
        return jdbc.queryForObject("SELECT id FROM usuario WHERE email = ?", Long.class, email);
    }

    ResultActions publicar(String ruta, Map<String, ?> cuerpo) throws Exception {
        return mvc.perform(post(ruta).contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(cuerpo)));
    }

    ResultActions con(MockHttpServletRequestBuilder req, String sesion, Map<String, ?> cuerpo) throws Exception {
        return mvc.perform(req.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(cuerpo))
                .header("Authorization", "Bearer " + sesion));
    }

    ResultActions publicarCon(String ruta, String sesion, Map<String, ?> cuerpo) throws Exception {
        return con(post(ruta), sesion, cuerpo);
    }

    ResultActions pedir(String ruta, String sesion) throws Exception {
        return mvc.perform(get(ruta).header("Authorization", "Bearer " + sesion));
    }

    ResultActions borrar(String ruta, String sesion) throws Exception {
        return mvc.perform(delete(ruta).header("Authorization", "Bearer " + sesion));
    }

    ResultActions login(String email, String password) throws Exception {
        return publicar("/api/auth/login", Map.of("email", email, "password", password));
    }

    JsonNode cuerpo(ResultActions r) throws Exception {
        return json.readTree(r.andReturn().getResponse().getContentAsString());
    }

    static int estado(ResultActions r) {
        return r.andReturn().getResponse().getStatus();
    }

    /** Entrada de una cuenta sin segundo factor. */
    String sesion(String email, String password) throws Exception {
        ResultActions r = login(email, password);
        assertThat(estado(r)).isEqualTo(200);
        return cuerpo(r).get("accessToken").asText();
    }

    /** El ticket de un ingreso que todavía no puede entrar, comprobando que no trae ninguna sesión. */
    String pendiente(ResultActions r, String codigo) throws Exception {
        assertThat(estado(r)).isEqualTo(409);
        JsonNode c = cuerpo(r);
        assertThat(c.get("codigo").asText()).isEqualTo(codigo);
        assertThat(c.has("accessToken")).isFalse();
        assertThat(c.get("venceEnSegundos").asLong()).isEqualTo(300);
        return c.get("pendiente").asText();
    }

    ResultActions verificar(String pendiente, String codigo) throws Exception {
        return publicar("/api/auth/segundo-factor", Map.of("pendiente", pendiente, "codigo", codigo));
    }

    ResultActions recuperar(String pendiente, String recuperacion) throws Exception {
        return publicar("/api/auth/segundo-factor", Map.of("pendiente", pendiente, "recuperacion", recuperacion));
    }

    /** Lo que queda al activar. */
    record Activado(long id, String sesion, byte[] secreto, String secretoTexto, List<String> recuperacion) {
    }

    /** Crea la cuenta, entra y activa el segundo factor desde la propia cuenta. */
    Activado activar(String email, Rol rol) throws Exception {
        long id = crear(email, rol);
        String sesion = sesion(email, CLAVE);
        return activar(id, sesion, CLAVE);
    }

    Activado activar(long id, String sesion, String password) throws Exception {
        ResultActions alta = publicarCon("/api/auth/me/segundo-factor/alta", sesion, Map.of("password", password));
        assertThat(estado(alta)).isEqualTo(200);
        String texto = cuerpo(alta).get("secreto").asText();
        byte[] secreto = new Base32().decode(texto);
        ResultActions fin = publicarCon("/api/auth/me/segundo-factor/confirmar", sesion, Map.of("codigo", codigo(secreto)));
        assertThat(estado(fin)).isEqualTo(200);
        List<String> recuperacion = new ArrayList<>();
        cuerpo(fin).get("codigosRecuperacion").forEach(n -> recuperacion.add(n.asText()));
        siguienteIntervalo();
        return new Activado(id, sesion, secreto, texto, recuperacion);
    }

    /** Un código ya usado no vuelve a servir: las pruebas pasan al intervalo siguiente en vez de esperar. */
    void siguienteIntervalo() {
        reloj.adelantar(Duration.ofSeconds(30));
    }

    String codigo(byte[] secreto) throws Exception {
        return codigoEn(secreto, reloj.ahora());
    }

    static String codigoEn(byte[] secreto, Instant cuando) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA1");
        mac.init(new SecretKeySpec(secreto, "HmacSHA1"));
        byte[] h = mac.doFinal(ByteBuffer.allocate(8).putLong(cuando.getEpochSecond() / 30).array());
        int o = h[h.length - 1] & 0x0f;
        int n = ((h[o] & 0x7f) << 24) | ((h[o + 1] & 0xff) << 16) | ((h[o + 2] & 0xff) << 8) | (h[o + 3] & 0xff);
        return String.format("%06d", n % 1_000_000);
    }

    /** Un código que no vale para ninguno de los intervalos aceptados ahora. */
    String codigoMalo(byte[] secreto) throws Exception {
        Instant t = reloj.ahora();
        List<String> buenos = List.of(codigoEn(secreto, t.minusSeconds(30)), codigoEn(secreto, t),
                codigoEn(secreto, t.plusSeconds(30)));
        for (int i = 0; ; i++) {
            String c = String.format("%06d", i);
            if (!buenos.contains(c)) {
                return c;
            }
        }
    }

    List<String> eventos(long usuario) {
        return jdbc.queryForList("SELECT evento FROM segundo_factor_registro WHERE usuario_id = ? ORDER BY id",
                String.class, usuario);
    }

    // --- Google de mentira ---

    String tokenGoogle(String sub, String email) throws Exception {
        String nonce = cuerpo(mvc.perform(post("/api/auth/google/inicio"))).get("nonce").asText();
        JWTClaimsSet datos = new JWTClaimsSet.Builder().subject(sub).issuer("https://accounts.google.com").audience(CLIENTE)
                .issueTime(new Date()).expirationTime(Date.from(Instant.now().plusSeconds(3600)))
                .claim("email", email).claim("email_verified", true).claim("name", "Persona de Prueba").claim("nonce", nonce)
                .build();
        SignedJWT jwt = new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.RS256).keyID(GOOGLE.getKeyID()).build(), datos);
        jwt.sign(new RSASSASigner(GOOGLE));
        return jwt.serialize();
    }

    ResultActions google(String token, boolean crear, String password) throws Exception {
        Map<String, Object> c = new LinkedHashMap<>();
        c.put("googleToken", token);
        c.put("crear", crear);
        if (password != null) {
            c.put("password", password);
        }
        return publicar("/api/auth/google", c);
    }

    String googleSub(long id) {
        return jdbc.queryForObject("SELECT google_sub FROM usuario WHERE id = ?", String.class, id);
    }

    private static RSAKey claveRsa() {
        try {
            return new RSAKeyGenerator(2048).keyID("k1").generate();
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
}
