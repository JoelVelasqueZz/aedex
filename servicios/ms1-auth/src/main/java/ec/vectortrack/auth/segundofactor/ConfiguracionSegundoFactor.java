package ec.vectortrack.auth.segundofactor;

import java.time.Instant;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
class ConfiguracionSegundoFactor {

    @Bean
    Reloj reloj() {
        return Instant::now;
    }
}
