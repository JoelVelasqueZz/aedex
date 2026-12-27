package ec.vectortrack.auth.segundofactor;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.doThrow;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;

import com.fasterxml.jackson.databind.JsonNode;
import ec.vectortrack.auth.usuario.Rol;
import java.util.Map;
import org.apache.commons.codec.binary.Base32;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.ResultActions;

/** Con `SEGUNDO_FACTOR_OBLIGATORIO=SUPERVISOR,ADMIN`: se activa durante el ingreso, antes de tener sesión. */
@SpringBootTest(properties = {
        "app.jwt.secret=clave-de-prueba-de-al-menos-32-bytes",
        "app.admin.email=" + ApoyoSegundoFactor.ADMIN,
        "app.admin.password=" + ApoyoSegundoFactor.CLAVE_ADMIN,
        "app.google.client-id=" + ApoyoSegundoFactor.CLIENTE,
        "app.segundo-factor.clave=" + ApoyoSegundoFactor.CLAVE_CIFRADO,
        "app.segundo-factor.obligatorio=SUPERVISOR, ADMIN"
})
@Import(ApoyoSegundoFactor.ConReloj.class)
class SegundoFactorObligatorioTest extends ApoyoSegundoFactor {

    @MockitoSpyBean
    StringRedisTemplate redisEspiado;

    @Test
    void siRedisFallaTrasActivarLaSesionYLosCodigosSeEntreganIgual() throws Exception {
        crear("jefe@test.ec", Rol.SUPERVISOR);
        String ticket = pendiente(login("jefe@test.ec", CLAVE), "ALTA_SEGUNDO_FACTOR");
        byte[] secreto = secretoDe(ticket);
        doThrow(new RedisConnectionFailureException("caído")).when(redisEspiado)
                .delete(argThat((String clave) -> clave != null && !clave.startsWith("auth:2fa:fallos:")));

        ResultActions r = confirmar(ticket, codigo(secreto));

        assertThat(estado(r)).isEqualTo(200);
        assertThat(cuerpo(r).get("codigosRecuperacion")).hasSize(10);
        assertThat(cuerpo(r).get("accessToken").asText()).contains(".");
    }

    @ParameterizedTest
    @EnumSource(value = Rol.class, names = {"SUPERVISOR", "ADMIN"})
    void conContrasenaSeActivaAntesDeEntrar(Rol rol) throws Exception {
        long id = crear("jefe@test.ec", rol);
        String ticket = pendiente(login("jefe@test.ec", CLAVE), "ALTA_SEGUNDO_FACTOR");
        byte[] secreto = secretoDe(ticket);
        assertThat(filas()).isZero();

        ResultActions mal = confirmar(ticket, codigoMalo(secreto));
        assertThat(estado(mal)).isEqualTo(401);
        assertThat(cuerpo(mal).has("accessToken")).isFalse();
        assertThat(filas()).isZero();

        ResultActions bien = confirmar(ticket, codigo(secreto));
        assertThat(estado(bien)).isEqualTo(200);
        assertThat(cuerpo(bien).get("codigosRecuperacion")).hasSize(10);
        String sesion = cuerpo(bien).get("accessToken").asText();
        assertThat(cuerpo(pedir("/api/auth/me", sesion)).get("rol").asText()).isEqualTo(rol.name());
        JsonNode estado = cuerpo(pedir("/api/auth/me/segundo-factor", sesion));
        assertThat(estado.get("activo").asBoolean()).isTrue();
        assertThat(estado.get("obligatorio").asBoolean()).isTrue();
        assertThat(eventos(id)).contains("ACTIVADO");

        // El ticket ya no sirve, y el siguiente ingreso pide el código
        siguienteIntervalo();
        assertThat(estado(confirmar(ticket, codigo(secreto)))).isEqualTo(401);
        String otro = pendiente(login("jefe@test.ec", CLAVE), "SEGUNDO_FACTOR");
        assertThat(estado(verificar(otro, codigo(secreto)))).isEqualTo(200);
    }

    @ParameterizedTest
    @EnumSource(value = Rol.class, names = {"SUPERVISOR", "ADMIN"})
    void conGoogleYaUnidoTambien(Rol rol) throws Exception {
        long id = crear("jefe@test.ec", rol);
        jdbc.update("UPDATE usuario SET google_sub = 'g-9' WHERE id = ?", id);
        String ticket = pendiente(google(tokenGoogle("g-9", "jefe@test.ec"), false, null), "ALTA_SEGUNDO_FACTOR");
        ResultActions r = confirmar(ticket, codigo(secretoDe(ticket)));
        assertThat(estado(r)).isEqualTo(200);
        assertThat(cuerpo(r).get("accessToken").asText()).contains(".");
    }

    @ParameterizedTest
    @EnumSource(value = Rol.class, names = {"SUPERVISOR", "ADMIN"})
    void uniendoGoogleSeUneSoloAlTerminar(Rol rol) throws Exception {
        long id = crear("jefe@test.ec", rol);
        String abandonado = pendiente(google(tokenGoogle("g-2", "jefe@test.ec"), false, CLAVE), "ALTA_SEGUNDO_FACTOR");
        secretoDe(abandonado);
        // Abandonar a mitad no deja nada activo ni unido
        assertThat(filas()).isZero();
        assertThat(googleSub(id)).isNull();

        String ticket = pendiente(google(tokenGoogle("g-2", "jefe@test.ec"), false, CLAVE), "ALTA_SEGUNDO_FACTOR");
        assertThat(estado(confirmar(ticket, codigo(secretoDe(ticket))))).isEqualTo(200);
        assertThat(googleSub(id)).isEqualTo("g-2");
        assertThat(filas()).isEqualTo(1);
    }

