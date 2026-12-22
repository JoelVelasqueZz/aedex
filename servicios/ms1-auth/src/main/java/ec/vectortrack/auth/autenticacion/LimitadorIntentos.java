package ec.vectortrack.auth.autenticacion;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Component;

/**
 * Límite de contraseñas falladas por usuario en las operaciones de cuenta (cambiar contraseña,
 * borrar cuenta). Vive en memoria de este servicio: no guarda nada en la base y se reinicia al
 * reiniciarlo. Con varias réplicas el límite sería por réplica.
 */
@Component
public class LimitadorIntentos {

    static final int MAX_FALLOS = 5;
    static final Duration VENTANA = Duration.ofMinutes(15);

    private record Estado(int fallos, Instant desde) {
    }

    private final ConcurrentHashMap<Long, Estado> estados = new ConcurrentHashMap<>();
    private final Clock reloj;

    public LimitadorIntentos() {
        this(Clock.systemUTC());
    }

    LimitadorIntentos(Clock reloj) {
        this.reloj = reloj;
    }

    /** ¿Ya agotó los intentos de esta ventana? */
    public boolean bloqueado(Long usuario) {
        Estado e = estados.get(usuario);
        if (e == null) {
            return false;
        }
        if (vencido(e)) {
            estados.remove(usuario, e);
            return false;
        }
        return e.fallos() >= MAX_FALLOS;
    }

    public void fallo(Long usuario) {
        Instant ahora = reloj.instant();
        estados.merge(usuario, new Estado(1, ahora),
                (previo, nuevo) -> vencido(previo) ? nuevo : new Estado(previo.fallos() + 1, previo.desde()));
    }

    public void acierto(Long usuario) {
        estados.remove(usuario);
    }

    private boolean vencido(Estado e) {
        return e.desde().plus(VENTANA).isBefore(reloj.instant());
    }
}
