package ec.vectortrack.auth.autenticacion;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

class LimitadorIntentosTest {

    /** Reloj que se mueve a mano. */
    static class RelojManual extends Clock {
        Instant ahora = Instant.parse("2026-12-21T10:00:00Z");

        @Override
        public java.time.ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(java.time.ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return ahora;
        }
    }

    @Test
    void bloqueaAlLlegarAlMaximoDeFallos() {
        LimitadorIntentos l = new LimitadorIntentos(new RelojManual());
        for (int i = 0; i < LimitadorIntentos.MAX_FALLOS - 1; i++) {
            l.fallo(1L);
        }
        assertFalse(l.bloqueado(1L));
        l.fallo(1L);
        assertTrue(l.bloqueado(1L));
        assertFalse(l.bloqueado(2L), "el límite es por usuario");
    }

    @Test
    void unAciertoLoReinicia() {
        LimitadorIntentos l = new LimitadorIntentos(new RelojManual());
        for (int i = 0; i < 4; i++) {
            l.fallo(1L);
        }
        l.acierto(1L);
        l.fallo(1L);
        assertFalse(l.bloqueado(1L));
    }

    @Test
    void elBloqueoTerminaCuandoPasaLaVentana() {
        RelojManual reloj = new RelojManual();
        LimitadorIntentos l = new LimitadorIntentos(reloj);
        for (int i = 0; i < LimitadorIntentos.MAX_FALLOS; i++) {
            l.fallo(1L);
        }
        assertTrue(l.bloqueado(1L));
        reloj.ahora = reloj.ahora.plus(LimitadorIntentos.VENTANA).plus(Duration.ofSeconds(1));
        assertFalse(l.bloqueado(1L));
        // y empieza de cero: un fallo nuevo no hereda los anteriores
        l.fallo(1L);
        assertFalse(l.bloqueado(1L));
    }
}
