package ec.vectortrack.auth.autenticacion;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

@SpringBootTest(properties = {
        "app.jwt.secret=clave-de-prueba-de-al-menos-32-bytes",
        "app.admin.email=admin@test.ec",
        "app.admin.password=Admin12345"
})
@AutoConfigureMockMvc
@Testcontainers
class AuthFlowTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>(
            DockerImageName.parse("postgis/postgis:16-3.4").asCompatibleSubstituteFor("postgres"));

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper json;

    @Test
    void registroLoginYPerfil() throws Exception {
        String registro = """
                {"nombre":"Ana","email":"ana@test.ec","password":"Secreto123","rol":"ADMIN"}""";
        enviar("/api/auth/register", registro)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.rol").value("CIUDADANO"));
        enviar("/api/auth/register", registro).andExpect(status().isConflict());

        String token = token("ana@test.ec", "Secreto123");
        mvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value("ana@test.ec"));

        mvc.perform(get("/api/auth/me")).andExpect(status().isUnauthorized());
        enviar("/api/auth/login", """
                {"email":"ana@test.ec","password":"incorrecta1"}""")
                .andExpect(status().isUnauthorized());
        enviar("/api/auth/register", """
                {"nombre":"","email":"no-es-email","password":"123"}""")
                .andExpect(status().isBadRequest());
    }

    @Test
    void soloElAdminCreaUsuariosConRol() throws Exception {
        String tecnico = """
                {"nombre":"Luis","email":"luis@test.ec","password":"Secreto123","rol":"TECNICO"}""";

        enviar("/api/auth/register", """
                {"nombre":"Eva","email":"eva@test.ec","password":"Secreto123"}""")
                .andExpect(status().isCreated());
        mvc.perform(post("/api/auth/users").contentType(MediaType.APPLICATION_JSON).content(tecnico)
                        .header("Authorization", "Bearer " + token("eva@test.ec", "Secreto123")))
                .andExpect(status().isForbidden());

        mvc.perform(post("/api/auth/users").contentType(MediaType.APPLICATION_JSON).content(tecnico)
                        .header("Authorization", "Bearer " + token("admin@test.ec", "Admin12345")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.rol").value("TECNICO"));
    }

    private org.springframework.test.web.servlet.ResultActions enviar(String ruta, String cuerpo) throws Exception {
        return mvc.perform(post(ruta).contentType(MediaType.APPLICATION_JSON).content(cuerpo));
    }

    private String token(String email, String password) throws Exception {
        String respuesta = enviar("/api/auth/login",
                "{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}")
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return json.readTree(respuesta).get("accessToken").asText();
    }
}
