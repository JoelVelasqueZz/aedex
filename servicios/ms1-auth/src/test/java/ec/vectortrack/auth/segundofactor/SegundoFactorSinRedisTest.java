package ec.vectortrack.auth.segundofactor;

import static org.assertj.core.api.Assertions.assertThat;

import ec.vectortrack.auth.usuario.Rol;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;

/** Con Redis caído, quien tiene segundo factor no entra; el resto sigue como siempre. */
@SpringBootTest(properties = {
        "app.jwt.secret=clave-de-prueba-de-al-menos-32-bytes",
        "app.admin.email=" + ApoyoSegundoFactor.ADMIN,
        "app.admin.password=" + ApoyoSegundoFactor.CLAVE_ADMIN,
        "app.segundo-factor.clave=" + ApoyoSegundoFactor.CLAVE_CIFRADO
})
@Import(ApoyoSegundoFactor.ConReloj.class)
class SegundoFactorSinRedisTest extends ApoyoSegundoFactor {

    @Test
    void soloLasCuentasConSegundoFactorSeQuedanFuera() throws Exception {
        long sup = crear("sup@test.ec", Rol.SUPERVISOR);
        crear("tec@test.ec", Rol.TECNICO);
        crear("otro@test.ec", Rol.SUPERVISOR);
        jdbc.update("INSERT INTO segundo_factor (usuario_id, secreto, ultimo_paso) VALUES (?, '\\x00'::bytea, 0)", sup);
        var docker = redis.getDockerClient();
        docker.pauseContainerCmd(redis.getContainerId()).exec(); // Redis deja de responder
        try {
            var r = login("sup@test.ec", CLAVE);
            assertThat(estado(r)).isEqualTo(503);
            assertThat(cuerpo(r).has("accessToken")).isFalse();
            assertThat(estado(login("tec@test.ec", CLAVE))).isEqualTo(200);
            assertThat(estado(login("otro@test.ec", CLAVE))).isEqualTo(200);
        } finally {
            docker.unpauseContainerCmd(redis.getContainerId()).exec();
        }
    }
}
