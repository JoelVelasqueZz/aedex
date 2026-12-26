package ec.vectortrack.auth.segundofactor;

import ec.vectortrack.auth.usuario.Rol;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.EnumSet;
import java.util.Locale;
import java.util.Set;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/**
 * `SEGUNDO_FACTOR_CLAVE` (vacía: no se puede activar) y `SEGUNDO_FACTOR_OBLIGATORIO` (roles que no entran
 * sin él). Un valor mal puesto no deja arrancar: es preferible a creer que se exige y no exigirlo.
 */
@Component
class AjustesSegundoFactor {

    private static final Set<Rol> PERMITIDOS = EnumSet.of(Rol.SUPERVISOR, Rol.ADMIN);

    private final byte[] clave;
    private final Set<Rol> obligados = EnumSet.noneOf(Rol.class);

    AjustesSegundoFactor(@Value("${app.segundo-factor.clave:}") String clave,
            @Value("${app.segundo-factor.obligatorio:}") String obligatorio) {
        this.clave = clave.trim().getBytes(StandardCharsets.UTF_8);
        if (this.clave.length > 0 && this.clave.length < 32) {
            throw new IllegalStateException("SEGUNDO_FACTOR_CLAVE debe tener al menos 32 bytes");
        }
        for (String nombre : obligatorio.split(",")) {
            if (nombre.isBlank()) {
                continue;
            }
            Rol rol = PERMITIDOS.stream().filter(r -> r.name().equals(nombre.trim().toUpperCase(Locale.ROOT))).findFirst()
                    .orElseThrow(() -> new IllegalStateException("SEGUNDO_FACTOR_OBLIGATORIO solo admite SUPERVISOR y ADMIN"));
            obligados.add(rol);
        }
        if (!obligados.isEmpty() && this.clave.length == 0) {
            throw new IllegalStateException("SEGUNDO_FACTOR_OBLIGATORIO necesita SEGUNDO_FACTOR_CLAVE");
        }
    }

    /** Los únicos roles que pueden tener segundo factor. */
    static boolean admite(Rol rol) {
        return PERMITIDOS.contains(rol);
    }

    boolean disponible() {
        return clave.length > 0;
    }

    boolean obligatorio(Rol rol) {
        return obligados.contains(rol);
    }

    /** Una clave distinta para cada uso, derivada de la única que se configura. */
    byte[] subclave(String uso) {
        if (!disponible()) {
            throw noDisponible();
        }
        return hmac(clave, uso.getBytes(StandardCharsets.UTF_8));
    }

    static byte[] hmac(byte[] clave, byte[] datos) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(clave, "HmacSHA256"));
            return mac.doFinal(datos);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    static ResponseStatusException noDisponible() {
        return new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                "La verificación en dos pasos no está disponible ahora");
    }
}
