package ec.vectortrack.auth.autenticacion;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import ec.vectortrack.auth.usuario.UsuarioRepository;
import java.time.Duration;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.web.server.ResponseStatusException;

class GoogleApagadoTest {

    private final StringRedisTemplate redis = mock(StringRedisTemplate.class);

    private GoogleService servicio(String clientId) {
        return new GoogleService(new VerificadorGoogle(clientId, "http://localhost:1/jwks"), new NoncesGoogle(redis),
                mock(UsuarioRepository.class), mock(EmisorTokens.class), mock(AuthService.class));
    }

    @Test
    void sinCredencialesNoOfreceElBotonNiAceptaTokens() {
        assertThat(servicio("  ").inicio()).isEqualTo(new Dtos.InicioGoogle(false, null, null));
        assertThatThrownBy(() -> servicio("").entrar("x.y.z", true, null))
                .isInstanceOfSatisfying(ResponseStatusException.class, e -> assertThat(e.getStatusCode().value()).isEqualTo(503));
        verifyNoInteractions(redis);
    }

    @Test
    @SuppressWarnings("unchecked")
    void sinRedisTampocoOfreceElBoton() {
        ValueOperations<String, String> valores = mock(ValueOperations.class);
        when(redis.opsForValue()).thenReturn(valores);
        org.mockito.Mockito.doThrow(new RedisConnectionFailureException("caído"))
                .when(valores).set(anyString(), anyString(), any(Duration.class));
        assertThat(servicio("cliente").inicio().activo()).isFalse();
    }
}
