package ec.vectortrack.auth.segundofactor;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;

import ec.vectortrack.auth.usuario.Rol;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.ResultActions;

/** Lo que pasa a la vez o a medias: un restablecimiento en mitad del ingreso y Redis que falla tarde. */
@SpringBootTest(properties = {
        "app.jwt.secret=clave-de-prueba-de-al-menos-32-bytes",
        "app.admin.email=" + ApoyoSegundoFactor.ADMIN,
        "app.admin.password=" + ApoyoSegundoFactor.CLAVE_ADMIN,
        "app.segundo-factor.clave=" + ApoyoSegundoFactor.CLAVE_CIFRADO
})
@Import(ApoyoSegundoFactor.ConReloj.class)
class SegundoFactorCarrerasTest extends ApoyoSegundoFactor {

    @MockitoSpyBean
    AlmacenTemporal temporal;
    @MockitoSpyBean
    StringRedisTemplate redisEspiado;

    @Test
    void restablecerMientrasSeCompruebaElCodigoNoDejaSesion() throws Exception {
        Activado a = activar("sup@test.ec", Rol.SUPERVISOR);
        String admin = sesion(ADMIN, CLAVE_ADMIN);
        String ticket = pendiente(login("sup@test.ec", CLAVE), "SEGUNDO_FACTOR");
        // El código ya se aceptó y el token todavía no existe: justo ahí llega el restablecimiento
        doAnswer(llamada -> {
            Object gastado = llamada.callRealMethod();
            assertThat(estado(borrar("/api/auth/users/" + a.id() + "/segundo-factor", admin))).isEqualTo(200);
            return gastado;
        }).when(temporal).gastar(anyString());

        ResultActions r = verificar(ticket, codigo(a.secreto()));

        assertThat(estado(r)).isEqualTo(401);
        assertThat(cuerpo(r).has("accessToken")).isFalse();
        assertThat(cuerpo(r).get("codigo").asText()).isEqualTo("PENDIENTE_VENCIDO");
    }

    @Test
    void siRedisFallaTrasGuardarLaActivacionLosCodigosSeEntreganIgual() throws Exception {
        crear("sup@test.ec", Rol.SUPERVISOR);
        String sesion = sesion("sup@test.ec", CLAVE);
        ResultActions alta = publicarCon("/api/auth/me/segundo-factor/alta", sesion, Map.of("password", CLAVE));
        byte[] secreto = new org.apache.commons.codec.binary.Base32().decode(cuerpo(alta).get("secreto").asText());
        fallaAlBorrar("auth:2fa:alta:");

        ResultActions r = publicarCon("/api/auth/me/segundo-factor/confirmar", sesion, Map.of("codigo", codigo(secreto)));

        assertThat(estado(r)).isEqualTo(200);
        assertThat(cuerpo(r).get("codigosRecuperacion")).hasSize(10);
    }

    @Test
    void siRedisNoPuedeBorrarLosFallosElCodigoDeRecuperacionIgualEntra() throws Exception {
        Activado a = activar("sup@test.ec", Rol.SUPERVISOR);
        String ticket = pendiente(login("sup@test.ec", CLAVE), "SEGUNDO_FACTOR");
        fallaAlBorrar("auth:2fa:fallos:");

        assertThat(estado(recuperar(ticket, a.recuperacion().get(0)))).isEqualTo(200);
    }

    @Test
    void siRedisNoPuedeDescontarElIntentoElCodigoBuenoIgualEntra() throws Exception {
        Activado a = activar("sup@test.ec", Rol.SUPERVISOR);
        String ticket = pendiente(login("sup@test.ec", CLAVE), "SEGUNDO_FACTOR");
        doThrow(new RedisConnectionFailureException("caído")).when(redisEspiado)
                .execute(any(), argThat((List<String> claves) -> claves != null && claves.get(0).startsWith("auth:2fa:diario:")));

        assertThat(estado(verificar(ticket, codigo(a.secreto())))).isEqualTo(200);
    }

    @ParameterizedTest
    @EnumSource(value = Rol.class, names = {"TECNICO", "CIUDADANO"})
    void restablecerAQuienNoPuedeTenerDosPasosNoLeCierraLaSesion(Rol rol) throws Exception {
        long id = crear("campo@test.ec", rol);

        ResultActions r = borrar("/api/auth/users/" + id + "/segundo-factor", sesion(ADMIN, CLAVE_ADMIN));

        assertThat(estado(r)).isEqualTo(409);
        assertThat(almacen.hasKey("auth:corte:" + id)).isFalse();
    }

    private void fallaAlBorrar(String prefijo) {
        doThrow(new RedisConnectionFailureException("caído")).when(redisEspiado)
                .delete(argThat((String clave) -> clave != null && clave.startsWith(prefijo)));
    }
}
