package ec.vectortrack.auth.segundofactor;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/** Las tres tablas del segundo factor. Cada cambio es una sentencia que no depende de leer antes. */
@Repository
class AlmacenSegundoFactor {

    record Fila(byte[] secreto, long ultimoPaso, Instant activadoEn) {
    }

    enum Evento {
        ACTIVADO, DESACTIVADO, REGENERADO, RESTABLECIDO, FALLO, BLOQUEO, RECUPERACION_USADA
    }

    private final JdbcTemplate jdbc;

    AlmacenSegundoFactor(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    Optional<Fila> leer(long usuario) {
        return jdbc.query("SELECT secreto, ultimo_paso, activado_en FROM segundo_factor WHERE usuario_id = ?",
                (rs, n) -> new Fila(rs.getBytes(1), rs.getLong(2), rs.getObject(3, java.time.OffsetDateTime.class).toInstant()),
                usuario).stream().findFirst();
    }

    boolean activo(long usuario) {
        return Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM segundo_factor WHERE usuario_id = ?)", Boolean.class, usuario));
    }

    /** `false` si ya estaba activo. */
    boolean insertar(long usuario, byte[] secreto, long paso) {
        return jdbc.update("INSERT INTO segundo_factor (usuario_id, secreto, ultimo_paso) VALUES (?, ?, ?) "
                + "ON CONFLICT (usuario_id) DO NOTHING", usuario, secreto, paso) == 1;
    }

    /** Solo una de dos peticiones con el mismo código lo consigue; uno anterior tampoco vuelve a valer. */
    boolean usarPaso(long usuario, long paso) {
        return jdbc.update("UPDATE segundo_factor SET ultimo_paso = ? WHERE usuario_id = ? AND ultimo_paso < ?",
                paso, usuario, paso) == 1;
    }

    void ponerCodigos(long usuario, List<String> huellas) {
        jdbc.update("DELETE FROM segundo_factor_codigo WHERE usuario_id = ?", usuario);
        jdbc.batchUpdate("INSERT INTO segundo_factor_codigo (usuario_id, hash) VALUES (?, ?)",
                huellas.stream().map(h -> new Object[] {usuario, h}).toList());
    }

    boolean usarCodigo(long usuario, String huella) {
        return jdbc.update("UPDATE segundo_factor_codigo SET usado_en = now() "
                + "WHERE usuario_id = ? AND hash = ? AND usado_en IS NULL", usuario, huella) == 1;
    }

    int codigosRestantes(long usuario) {
        return jdbc.queryForObject("SELECT count(*) FROM segundo_factor_codigo WHERE usuario_id = ? AND usado_en IS NULL",
                Integer.class, usuario);
    }

    boolean borrar(long usuario) {
        return jdbc.update("DELETE FROM segundo_factor WHERE usuario_id = ?", usuario) == 1;
    }

    /** Anota y, de paso, tira lo que ya cumplió los 90 días. */
    void anotar(long usuario, long actor, Evento evento) {
        jdbc.update("INSERT INTO segundo_factor_registro (usuario_id, actor_id, evento) VALUES (?, ?, ?)",
                usuario, actor, evento.name());
        jdbc.update("DELETE FROM segundo_factor_registro WHERE en < now() - interval '90 days'");
    }
}
