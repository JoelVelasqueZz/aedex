package ec.vectortrack.auth.autenticacion;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

/** D7: nombre, contraseña y borrado de la cuenta propia. */
@SpringBootTest(properties = {
        "app.jwt.secret=clave-de-prueba-de-al-menos-32-bytes",
        "app.admin.email=admin@test.ec",
        "app.admin.password=Admin12345"
})
@AutoConfigureMockMvc
@Testcontainers
@ExtendWith(OutputCaptureExtension.class)
class CuentaFlowTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>(
            DockerImageName.parse("postgis/postgis:16-3.4").asCompatibleSubstituteFor("postgres"));

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper json;

    @Test
    void cambiaElNombreYRechazaUnoVacio() throws Exception {
        registrar("nombre@test.ec", "Secreto123");
        String t = token("nombre@test.ec", "Secreto123");
        con(put("/api/auth/me"), t, "{\"nombre\":\"  Ana María  \"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nombre").value("Ana María"));
        mvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + t))
                .andExpect(jsonPath("$.nombre").value("Ana María"));
        con(put("/api/auth/me"), t, "{\"nombre\":\"   \"}").andExpect(status().isBadRequest());
        mvc.perform(put("/api/auth/me").contentType(MediaType.APPLICATION_JSON).content("{\"nombre\":\"X\"}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void cambiarLaContrasenaPideLaActualYUsaLaNuevaEnElLogin() throws Exception {
        registrar("clave@test.ec", "Secreto123");
        String t = token("clave@test.ec", "Secreto123");

        con(put("/api/auth/me/password"), t, cambio("equivocada1", "Nueva12345")).andExpect(status().isForbidden());
        con(put("/api/auth/me/password"), t, cambio("Secreto123", "Secreto123")).andExpect(status().isBadRequest());
        con(put("/api/auth/me/password"), t, cambio("Secreto123", "corta")).andExpect(status().isBadRequest());
        con(put("/api/auth/me/password"), t, cambio("Secreto123", "Nueva12345")).andExpect(status().isNoContent());

        login("clave@test.ec", "Secreto123").andExpect(status().isUnauthorized());
        login("clave@test.ec", "Nueva12345").andExpect(status().isOk());
    }

    @Test
    void tras_cinco_contrasenas_falladas_responde_429_aunque_la_proxima_sea_correcta() throws Exception {
        registrar("tope@test.ec", "Secreto123");
        String t = token("tope@test.ec", "Secreto123");
        for (int i = 0; i < 5; i++) {
            con(post("/api/auth/me/verificar"), t, "{\"password\":\"mala-" + i + "\"}").andExpect(status().isForbidden());
        }
        con(post("/api/auth/me/verificar"), t, "{\"password\":\"Secreto123\"}").andExpect(status().isTooManyRequests());
        con(delete("/api/auth/me"), t, "{\"password\":\"Secreto123\"}").andExpect(status().isTooManyRequests());
        // la cuenta sigue ahí
        login("tope@test.ec", "Secreto123").andExpect(status().isOk());
    }

    @Test
    void verificarNoCambiaNada() throws Exception {
        registrar("verifica@test.ec", "Secreto123");
        String t = token("verifica@test.ec", "Secreto123");
        con(post("/api/auth/me/verificar"), t, "{\"password\":\"incorrecta1\"}").andExpect(status().isForbidden());
        con(post("/api/auth/me/verificar"), t, "{\"password\":\"Secreto123\"}").andExpect(status().isNoContent());
        login("verifica@test.ec", "Secreto123").andExpect(status().isOk());
    }

    @Test
    void ciudadaniaBorraSuCuentaConSuContrasenaYSePuedeRepetir() throws Exception {
        registrar("borra@test.ec", "Secreto123");
        String t = token("borra@test.ec", "Secreto123");

        con(delete("/api/auth/me"), t, "{\"password\":\"equivocada1\"}").andExpect(status().isForbidden());
        login("borra@test.ec", "Secreto123").andExpect(status().isOk());
        mvc.perform(delete("/api/auth/me").contentType(MediaType.APPLICATION_JSON).content("{\"password\":\"Secreto123\"}"))
                .andExpect(status().isUnauthorized());

        con(delete("/api/auth/me"), t, "{\"password\":\"Secreto123\"}").andExpect(status().isNoContent());
        login("borra@test.ec", "Secreto123").andExpect(status().isUnauthorized());
        // Repetir tras un fallo a medias (la app borra primero los reportes y después la cuenta)
        con(delete("/api/auth/me"), t, "{\"password\":\"Secreto123\"}").andExpect(status().isNoContent());
        // y el correo queda libre
        registrar("borra@test.ec", "Otra123456");
    }

    @Test
    void elPersonalNoBorraSuCuentaPorAqui() throws Exception {
        String admin = token("admin@test.ec", "Admin12345");
        con(post("/api/auth/users"), admin,
                "{\"nombre\":\"Luis\",\"email\":\"luis.cuenta@test.ec\",\"password\":\"Secreto123\",\"rol\":\"TECNICO\"}")
                .andExpect(status().isCreated());
        String tecnico = token("luis.cuenta@test.ec", "Secreto123");
        con(delete("/api/auth/me"), tecnico, "{\"password\":\"Secreto123\"}").andExpect(status().isForbidden());
        con(delete("/api/auth/me"), admin, "{\"password\":\"Admin12345\"}").andExpect(status().isForbidden());
        login("luis.cuenta@test.ec", "Secreto123").andExpect(status().isOk());
        login("admin@test.ec", "Admin12345").andExpect(status().isOk());
    }

    @Test
    void ningunaContrasenaNiTokenQuedaEnLosLogs(CapturedOutput salida) throws Exception {
        registrar("logs@test.ec", "ClaveSecreta-Logs1");
        String t = token("logs@test.ec", "ClaveSecreta-Logs1");
        con(put("/api/auth/me/password"), t, cambio("ClaveSecreta-Logs1", "ClaveNueva-Logs22")).andExpect(status().isNoContent());
        con(post("/api/auth/me/verificar"), t, "{\"password\":\"Mala-Logs-33\"}").andExpect(status().isForbidden());
        con(delete("/api/auth/me"), t, "{\"password\":\"ClaveNueva-Logs22\"}").andExpect(status().isNoContent());
        assertThat(salida.getAll())
                .doesNotContain("ClaveSecreta-Logs1")
                .doesNotContain("ClaveNueva-Logs22")
                .doesNotContain("Mala-Logs-33")
                .doesNotContain(t);
    }

    private static String cambio(String actual, String nueva) {
        return "{\"passwordActual\":\"" + actual + "\",\"passwordNueva\":\"" + nueva + "\"}";
    }

    private void registrar(String email, String password) throws Exception {
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"Prueba\",\"email\":\"" + email + "\",\"password\":\"" + password + "\"}"))
                .andExpect(status().isCreated());
    }

    private ResultActions login(String email, String password) throws Exception {
        return mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}"));
    }

    private String token(String email, String password) throws Exception {
        String r = login(email, password).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return json.readTree(r).get("accessToken").asText();
    }

    private ResultActions con(org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder req, String token, String cuerpo)
            throws Exception {
        return mvc.perform(req.contentType(MediaType.APPLICATION_JSON).content(cuerpo).header("Authorization", "Bearer " + token));
    }
}
