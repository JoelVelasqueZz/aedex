package ec.vectortrack.auth.segundofactor;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.HexFormat;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.stereotype.Component;

/**
 * AES-256-GCM para los secretos (IV de 12 bytes delante, etiqueta de 16 detrás) y HMAC-SHA256 para los códigos
 * de recuperación. El id del usuario va como dato asociado: un secreto copiado a otra fila no se abre.
 */
@Component
class Cifrado {

    private static final int IV = 12;

    private final AjustesSegundoFactor ajustes;
    private final SecureRandom azar = new SecureRandom();

    Cifrado(AjustesSegundoFactor ajustes) {
        this.ajustes = ajustes;
    }

    byte[] cifrar(byte[] claro, long usuario) {
        byte[] iv = new byte[IV];
        azar.nextBytes(iv);
        try {
            byte[] cifrado = cifrador(Cipher.ENCRYPT_MODE, iv, usuario).doFinal(claro);
            byte[] todo = Arrays.copyOf(iv, IV + cifrado.length);
            System.arraycopy(cifrado, 0, todo, IV, cifrado.length);
            return todo;
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("No se pudo cifrar el secreto", e);
        }
    }

    byte[] descifrar(byte[] todo, long usuario) {
        if (todo.length <= IV) {
            throw ilegible(null);
        }
        try {
            return cifrador(Cipher.DECRYPT_MODE, Arrays.copyOf(todo, IV), usuario).doFinal(todo, IV, todo.length - IV);
        } catch (GeneralSecurityException e) {
            throw ilegible(e);
        }
    }

    /** Lo único que se guarda de un código de recuperación. */
    String huella(String texto) {
        return HexFormat.of().formatHex(AjustesSegundoFactor.hmac(ajustes.subclave("aedex/2fa/codigos/v1"),
                texto.getBytes(StandardCharsets.UTF_8)));
    }

    private Cipher cifrador(int modo, byte[] iv, long usuario) throws GeneralSecurityException {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(modo, new SecretKeySpec(ajustes.subclave("aedex/2fa/cifrado/v1"), "AES"), new GCMParameterSpec(128, iv));
        c.updateAAD(("segundo-factor:" + usuario).getBytes(StandardCharsets.UTF_8));
        return c;
    }

    private static IllegalStateException ilegible(Exception causa) {
        return new IllegalStateException("No se pudo descifrar el secreto: ¿cambió SEGUNDO_FACTOR_CLAVE?", causa);
    }
}
