package ec.vectortrack.auth.administracion;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import ec.vectortrack.auth.autenticacion.AuthService;
import ec.vectortrack.auth.usuario.Rol;
import ec.vectortrack.auth.usuario.UsuarioRepository;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.Collectors;
import java.util.stream.LongStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

/** Lista de usuarios, activar o desactivar, cambio de rol y nombres para el historial. */
@SpringBootTest(properties = {
        "app.jwt.secret=clave-de-prueba-de-al-menos-32-bytes",
        "app.admin.email=admin@test.ec",
        "app.admin.password=Admin12345",
        "spring.data.redis.port=1" // sin Redis: el corte se prueba en CorteFlowTest
})
@AutoConfigureMockMvc
@Testcontainers
@ExtendWith(OutputCaptureExtension.class)
class AdministracionFlowTest {

    private static final String CLAVE = "Secreto123";

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>(
            DockerImageName.parse("postgis/postgis:16-3.4").asCompatibleSubstituteFor("postgres"));

    @Autowired
    MockMvc mvc;
    @Autowired
    ObjectMapper json;
    @Autowired
    JdbcTemplate jdbc;
    @Autowired
    AuthService auth;
    @Autowired
    UsuarioRepository usuarios;
    @Autowired
    PlatformTransactionManager transacciones;
    @MockitoSpyBean
    PasswordEncoder encoder;

    String admin;
    long adminId;

    @BeforeEach
    void preparar() throws Exception {
        jdbc.update("DELETE FROM usuario WHERE email <> 'admin@test.ec'");
        adminId = jdbc.queryForObject("SELECT id FROM usuario WHERE email = 'admin@test.ec'", Long.class);
        admin = token("admin@test.ec", "Admin12345");
    }

    // --- Permisos ---

    @ParameterizedTest
    @ValueSource(strings = {"TECNICO", "SUPERVISOR", "CIUDADANO"})
    void soloAdminListaYCambia(String rol) throws Exception {
        long id = crear("Otra", "otra@test.ec", Rol.valueOf(rol));
        String t = token("otra@test.ec", CLAVE);
        con(get("/api/auth/users"), t).andExpect(status().isForbidden());
        cambiar(t, id, "{\"activo\":true}").andExpect(status().isForbidden());
        con(get("/api/auth/users/nombres").param("ids", "1"), t)
                .andExpect(rol.equals("SUPERVISOR") ? status().isOk() : status().isForbidden());
        con(get("/api/auth/users/nombres").param("rol", "TECNICO"), t)
                .andExpect(rol.equals("SUPERVISOR") ? status().isOk() : status().isForbidden());
    }