    @Test
    void unaCuentaSoloDeGoogleQuePasaASupervisionLoActivaAlEntrarYDespuesSeLePide() throws Exception {
        assertThat(estado(google(tokenGoogle("g-amigo", "amigo@gmail.com"), true, null))).isEqualTo(200);
        long id = idDe("amigo@gmail.com");
        String admin = sesionDeAdmin();
        assertThat(estado(con(patch("/api/auth/users/" + id), admin, Map.of("rol", "SUPERVISOR")))).isEqualTo(200);
        assertThat(almacen.hasKey("auth:corte:" + id)).isTrue();

        String ticket = pendiente(google(tokenGoogle("g-amigo", "amigo@gmail.com"), false, null), "ALTA_SEGUNDO_FACTOR");
        byte[] secreto = secretoDe(ticket);
        ResultActions r = confirmar(ticket, codigo(secreto));
        assertThat(estado(r)).isEqualTo(200);
        assertThat(cuerpo(pedir("/api/auth/me", cuerpo(r).get("accessToken").asText())).get("rol").asText())
                .isEqualTo("SUPERVISOR");

        siguienteIntervalo();
        String otro = pendiente(google(tokenGoogle("g-amigo", "amigo@gmail.com"), false, null), "SEGUNDO_FACTOR");
        assertThat(estado(verificar(otro, codigo(secreto)))).isEqualTo(200);
    }

    @Test
    void elTicketDeActivacionNoSirveParaVerificar() throws Exception {
        crear("jefe@test.ec", Rol.SUPERVISOR);
        String ticket = pendiente(login("jefe@test.ec", CLAVE), "ALTA_SEGUNDO_FACTOR");
        byte[] secreto = secretoDe(ticket);
        assertThat(estado(verificar(ticket, codigo(secreto)))).isEqualTo(401);
        assertThat(estado(pedir("/api/auth/me", ticket))).isEqualTo(401);
    }

    @Test
    void sinHaberPedidoElSecretoNoSePuedeConfirmar() throws Exception {
        crear("jefe@test.ec", Rol.SUPERVISOR);
        String ticket = pendiente(login("jefe@test.ec", CLAVE), "ALTA_SEGUNDO_FACTOR");
        ResultActions r = confirmar(ticket, "123456");
        assertThat(estado(r)).isEqualTo(409);
        assertThat(cuerpo(r).get("codigo").asText()).isEqualTo("ALTA_VENCIDA");
    }

    @ParameterizedTest
    @EnumSource(value = Rol.class, names = {"TECNICO", "CIUDADANO"})
    void tecnicoYCiudadaniaEntranIgual(Rol rol) throws Exception {
        crear("campo@test.ec", rol);
        assertThat(estado(login("campo@test.ec", CLAVE))).isEqualTo(200);
    }

    @Test
    void desactivarObligadoCierraLaSesionYPideActivarloOtraVez() throws Exception {
        long id = crear("jefe@test.ec", Rol.SUPERVISOR);
        String ticket = pendiente(login("jefe@test.ec", CLAVE), "ALTA_SEGUNDO_FACTOR");
        byte[] secreto = secretoDe(ticket);
        String sesion = cuerpo(confirmar(ticket, codigo(secreto))).get("accessToken").asText();
        siguienteIntervalo();

        ResultActions r = publicarCon("/api/auth/me/segundo-factor/desactivar", sesion,
                Map.of("password", CLAVE, "codigo", codigo(secreto)));
        assertThat(estado(r)).isEqualTo(200);
        assertThat(cuerpo(r).get("sesionCerrada").asBoolean()).isTrue();
        assertThat(almacen.hasKey("auth:corte:" + id)).isTrue();
        pendiente(login("jefe@test.ec", CLAVE), "ALTA_SEGUNDO_FACTOR");
    }

    /** El ADMIN también está obligado: entra activándolo. */
    private String sesionDeAdmin() throws Exception {
        String ticket = pendiente(login(ADMIN, CLAVE_ADMIN), "ALTA_SEGUNDO_FACTOR");
        return cuerpo(confirmar(ticket, codigo(secretoDe(ticket)))).get("accessToken").asText();
    }

    private byte[] secretoDe(String ticket) throws Exception {
        ResultActions r = publicar("/api/auth/segundo-factor/alta", Map.of("pendiente", ticket));
        assertThat(estado(r)).isEqualTo(200);
        assertThat(cuerpo(r).get("uri").asText()).startsWith("otpauth://totp/AEDEX:");
        return new Base32().decode(cuerpo(r).get("secreto").asText());
    }

    private ResultActions confirmar(String ticket, String codigo) throws Exception {
        return publicar("/api/auth/segundo-factor/alta/confirmar", Map.of("pendiente", ticket, "codigo", codigo));
    }

    private int filas() {
        return jdbc.queryForObject("SELECT count(*) FROM segundo_factor", Integer.class);
    }
}
