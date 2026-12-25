package ec.vectortrack.auth.segundofactor;

import static org.assertj.core.api.Assertions.assertThat;

import ec.vectortrack.auth.usuario.Rol;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;

/** Sin `SEGUNDO_FACTOR_CLAVE`: la función no se ofrece, y quien ya lo tenía no entra sin código. */
@SpringBootTest(properties = {
        "app.jwt.secret=clave-de-prueba-de-al-menos-32-bytes",
        "app.admin.email=" + ApoyoSegundoFactor.ADMIN,
        "app.admin.password=" + ApoyoSegundoFactor.CLAVE_ADMIN
})
@Import(ApoyoSegundoFactor.ConReloj.class)
class SegundoFactorSinClaveTest extends ApoyoSegundoFactor {

    @Test
    void elServicioArrancaYNoOfreceActivarlo() throws Exception {
        crear("sup@test.ec", Rol.SUPERVISOR);
        String sesion = sesion("sup@test.ec", CLAVE);
        assertThat(cuerpo(pedir("/api/auth/me/segundo-factor", sesion)).get("disponible").asBoolean()).isFalse();
        assertThat(estado(publicarCon("/api/auth/me/segundo-factor/alta", sesion, Map.of("password", CLAVE)))).isEqualTo(503);
    }

    @Test
    void unaCuentaQueYaLoTeniaNoEntraSinCodigo() throws Exception {
        long id = crear("sup@test.ec", Rol.SUPERVISOR);
        jdbc.update("INSERT INTO segundo_factor (usuario_id, secreto, ultimo_paso) VALUES (?, '\\x00'::bytea, 0)", id);
        var r = login("sup@test.ec", CLAVE);
        assertThat(estado(r)).isEqualTo(503);
        assertThat(cuerpo(r).has("accessToken")).isFalse();
    }
}