    @Test
    void sinTokenNada() throws Exception {
        mvc.perform(get("/api/auth/users")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/auth/users/nombres").param("ids", "1")).andExpect(status().isUnauthorized());
        mvc.perform(patch("/api/auth/users/1").contentType(MediaType.APPLICATION_JSON).content("{\"activo\":false}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void unAdminDesactivadoODegradadoYaNoAdministraAunqueSuTokenSigaVigente() throws Exception {
        long otro = crear("Otro", "otro@test.ec", Rol.ADMIN);
        long tecnico = crear("Luis", "luis@test.ec", Rol.TECNICO);
        String t = token("otro@test.ec", CLAVE);
        for (String cambio : List.of("{\"activo\":false}", "{\"activo\":true,\"rol\":\"SUPERVISOR\"}")) {
            cambiar(admin, otro, cambio).andExpect(status().isOk());
            con(get("/api/auth/users"), t).andExpect(status().isForbidden());
            cambiar(t, tecnico, "{\"activo\":false}").andExpect(status().isForbidden());
            con(post("/api/auth/users"), t, """
                    {"nombre":"X","email":"x@test.ec","password":"Secreto123","rol":"ADMIN"}""")
                    .andExpect(status().isForbidden());
        }
        assertThat(activo(tecnico)).isTrue();
        assertThat(usuarios.existsByEmail("x@test.ec")).isFalse();
    }

    // --- Lista ---

    @Test
    void listaSoloPersonalSinHashYLaCiudadaniaSePideAparte() throws Exception {
        crear("Luis", "luis@test.ec", Rol.TECNICO);
        crear("Eva", "eva@test.ec", Rol.CIUDADANO);
        String cuerpo = con(get("/api/auth/users"), admin)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(2))
                .andExpect(jsonPath("$.pagina").value(1))
                .andExpect(jsonPath("$.tamano").value(25))
                .andExpect(jsonPath("$.items[1].nombre").value("Luis"))
                .andExpect(jsonPath("$.items[1].email").value("luis@test.ec"))
                .andExpect(jsonPath("$.items[1].rol").value("TECNICO"))
                .andExpect(jsonPath("$.items[1].activo").value(true))
                .andExpect(jsonPath("$.items[1].creado_en").isString())
                .andReturn().getResponse().getContentAsString();
        assertThat(cuerpo).doesNotContainIgnoringCase("password").doesNotContain("$2a$");
        List<String> campos = new ArrayList<>();
        json.readTree(cuerpo).get("items").get(0).fieldNames().forEachRemaining(campos::add);
        assertThat(campos).containsExactlyInAnyOrder("id", "nombre", "email", "rol", "activo", "creado_en");

        assertThat(correos("rol", "CIUDADANO")).containsExactly("eva@test.ec");
        assertThat(correos("rol", "TECNICO")).containsExactly("luis@test.ec");
    }

    @Test
    void laListaMarcaSoloLasCuentasQueEntranUnicamenteConGoogle() throws Exception {
        long mixta = crear("Eva", "eva@test.ec", Rol.CIUDADANO);
        jdbc.update("UPDATE usuario SET google_sub = 'g-mixta' WHERE id = ?", mixta);
        deGoogle("Zoe", "zoe@gmail.com", "CIUDADANO");
        String cuerpo = con(get("/api/auth/users").param("rol", "CIUDADANO"), admin)
                .andExpect(jsonPath("$.items[0].nombre").value("Eva"))
                .andExpect(jsonPath("$.items[0].solo_google").doesNotExist())
                .andExpect(jsonPath("$.items[1].nombre").value("Zoe"))
                .andExpect(jsonPath("$.items[1].solo_google").value(true))
                .andReturn().getResponse().getContentAsString();
        assertThat(cuerpo).doesNotContain("g-mixta").doesNotContain("sub-zoe");
    }

    @Test
    void buscaPorNombreOCorreoSinMayusculasYFiltraPorEstado() throws Exception {
        long ines = crear("Inés Peña", "campo1@test.ec", Rol.TECNICO);
        crear("Luis", "luis_a@test.ec", Rol.TECNICO);
        crear("Marta 100%", "luisxa@test.ec", Rol.TECNICO);
        assertThat(correos("q", "PEÑA")).containsExactly("campo1@test.ec");
        assertThat(correos("q", " Campo1@ ")).containsExactly("campo1@test.ec");
        // % y _ son texto, no comodines
        assertThat(correos("q", "luis_a")).containsExactly("luis_a@test.ec");
        assertThat(correos("q", "%")).containsExactly("luisxa@test.ec");
        assertThat(correos("q", "!")).isEmpty();

        cambiar(admin, ines, "{\"activo\":false}").andExpect(status().isOk());
        assertThat(correos("activo", "false")).containsExactly("campo1@test.ec");
        assertThat(correos("activo", "true")).hasSize(3).doesNotContain("campo1@test.ec");
    }

    @Test
    void pagina() throws Exception {
        for (int i = 1; i <= 4; i++) {
            crear("T" + i, "t" + i + "@test.ec", Rol.TECNICO);
        }
        assertThat(correos("rol", "TECNICO", "tamano", "3")).containsExactly("t1@test.ec", "t2@test.ec", "t3@test.ec");
        assertThat(correos("rol", "TECNICO", "tamano", "3", "pagina", "2")).containsExactly("t4@test.ec");
        con(get("/api/auth/users").param("rol", "TECNICO").param("tamano", "3").param("pagina", "9"), admin)
                .andExpect(status().isOk()).andExpect(jsonPath("$.items").isEmpty()).andExpect(jsonPath("$.total").value(4));
    }

    @ParameterizedTest
    @ValueSource(strings = {"tamano=101", "tamano=0", "pagina=0", "pagina=x", "pagina=2147483647", "rol=JEFE", "activo=quizas"})
    void parametrosInvalidosDan400(String consulta) throws Exception {
        con(get("/api/auth/users?" + consulta), admin).andExpect(status().isBadRequest());
    }

    // --- Activar, desactivar y rol ---

    @Test
    void desactivadoNoEntraYReactivadoSi() throws Exception {
        long id = crear("Luis", "luis@test.ec", Rol.TECNICO);
        cambiar(admin, id, "{\"activo\":false}").andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(id))
                .andExpect(jsonPath("$.activo").value(false))
                .andExpect(jsonPath("$.rol").value("TECNICO"));
        login("luis@test.ec", CLAVE).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.detail").value("Tu cuenta está desactivada"));
        // Con la clave mala no se revela que la cuenta existe
        String mala = login("luis@test.ec", "incorrecta1").andExpect(status().isUnauthorized())
                .andReturn().getResponse().getContentAsString();
        String nadie = login("nadie@test.ec", "incorrecta1").andExpect(status().isUnauthorized())
                .andReturn().getResponse().getContentAsString();
        assertThat(mala).isEqualTo(nadie);

        cambiar(admin, id, "{\"activo\":true}").andExpect(status().isOk());
        login("luis@test.ec", CLAVE).andExpect(status().isOk());
    }

    @Test
    void siRedisNoRespondeElCambioSeGuardaYSeAvisa() throws Exception {
        long id = crear("Luis", "luis@test.ec", Rol.TECNICO);
        cambiar(admin, id, "{\"activo\":false}").andExpect(status().isOk())
                .andExpect(jsonPath("$.activo").value(false))
                .andExpect(jsonPath("$.sesion_cortada").value(false));
        assertThat(activo(id)).isFalse();
        mvc.perform(get("/actuator/health")).andExpect(status().isOk());
    }

    @Test
    void cambiaElRolYElSiguienteTokenLoLleva() throws Exception {
        long id = crear("Luis", "luis@test.ec", Rol.TECNICO);
        cambiar(admin, id, "{\"rol\":\"SUPERVISOR\"}").andExpect(status().isOk()).andExpect(jsonPath("$.rol").value("SUPERVISOR"));
        con(get("/api/auth/users/nombres").param("ids", "" + id), token("luis@test.ec", CLAVE)).andExpect(status().isOk());
    }

    @Test
    void cuerposInvalidosEInexistente() throws Exception {
        long id = crear("Luis", "luis@test.ec", Rol.TECNICO);
        for (String malo : List.of("{}", "{\"rol\":\"CIUDADANO\"}", "{\"rol\":\"JEFE\"}", "{\"email\":\"x@y.ec\"}", "[")) {
            cambiar(admin, id, malo).andExpect(status().isBadRequest());
        }
        cambiar(admin, 999_999, "{\"activo\":false}").andExpect(status().isNotFound());
        assertThat(usuarios.findById(id).orElseThrow().getRol()).isEqualTo(Rol.TECNICO);
    }

    @Test
    void nadieSeDesactivaNiSeQuitaElRolASiMismo() throws Exception {
        crear("Otro", "otro@test.ec", Rol.ADMIN);
        cambiar(admin, adminId, "{\"activo\":false}").andExpect(status().isConflict()).andExpect(jsonPath("$.detail").isString());
        cambiar(admin, adminId, "{\"rol\":\"TECNICO\"}").andExpect(status().isConflict());
        assertThat(activo(adminId)).isTrue();
        assertThat(usuarios.findById(adminId).orElseThrow().getRol()).isEqualTo(Rol.ADMIN);
    }

    @ParameterizedTest
    @ValueSource(strings = {"TECNICO", "SUPERVISOR"})
    void laCiudadaniaPasaATecnicoOSupervisionPeroNuncaDirectoAAdmin(String rol) throws Exception {
        long id = crear("Eva", "eva@test.ec", Rol.CIUDADANO);
        long google = deGoogle("Zoe", "zoe@gmail.com", "CIUDADANO");
        for (long quien : List.of(id, google)) {
            cambiar(admin, quien, "{\"activo\":false,\"rol\":\"ADMIN\"}").andExpect(status().isConflict())
                    .andExpect(jsonPath("$.detail").isString());
            assertThat(activo(quien)).isTrue();
            assertThat(rol(quien)).isEqualTo("CIUDADANO");
            cambiar(admin, quien, "{\"rol\":\"" + rol + "\"}").andExpect(status().isOk())
                    .andExpect(jsonPath("$.rol").value(rol))
                    .andExpect(jsonPath("$.sesion_cortada").exists());
            assertThat(rol(quien)).isEqualTo(rol);
        }
        cambiar(admin, id, "{\"activo\":false}").andExpect(status().isOk());
        assertThat(activo(id)).isFalse();
    }

    @Test
    void sinContrasenaNadieLlegaAAdmin() throws Exception {
        long id = deGoogle("Zoe", "zoe@gmail.com", "SUPERVISOR");
        cambiar(admin, id, "{\"rol\":\"ADMIN\"}").andExpect(status().isConflict())
                .andExpect(jsonPath("$.detail").value("Para administrar hace falta una cuenta con contraseña"));
        assertThat(rol(id)).isEqualTo("SUPERVISOR");
    }

    @Test
    void soloQuienEntraUnicamenteConGoogleVuelveACiudadania() throws Exception {
        for (String rol : List.of("TECNICO", "SUPERVISOR")) {
            long google = deGoogle("G" + rol, "g" + rol.toLowerCase() + "@gmail.com", rol);
            cambiar(admin, google, "{\"rol\":\"CIUDADANO\"}").andExpect(status().isOk())
                    .andExpect(jsonPath("$.rol").value("CIUDADANO"));
            // Unida a Google, pero con contraseña: sigue siendo personal
            long mixta = crear("M" + rol, "m" + rol.toLowerCase() + "@test.ec", Rol.valueOf(rol));
            jdbc.update("UPDATE usuario SET google_sub = ? WHERE id = ?", "mixta-" + rol, mixta);
            cambiar(admin, mixta, "{\"rol\":\"CIUDADANO\"}").andExpect(status().isBadRequest());
            assertThat(rol(mixta)).isEqualTo(rol);
        }
        cambiar(admin, adminId, "{\"rol\":\"CIUDADANO\"}").andExpect(status().isConflict());
        assertThat(rol(adminId)).isEqualTo("ADMIN");
    }

    @Test
    void dosAdminQueSeDesactivanALaVezDejanUno() throws Exception {
        long a = crear("A", "a@test.ec", Rol.ADMIN);
        long b = crear("B", "b@test.ec", Rol.ADMIN);
        String ta = token("a@test.ec", CLAVE);
        String tb = token("b@test.ec", CLAVE);
        try (ExecutorService hilos = Executors.newFixedThreadPool(2)) {
            for (int vuelta = 0; vuelta < 20; vuelta++) {
                jdbc.update("UPDATE usuario SET activo = (id IN (?, ?)) WHERE rol = 'ADMIN'", a, b);
                CyclicBarrier salida = new CyclicBarrier(2);
                Future<Integer> ra = hilos.submit(alaVez(salida, ta, b));
                Future<Integer> rb = hilos.submit(alaVez(salida, tb, a));
                assertThat(List.of(ra.get(), rb.get())).containsExactlyInAnyOrder(200, 403);
                assertThat(jdbc.queryForObject("SELECT count(*) FROM usuario WHERE rol = 'ADMIN' AND activo", Integer.class))
                        .isEqualTo(1);
            }
        } finally {
            jdbc.update("UPDATE usuario SET activo = true WHERE id = ?", adminId);
        }
    }

    // --- Escrituras de la cuenta propia que coinciden con una desactivación ---

    @Test
    void renombrarseNoReactivaAQuienSeDesactivaEnEseInstante() {
        long id = crear("Luis", "luis@test.ec", Rol.TECNICO);
        new TransactionTemplate(transacciones).executeWithoutResult(t -> {
            usuarios.findById(id).orElseThrow(); // leído como activo
            desactivarAparte(id);
            auth.renombrar(id, "Luis Nuevo");
        });
        assertThat(activo(id)).isFalse();
        assertThat(usuarios.findById(id).orElseThrow().getNombre()).isEqualTo("Luis Nuevo");
    }

    @Test
    void cambiarLaClaveNoReactivaAQuienSeDesactivaEnEseInstante() throws Exception {
        long id = crear("Luis", "luis@test.ec", Rol.TECNICO);
        String t = token("luis@test.ec", CLAVE);
        doAnswer(i -> {
            desactivarAparte(id);
            return i.callRealMethod();
        }).when(encoder).matches(eq(CLAVE), any());
        con(put("/api/auth/me/password"), t, "{\"passwordActual\":\"" + CLAVE + "\",\"passwordNueva\":\"Nueva12345\"}")
                .andExpect(status().isNoContent());
        assertThat(activo(id)).isFalse();
    }

    // --- Nombres ---

    @Test
    void nombresDaSoloIdYNombreDelPersonalTambienDesactivado() throws Exception {
        long luis = crear("Luis", "luis@test.ec", Rol.TECNICO);
        long eva = crear("Eva", "eva@test.ec", Rol.CIUDADANO);
        crear("Sup", "sup@test.ec", Rol.SUPERVISOR);
        cambiar(admin, luis, "{\"activo\":false}").andExpect(status().isOk());
        String cuerpo = con(get("/api/auth/users/nombres").param("ids", luis + "," + eva + ",999999," + luis), token("sup@test.ec", CLAVE))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(json.readTree(cuerpo)).isEqualTo(json.readTree("[{\"id\":" + luis + ",\"nombre\":\"Luis\"}]"));
    }

    @Test
    void nombresAdmiteHasta100() throws Exception {
        String cien = LongStream.rangeClosed(1, 100).mapToObj(Long::toString).collect(Collectors.joining(","));
        con(get("/api/auth/users/nombres").param("ids", cien), admin).andExpect(status().isOk());
        con(get("/api/auth/users/nombres").param("ids", cien + ",101"), admin).andExpect(status().isBadRequest());
        con(get("/api/auth/users/nombres").param("ids", "x"), admin).andExpect(status().isBadRequest());
        con(get("/api/auth/users/nombres"), admin).andExpect(status().isBadRequest());
        con(get("/api/auth/users/nombres").param("ids", ""), admin).andExpect(status().isOk()).andExpect(jsonPath("$").isEmpty());
    }

    @Test
    void nombresPorRolDaLosTecnicosActivosParaAsignarles() throws Exception {
        long zoe = crear("Zoe", "zoe@test.ec", Rol.TECNICO);
        long ana = crear("ana", "ana@test.ec", Rol.TECNICO);
        long baja = crear("Baja", "baja@test.ec", Rol.TECNICO);
        crear("Eva", "eva@test.ec", Rol.CIUDADANO);
        crear("Sup", "sup@test.ec", Rol.SUPERVISOR);
        cambiar(admin, baja, "{\"activo\":false}").andExpect(status().isOk());
        String cuerpo = con(get("/api/auth/users/nombres").param("rol", "TECNICO"), token("sup@test.ec", CLAVE))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(json.readTree(cuerpo)).isEqualTo(json.readTree(
                "[{\"id\":" + ana + ",\"nombre\":\"ana\"},{\"id\":" + zoe + ",\"nombre\":\"Zoe\"}]"));
        for (String otro : List.of("CIUDADANO", "SUPERVISOR", "ADMIN", "JEFE")) {
            con(get("/api/auth/users/nombres").param("rol", otro), admin).andExpect(status().isBadRequest());
        }
        con(get("/api/auth/users/nombres").param("rol", "TECNICO").param("ids", "1"), admin).andExpect(status().isBadRequest());
    }

    // --- Registro ---

    @Test
    void elRegistroLlevaSoloIds(CapturedOutput salida) throws Exception {
        long id = crear("Nombre-Privado", "correo-privado@test.ec", Rol.TECNICO);
        cambiar(admin, id, "{\"activo\":false,\"rol\":\"SUPERVISOR\"}").andExpect(status().isOk());
        login("correo-privado@test.ec", CLAVE).andExpect(status().isForbidden());
        assertThat(salida.getAll())
                .contains("usuario " + id + " desactivado por " + adminId)
                .contains("usuario " + id + " pasa de TECNICO a SUPERVISOR por " + adminId)
                .doesNotContain("correo-privado").doesNotContain("Nombre-Privado").doesNotContain(admin).doesNotContain(CLAVE);
    }

    // --- Ayudas ---

    private Callable<Integer> alaVez(CyclicBarrier salida, String token, long id) {
        return () -> {
            salida.await();
            return cambiar(token, id, "{\"activo\":false}").andReturn().getResponse().getStatus();
        };
    }

    private void desactivarAparte(long id) {
        TransactionTemplate otra = new TransactionTemplate(transacciones);
        otra.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        otra.executeWithoutResult(t -> jdbc.update("UPDATE usuario SET activo = false WHERE id = ?", id));
    }

    private boolean activo(long id) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT activo FROM usuario WHERE id = ?", Boolean.class, id));
    }

