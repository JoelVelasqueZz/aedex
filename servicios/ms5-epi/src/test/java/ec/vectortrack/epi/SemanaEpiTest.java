package ec.vectortrack.epi;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import ec.vectortrack.epi.semana.SemanaEpi;
import java.time.Instant;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;

class SemanaEpiTest {

    @Test
    void empiezaEnDomingoYLaUnoContieneElCuatroDeEnero() {
        assertThat(SemanaEpi.de(LocalDate.of(2026, 1, 3))).isEqualTo(new SemanaEpi(2025, 53));
        assertThat(SemanaEpi.de(LocalDate.of(2026, 1, 4))).isEqualTo(new SemanaEpi(2026, 1));
        assertThat(SemanaEpi.de(LocalDate.of(2026, 12, 19))).isEqualTo(new SemanaEpi(2026, 50));
        assertThat(new SemanaEpi(2026, 50).inicio()).isEqualTo(LocalDate.of(2026, 12, 13));
    }

    @Test
    void usaLaHoraDeEcuador() {
        // Domingo 04:00 UTC todavía es sábado en Ecuador
        assertThat(SemanaEpi.de(Instant.parse("2026-12-13T04:00:00Z"))).hasToString("2026-49");
        assertThat(SemanaEpi.de(Instant.parse("2026-12-13T05:00:00Z"))).hasToString("2026-50");
    }

    @Test
    void rechazaSemanasQueNoExisten() {
        assertThat(SemanaEpi.leer("2025-53")).isEqualTo(new SemanaEpi(2025, 53));
        for (String mala : new String[] {"2026-00", "2026-53", "2026-1", "hoy"}) {
            assertThatThrownBy(() -> SemanaEpi.leer(mala)).isInstanceOf(IllegalArgumentException.class);
        }
    }
}
