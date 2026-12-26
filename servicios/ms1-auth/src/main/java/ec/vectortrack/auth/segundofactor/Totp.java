package ec.vectortrack.auth.segundofactor;

import com.eatthepath.otp.TimeBasedOneTimePasswordGenerator;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.InvalidKeyException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.OptionalLong;
import javax.crypto.spec.SecretKeySpec;
import org.apache.commons.codec.binary.Base32;
import org.springframework.stereotype.Component;

/** TOTP del RFC 6238 como lo esperan Google y Microsoft Authenticator: SHA1, 6 dígitos, 30 segundos. */
@Component
class Totp {

    static final int PERIODO = 30;

    private final TimeBasedOneTimePasswordGenerator generador = new TimeBasedOneTimePasswordGenerator();
    private final SecureRandom azar = new SecureRandom();

    byte[] nuevoSecreto() {
        byte[] secreto = new byte[20];
        azar.nextBytes(secreto);
        return secreto;
    }

    static String enBase32(byte[] secreto) {
        return new Base32().encodeToString(secreto).replace("=", "");
    }

    static String uri(String cuenta, String secretoBase32) {
        return "otpauth://totp/AEDEX:" + URLEncoder.encode(cuenta, StandardCharsets.UTF_8).replace("+", "%20")
                + "?secret=" + secretoBase32 + "&issuer=AEDEX&algorithm=SHA1&digits=6&period=" + PERIODO;
    }

    /** El intervalo al que corresponde el código, mirando el actual, el anterior y el siguiente. */
    OptionalLong paso(byte[] secreto, String codigo, Instant ahora) {
        SecretKeySpec clave = new SecretKeySpec(secreto, "HmacSHA1");
        byte[] dado = codigo.getBytes(StandardCharsets.US_ASCII);
        OptionalLong hallado = OptionalLong.empty();
        try {
            for (int desfase : new int[] {0, -1, 1}) {
                Instant momento = ahora.plusSeconds((long) desfase * PERIODO);
                byte[] bueno = generador.generateOneTimePasswordString(clave, momento).getBytes(StandardCharsets.US_ASCII);
                if (MessageDigest.isEqual(bueno, dado) && hallado.isEmpty()) {
                    hallado = OptionalLong.of(momento.getEpochSecond() / PERIODO);
                }
            }
        } catch (InvalidKeyException e) {
            throw new IllegalStateException(e);
        }
        return hallado;
    }
}
