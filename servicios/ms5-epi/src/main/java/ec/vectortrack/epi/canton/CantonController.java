package ec.vectortrack.epi.canton;

import ec.vectortrack.epi.semana.SemanaEpi;
import java.text.Normalizer;
import java.time.Instant;
import java.util.Locale;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
public class CantonController {

    private final CantonService servicio;

    public CantonController(CantonService servicio) {
        this.servicio = servicio;
    }

    /** Cualquier rol con sesión. El cantón sale de la lista de los 14 de El Oro. */
    @GetMapping("/api/epi/canton/semana")
    public CantonService.Respuesta semana(@RequestParam String canton) {
        String oficial = CantonService.CANTONES.stream()
                .filter(c -> clave(c).equals(clave(canton)))
                .findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cantón desconocido"));
        return servicio.tendencia(oficial, SemanaEpi.de(Instant.now()).sumar(-1));
    }

    /** «MACHALA», «machala» y «Machala» son el mismo cantón; las tildes tampoco cuentan. */
    static String clave(String texto) {
        return Normalizer.normalize(texto.trim(), Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "")
                .toLowerCase(Locale.ROOT);
    }
}
