package ec.vectortrack.auth.segundofactor;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import ec.vectortrack.auth.usuario.Rol;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** TOTP contra los vectores del RFC 6238, cifrado y ajustes de arranque. */
class PiezasSegundoFactorTest {

    private static final byte[] RFC = "12345678901234567890".getBytes(StandardCharsets.US_ASCII);
    private static final String CLAVE = "clave-de-prueba-del-segundo-factor-0123456789";

    /** Los 8 dígitos del RFC, recortados a los 6 que usan las apps. */
    @ParameterizedTest
    @CsvSource({"59,287082", "1111111109,081804", "1111111111,050471", "1234567890,005924",
            "2000000000,279037", "20000000000,353130"})
    void calculaLosVectoresDelRfc6238(long segundos, String esperado) {
        Totp totp = new Totp();
        Instant t = Instant.ofEpochSecond(segundos);
        assertThat(totp.paso(RFC, esperado, t)).hasValue(segundos / 30);
        assertThat(totp.paso(RFC, "000000".equals(esperado) ? "111111" : "000000", t)).isEmpty();
    }

    @Test
    void loCifradoSoloSeAbreParaSuUsuario() {
        Cifrado cifrado = new Cifrado(new AjustesSegundoFactor(CLAVE, ""));
        byte[] a = cifrado.cifrar(RFC, 7);
        byte[] b = cifrado.cifrar(RFC, 7);
        assertThat(a).isNotEqualTo(b).hasSize(12 + RFC.length + 16);
        assertThat(cifrado.descifrar(a, 7)).isEqualTo(RFC);
        assertThatThrownBy(() -> cifrado.descifrar(a, 8)).isInstanceOf(IllegalStateException.class);
        Cifrado otra = new Cifrado(new AjustesSegundoFactor(CLAVE + "x", ""));
        assertThatThrownBy(() -> otra.descifrar(a, 7)).isInstanceOf(IllegalStateException.class);
        assertThat(cifrado.huella("ABCDE")).isNotEqualTo(otra.huella("ABCDE")).hasSize(64);
    }

    @Test
    void losAjustesMalPuestosNoDejanArrancar() {
        assertThat(new AjustesSegundoFactor("", "").disponible()).isFalse();
        assertThat(new AjustesSegundoFactor(CLAVE, " supervisor ,ADMIN ").obligatorio(Rol.SUPERVISOR)).isTrue();
        assertThat(new AjustesSegundoFactor(CLAVE, "ADMIN").obligatorio(Rol.SUPERVISOR)).isFalse();
        assertThatThrownBy(() -> new AjustesSegundoFactor(CLAVE, "TECNICO")).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new AjustesSegundoFactor(CLAVE, "ADMIN,JEFE")).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new AjustesSegundoFactor("", "ADMIN")).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new AjustesSegundoFactor("corta", "")).isInstanceOf(IllegalStateException.class);
    }
}
