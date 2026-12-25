package ec.vectortrack.auth.autenticacion;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

/** V2 sobre una base que ya tiene cuentas. */
@Testcontainers
class MigracionGoogleTest {

    @Container
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>(
            DockerImageName.parse("postgis/postgis:16-3.4").asCompatibleSubstituteFor("postgres"));

    @Test
    void conservaLasCuentasYSoloDejaSinContrasenaALaCiudadaniaDeGoogle() {
        var base = new DriverManagerDataSource(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword());
        JdbcTemplate jdbc = new JdbcTemplate(base);
        Flyway.configure().dataSource(base).target("1").load().migrate();
        jdbc.update("INSERT INTO usuario (nombre, email, password_hash, rol) VALUES ('Ana', 'ana@test.ec', 'hash-ana', 'ADMIN')");

        Flyway.configure().dataSource(base).load().migrate();

        var ana = jdbc.queryForMap("SELECT * FROM usuario WHERE email = 'ana@test.ec'");
        assertThat(ana).containsEntry("password_hash", "hash-ana").containsEntry("rol", "ADMIN")
                .containsEntry("activo", true).containsEntry("google_sub", null);

        String alta = "INSERT INTO usuario (nombre, email, google_sub, rol) VALUES ('X', ?, ?, ?)";
        assertThat(jdbc.update(alta, "c@test.ec", "sub-1", "CIUDADANO")).isEqualTo(1);
        for (String rol : new String[] {"TECNICO", "SUPERVISOR", "ADMIN"}) {
            assertThatThrownBy(() -> jdbc.update(alta, rol + "@test.ec", "sub-" + rol, rol))
                    .isInstanceOf(DataIntegrityViolationException.class);
        }
        assertThatThrownBy(() -> jdbc.update(alta, "nada@test.ec", null, "CIUDADANO"))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update(alta, "otro@test.ec", "sub-1", "CIUDADANO"))
                .isInstanceOf(DataIntegrityViolationException.class);
    }
}
