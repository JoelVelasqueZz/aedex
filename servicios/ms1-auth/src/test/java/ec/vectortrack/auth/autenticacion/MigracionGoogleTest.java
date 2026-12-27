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

/** V2 y V4 sobre una base que ya tiene cuentas. */
@Testcontainers
class MigracionGoogleTest {

    @Container
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>(
            DockerImageName.parse("postgis/postgis:16-3.4").asCompatibleSubstituteFor("postgres"));

    @Test
    void conservaLasCuentasYSinContrasenaNuncaDejaAdministrar() {
        var base = new DriverManagerDataSource(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword());
        JdbcTemplate jdbc = new JdbcTemplate(base);
        Flyway.configure().dataSource(base).target("1").load().migrate();
        jdbc.update("INSERT INTO usuario (nombre, email, password_hash, rol) VALUES ('Ana', 'ana@test.ec', 'hash-ana', 'ADMIN')");

        Flyway.configure().dataSource(base).target("3").load().migrate();
        jdbc.update("INSERT INTO usuario (nombre, email, google_sub, rol) VALUES ('Eva', 'eva@test.ec', 'sub-eva', 'CIUDADANO')");
        var antes = jdbc.queryForList("SELECT * FROM usuario ORDER BY id");

        Flyway.configure().dataSource(base).load().migrate();

        assertThat(jdbc.queryForList("SELECT * FROM usuario ORDER BY id")).isEqualTo(antes);
        var ana = jdbc.queryForMap("SELECT * FROM usuario WHERE email = 'ana@test.ec'");
        assertThat(ana).containsEntry("password_hash", "hash-ana").containsEntry("rol", "ADMIN")
                .containsEntry("activo", true).containsEntry("google_sub", null);

        String alta = "INSERT INTO usuario (nombre, email, google_sub, rol) VALUES ('X', ?, ?, ?)";
        assertThat(jdbc.update(alta, "c@test.ec", "sub-1", "CIUDADANO")).isEqualTo(1);
        assertThat(jdbc.update(alta, "t@test.ec", "sub-2", "TECNICO")).isEqualTo(1);
        assertThat(jdbc.update(alta, "s@test.ec", "sub-3", "SUPERVISOR")).isEqualTo(1);
        assertThatThrownBy(() -> jdbc.update(alta, "a@test.ec", "sub-4", "ADMIN"))
                .isInstanceOf(DataIntegrityViolationException.class);
        // Sin contraseña ni Google no se puede entrar, sea cual sea el rol
        for (String rol : new String[] {"CIUDADANO", "TECNICO", "SUPERVISOR", "ADMIN"}) {
            assertThatThrownBy(() -> jdbc.update(alta, "nada-" + rol + "@test.ec", null, rol))
                    .isInstanceOf(DataIntegrityViolationException.class);
        }
        assertThatThrownBy(() -> jdbc.update(alta, "otro@test.ec", "sub-1", "CIUDADANO"))
                .isInstanceOf(DataIntegrityViolationException.class);
    }
}
