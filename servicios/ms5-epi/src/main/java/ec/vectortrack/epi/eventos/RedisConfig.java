package ec.vectortrack.epi.eventos;

import io.lettuce.core.ClientOptions;
import org.springframework.boot.autoconfigure.data.redis.LettuceClientConfigurationBuilderCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Sin conexión, los comandos fallan enseguida en lugar de quedar en cola: así las consultas pueden
 * responder desde MongoDB mientras Redis está caído. La reconexión sigue siendo automática.
 */
@Configuration
public class RedisConfig {

    @Bean
    LettuceClientConfigurationBuilderCustomizer rechazarSinConexion() {
        return b -> b.clientOptions(ClientOptions.builder()
                .disconnectedBehavior(ClientOptions.DisconnectedBehavior.REJECT_COMMANDS)
                .build());
    }
}
