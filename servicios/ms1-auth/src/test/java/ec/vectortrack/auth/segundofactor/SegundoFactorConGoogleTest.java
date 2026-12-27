package ec.vectortrack.auth.segundofactor;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;

import com.fasterxml.jackson.databind.JsonNode;
import ec.vectortrack.auth.usuario.Rol;
import java.util.Map;
import org.apache.commons.codec.binary.Base32;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.ResultActions;

/** Cuentas que entran solo con Google: cambian de rol y confirman con Google donde otras escriben su contraseña. */
@SpringBootTest(properties = {
        "app.jwt.secret=clave-de-prueba-de-al-menos-32-bytes",
        "app.admin.email=" + ApoyoSegundoFactor.ADMIN,
        "app.admin.password=" + ApoyoSegundoFactor.CLAVE_ADMIN,
        "app.google.client-id=" + ApoyoSegundoFactor.CLIENTE,
        "app.segundo-factor.clave=" + ApoyoSegundoFactor.CLAVE_CIFRADO
})
@Import(ApoyoSegundoFactor.ConReloj.class)
class SegundoFactorConGoogleTest extends ApoyoSegundoFactor {

    private static final String RUTA = "/api/auth/me/segundo-factor";
    private static final String SUB = "g-amigo";
    private static final String CORREO = "amigo@gmail.com";

    private long id;
    private String admin;

    @BeforeEach
    void entrarComoCiudadania() throws Exception {
        sesionGoogle(true);
        id = idDe(CORREO);
        admin = sesion(ADMIN, CLAVE_ADMIN);
    }

    @ParameterizedTest
    @ValueSource(strings = {"TECNICO", "SUPERVISOR"})
    void alCambiarleElRolVuelveAEntrarConGoogleYDespuesVuelveACiudadania(String rol) throws Exception {
        cambiarRol(rol);
        String nueva = sesionGoogle(false);
        JsonNode yo = cuerpo(pedir("/api/auth/me", nueva));
        assertThat(yo.get("rol").asText()).isEqualTo(rol);
        assertThat(yo.get("tienePassword").asBoolean()).isFalse();
        // Mientras es del equipo no elimina su cuenta
        assertThat(estado(con(delete("/api/auth/me"),
                nueva, Map.of("googleToken", tokenGoogle(SUB, CORREO))))).isEqualTo(403);

        cambiarRol("CIUDADANO");
        assertThat(cuerpo(pedir("/api/auth/me", sesionGoogle(false))).get("rol").asText()).isEqualTo("CIUDADANO");
    }

    @Test
    void loActivaPideCodigosNuevosYLoDesactivaConfirmandoConGoogle() throws Exception {
        String sesion = comoSupervisor();
        byte[] secreto = activarConGoogle(sesion);
        assertThat(cuerpo(pedir(RUTA, sesion)).get("activo").asBoolean()).isTrue();

        ResultActions codigos = publicarCon(RUTA + "/codigos", sesion,
                Map.of("googleToken", tokenGoogle(SUB, CORREO), "codigo", codigo(secreto)));
        assertThat(estado(codigos)).isEqualTo(200);
        assertThat(cuerpo(codigos).get("codigosRecuperacion")).hasSize(10);
        siguienteIntervalo();

        ResultActions fuera = publicarCon(RUTA + "/desactivar", sesion,
                Map.of("googleToken", tokenGoogle(SUB, CORREO), "codigo", codigo(secreto)));
        assertThat(estado(fuera)).isEqualTo(200);
        assertThat(cuerpo(pedir(RUTA, sesion)).get("activo").asBoolean()).isFalse();
    }

    @Test
    void conGoogleTampocoSeSaltaElCodigoYEscribirloMalNoObligaAConfirmarOtraVez() throws Exception {
        String sesion = comoSupervisor();
        byte[] secreto = activarConGoogle(sesion);
        for (String ruta : new String[] {"/codigos", "/desactivar"}) {
            String token = tokenGoogle(SUB, CORREO);
            assertThat(estado(publicarCon(RUTA + ruta, sesion, Map.of("googleToken", token)))).isEqualTo(400);
            ResultActions mal = publicarCon(RUTA + ruta, sesion, Map.of("googleToken", token, "codigo", codigoMalo(secreto)));
            assertThat(estado(mal)).isEqualTo(403);
            assertThat(cuerpo(mal).get("codigo").asText()).isEqualTo("CODIGO_INCORRECTO");
            assertThat(estado(publicarCon(RUTA + ruta, sesion, Map.of("googleToken", token, "codigo", codigo(secreto)))))
                    .isEqualTo(200);
            siguienteIntervalo();
        }
    }