    private String rol(long id) {
        return jdbc.queryForObject("SELECT rol FROM usuario WHERE id = ?", String.class, id);
    }

    /** Una cuenta que entra únicamente con Google. */
    private long deGoogle(String nombre, String email, String rol) {
        return jdbc.queryForObject("INSERT INTO usuario (nombre, email, google_sub, rol) VALUES (?, ?, ?, ?) RETURNING id",
                Long.class, nombre, email, "sub-" + nombre.toLowerCase(), rol);
    }

    private long crear(String nombre, String email, Rol rol) {
        return auth.crear(nombre, email, CLAVE, rol).id();
    }

    private List<String> correos(String... parametros) throws Exception {
        MockHttpServletRequestBuilder req = get("/api/auth/users");
        for (int i = 0; i < parametros.length; i += 2) {
            req.param(parametros[i], parametros[i + 1]);
        }
        String r = con(req, admin).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        List<String> salida = new ArrayList<>();
        for (JsonNode u : json.readTree(r).get("items")) {
            salida.add(u.get("email").asText());
        }
        return salida;
    }

    private ResultActions login(String email, String password) throws Exception {
        return mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}"));
    }

    private String token(String email, String password) throws Exception {
        String r = login(email, password).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return json.readTree(r).get("accessToken").asText();
    }

    private ResultActions cambiar(String token, long id, String cuerpo) throws Exception {
        return con(patch("/api/auth/users/" + id), token, cuerpo);
    }

    private ResultActions con(MockHttpServletRequestBuilder req, String token) throws Exception {
        return mvc.perform(req.header("Authorization", "Bearer " + token));
    }

    private ResultActions con(MockHttpServletRequestBuilder req, String token, String cuerpo) throws Exception {
        return con(req.contentType(MediaType.APPLICATION_JSON).characterEncoding(StandardCharsets.UTF_8).content(cuerpo), token);
    }
}
