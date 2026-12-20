package ec.vectortrack.epi;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.security.servlet.UserDetailsServiceAutoConfiguration;

/** Indicadores agregados de las ovitrampas por zona y semana epidemiológica. */
@SpringBootApplication(exclude = UserDetailsServiceAutoConfiguration.class)
public class EpiServiceApplication {

    public static void main(String[] args) {
        SpringApplication.run(EpiServiceApplication.class, args);
    }
}
