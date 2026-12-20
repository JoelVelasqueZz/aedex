package ec.vectortrack.epi.indicadores;

import ec.vectortrack.epi.semana.SemanaEpi;
import java.time.Instant;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
public class IndicadoresController {

    private static final int POR_DEFECTO = 8;
    private static final int MAXIMO = 53;

    public record Respuesta(String desde, String hasta, List<Fila> filas) {}

    private final IndicadoresService servicio;

    public IndicadoresController(IndicadoresService servicio) {
        this.servicio = servicio;
    }

    @GetMapping("/api/epi/indicadores")
    public Respuesta indicadores(
            @RequestParam(required = false) String zona,
            @RequestParam(required = false) String desde,
            @RequestParam(required = false) String hasta) {
        try {
            SemanaEpi fin = hasta == null ? SemanaEpi.de(Instant.now()) : SemanaEpi.leer(hasta);
            SemanaEpi inicio = desde == null ? fin.sumar(1 - POR_DEFECTO) : SemanaEpi.leer(desde);
            if (inicio.compareTo(fin) > 0 || inicio.sumar(MAXIMO - 1).compareTo(fin) < 0) {
                throw new IllegalArgumentException("El rango debe tener entre 1 y " + MAXIMO + " semanas");
            }
            String una = zona == null || zona.isBlank() ? null : zona;
            return new Respuesta(inicio.toString(), fin.toString(), servicio.filas(una, inicio, fin));
        } catch (IllegalArgumentException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, e.getMessage());
        }
    }
}
