package ec.vectortrack.auth.administracion;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import ec.vectortrack.auth.autenticacion.AuthService;
import ec.vectortrack.auth.usuario.Rol;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.TreeMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

/** Marca de corte en Redis: el gateway rechaza los tokens emitidos hasta ese momento. */
@SpringBootTest(properties = {
        "app.jwt.secret=clave-de-prueba-de-al-menos-32-bytes",
        "app.admin.email=admin@test.ec",
        "app.admin.password=Admin12345"
})
@AutoConfigureMockMvc
@Testcontainers
class CorteFlowTest {

    private static final String CLAVE = "Secreto123";
    private static final long MAX_TTL = 65 * 60;

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>(
            DockerImageName.parse("postgis/postgis:16-3.4").asCompatibleSubstituteFor("postgres"));

    @Container
    static GenericContainer<?> redis = new GenericContainer<>("redis:7-alpine")
            .withCommand("redis-server", "--requirepass", "clave-redis").withExposedPorts(6379);

    @DynamicPropertySource
    static void propiedades(DynamicPropertyRegistry r) {
        r.add("spring.data.redis.host", redis::getHost);
        r.add("spring.data.redis.port", () -> redis.getMappedPort(6379));
        r.add("spring.data.redis.password", () -> "clave-redis");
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
    PlatformTransactionManager transacciones;

    String admin;
    long id;

    @BeforeEach
    void preparar() throws Exception {
        jdbc.update("DELETE FROM usuario WHERE email <> 'admin@test.ec'");
        id = auth.crear("Luis", "luis@test.ec", CLAVE, Rol.TECNICO).id();
        admin = json.readTree(entrar("admin@test.ec", "Admin12345")).get("accessToken").asText();
    }

    @Test
    void desactivarAnotaElCorteConCaducidadYReactivarNo() throws Exception {
        long antes = System.currentTimeMillis();
        cambiar(id, "{\"activo\":false}").andExpect(jsonPath("$.sesion_cortada").value(true));
        long corte = corte();
        assertThat(corte).isBetween(antes, System.currentTimeMillis());
        assertThat(almacen.getExpire(clave())).isBetween(MAX_TTL - 60, MAX_TTL);

        cambiar(id, "{\"activo\":true}").andExpect(jsonPath("$.sesion_cortada").doesNotExist());
        assertThat(corte()).isEqualTo(corte);
    }

    @Test
    void repetirLaPeticionRepiteElCorte() throws Exception {
        cambiar(id, "{\"activo\":false}");
        almacen.delete(clave()); // como si Redis hubiera fallado la primera vez
        cambiar(id, "{\"activo\":false}").andExpect(jsonPath("$.sesion_cortada").value(true));
        assertThat(almacen.hasKey(clave())).isTrue();
    }

    @Test
    void unCorteAnteriorNoPisaAUnoPosterior() throws Exception {
        long despues = System.currentTimeMillis() + 60_000;
        almacen.opsForValue().set(clave(), "" + despues);
        cambiar(id, "{\"activo\":false}").andExpect(jsonPath("$.sesion_cortada").value(true));
        assertThat(corte()).isEqualTo(despues);
    }

    @Test
    void unCambioRechazadoOSobreUnoMismoNoCorta() throws Exception {
        long yo = jdbc.queryForObject("SELECT id FROM usuario WHERE email = 'admin@test.ec'", Long.class);
        pedirCambio(yo, "{\"rol\":\"ADMIN\"}").andExpect(status().isOk());
        pedirCambio(yo, "{\"activo\":false}").andExpect(status().isConflict());
        pedirCambio(id, "{\"rol\":\"CIUDADANO\"}").andExpect(status().isBadRequest());
        assertThat(almacen.keys("auth:corte:" + yo)).isEmpty();
        assertThat(almacen.hasKey(clave())).isFalse();
    }

    @Test
    void entrarJustoDespuesDelCambioDaUnTokenNuevoYVigente() throws Exception {
        for (int i = 0; i < 20; i++) {
            Rol rol = i % 2 == 0 ? Rol.SUPERVISOR : Rol.TECNICO;
            cambiar(id, "{\"rol\":\"" + rol + "\"}");
            JsonNode t = claims(entrar("luis@test.ec", CLAVE));
            assertThat(t.get("rol").asText()).isEqualTo(rol.name());
            assertThat(t.get("emitido_ms").asLong()).isGreaterThan(corte());
            assertThat(t.get("iat").asLong()).isEqualTo(t.get("emitido_ms").asLong() / 1000);
        }
    }

    @Test
    void entrarMientrasSeGuardaElCambioEsperaYLlevaElRolNuevo() throws Exception {
        try (ExecutorService hilo = Executors.newSingleThreadExecutor()) {
            Future<String> login = new TransactionTemplate(transacciones).execute(t -> {
                jdbc.update("UPDATE usuario SET rol = 'SUPERVISOR' WHERE id = ?", id);
                Future<String> f = hilo.submit(() -> entrar("luis@test.ec", CLAVE));
                assertThatThrownBy(() -> f.get(2, TimeUnit.SECONDS)).isInstanceOf(TimeoutException.class);
                return f;
            });
            assertThat(claims(login.get(10, TimeUnit.SECONDS)).get("rol").asText()).isEqualTo("SUPERVISOR");
        }
    }

    @Test
    void conEntradasSimultaneasNingunTokenVigenteLlevaElRolViejo() throws Exception {
        TreeMap<Long, String> cambios = new TreeMap<>(); // corte -> rol desde entonces
        cambios.put(0L, "TECNICO");
        List<JsonNode> tokens = new ArrayList<>();
        AtomicBoolean seguir = new AtomicBoolean(true);
        try (ExecutorService hilos = Executors.newFixedThreadPool(4)) {
            List<Future<List<JsonNode>>> entradas = new ArrayList<>();
            for (int h = 0; h < 4; h++) {
                entradas.add(hilos.submit(() -> {
                    List<JsonNode> mios = new ArrayList<>();
                    while (seguir.get()) {
                        mios.add(claims(entrar("luis@test.ec", CLAVE)));
                    }
                    return mios;
                }));
            }
            try {
                for (int i = 0; i < 25; i++) {
                    String rol = i % 2 == 0 ? "SUPERVISOR" : "TECNICO";
                    cambiar(id, "{\"rol\":\"" + rol + "\"}");
                    cambios.put(corte(), rol);
                    Thread.sleep(100);
                }
            } finally {
                seguir.set(false);
            }
            for (Future<List<JsonNode>> f : entradas) {
                tokens.addAll(f.get());
            }
        }
        assertThat(cambios).hasSize(26);
        assertThat(tokens).hasSizeGreaterThan(25);
        for (JsonNode t : tokens) {
            // Con «emitido <= corte» el gateway rechaza: vale el último cambio estrictamente anterior
            assertThat(t.get("rol").asText()).isEqualTo(cambios.lowerEntry(t.get("emitido_ms").asLong()).getValue());
        }
    }

    // --- Ayudas ---

    private String clave() {
        return "auth:corte:" + id;
    }

    private long corte() {
        return Long.parseLong(almacen.opsForValue().get(clave()));
    }

    private JsonNode claims(String respuesta) throws Exception {
        String token = json.readTree(respuesta).get("accessToken").asText();
        return json.readTree(Base64.getUrlDecoder().decode(token.split("\\.")[1]));
    }

    private String entrar(String email, String password) throws Exception {
        return mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
    }

    private ResultActions cambiar(long quien, String cuerpo) throws Exception {
        return pedirCambio(quien, cuerpo).andExpect(status().isOk());
    }

    private ResultActions pedirCambio(long quien, String cuerpo) throws Exception {
        return mvc.perform(patch("/api/auth/users/" + quien).contentType(MediaType.APPLICATION_JSON).content(cuerpo)
                .header("Authorization", "Bearer " + admin));
    }
}