    @Test
    void otraCuentaDeGoogleUnTokenYaUsadoONadaSeRechazan() throws Exception {
        String sesion = comoSupervisor();
        ResultActions otra = publicarCon(RUTA + "/alta", sesion, Map.of("googleToken", tokenGoogle("g-otro", CORREO)));
        assertThat(estado(otra)).isEqualTo(403);
        assertThat(cuerpo(otra).get("codigo").asText()).isEqualTo("OTRA_CUENTA_GOOGLE");

        String token = tokenGoogle(SUB, CORREO);
        assertThat(estado(publicarCon(RUTA + "/alta", sesion, Map.of("googleToken", token)))).isEqualTo(200);
        ResultActions usado = publicarCon(RUTA + "/alta", sesion, Map.of("googleToken", token));
        assertThat(estado(usado)).isEqualTo(403);
        assertThat(cuerpo(usado).get("codigo").asText()).isEqualTo("GOOGLE_NO_VALIDO");

        assertThat(estado(publicarCon(RUTA + "/alta", sesion, Map.of()))).isEqualTo(400);
        assertThat(estado(publicarCon(RUTA + "/alta", sesion,
                Map.of("password", CLAVE, "googleToken", tokenGoogle(SUB, CORREO))))).isEqualTo(400);
        assertThat(estado(publicarCon(RUTA + "/alta", sesion, Map.of("password", CLAVE)))).isEqualTo(403);
        assertThat(cuerpo(pedir(RUTA, sesion)).get("activo").asBoolean()).isFalse();
    }

    @Test
    void quienTieneContrasenaNoLaPuedeSaltarConGoogle() throws Exception {
        long jefe = crear("jefe@test.ec", Rol.SUPERVISOR);
        jdbc.update("UPDATE usuario SET google_sub = 'g-jefe' WHERE id = ?", jefe);
        String sesion = sesion("jefe@test.ec", CLAVE);
        exigeContrasena(publicarCon(RUTA + "/alta", sesion, Map.of("googleToken", tokenGoogle("g-jefe", "jefe@test.ec"))));

        Activado a = activar(jefe, sesion, CLAVE);
        for (String ruta : new String[] {"/codigos", "/desactivar"}) {
            exigeContrasena(publicarCon(RUTA + ruta, sesion,
                    Map.of("googleToken", tokenGoogle("g-jefe", "jefe@test.ec"), "codigo", codigo(a.secreto()))));
        }
        assertThat(cuerpo(pedir(RUTA, sesion)).get("activo").asBoolean()).isTrue();
    }

    private void exigeContrasena(ResultActions r) throws Exception {
        assertThat(estado(r)).isEqualTo(403);
        assertThat(cuerpo(r).get("codigo").asText()).isEqualTo("USA_TU_CONTRASENA");
    }

    private byte[] activarConGoogle(String sesion) throws Exception {
        ResultActions alta = publicarCon(RUTA + "/alta", sesion, Map.of("googleToken", tokenGoogle(SUB, CORREO)));
        assertThat(estado(alta)).isEqualTo(200);
        byte[] secreto = new Base32().decode(cuerpo(alta).get("secreto").asText());
        assertThat(estado(publicarCon(RUTA + "/confirmar", sesion, Map.of("codigo", codigo(secreto))))).isEqualTo(200);
        siguienteIntervalo();
        return secreto;
    }

    private String comoSupervisor() throws Exception {
        cambiarRol("SUPERVISOR");
        return sesionGoogle(false);
    }

    private void cambiarRol(String rol) throws Exception {
        ResultActions r = con(patch("/api/auth/users/" + id), admin, Map.of("rol", rol));
        assertThat(estado(r)).isEqualTo(200);
        // Con el corte anotado, el gateway rechaza la sesión que tenía abierta
        assertThat(cuerpo(r).get("sesion_cortada").asBoolean()).isTrue();
        assertThat(almacen.hasKey("auth:corte:" + id)).isTrue();
    }

    private String sesionGoogle(boolean crear) throws Exception {
        ResultActions r = google(tokenGoogle(SUB, CORREO), crear, null);
        assertThat(estado(r)).isEqualTo(200);
        return cuerpo(r).get("accessToken").asText();
    }
}
