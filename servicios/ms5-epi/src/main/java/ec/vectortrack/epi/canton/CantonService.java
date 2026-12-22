package ec.vectortrack.epi.canton;

import ec.vectortrack.epi.indicadores.Conteos;
import ec.vectortrack.epi.indicadores.Fila;
import ec.vectortrack.epi.indicadores.IndicadoresService;
import ec.vectortrack.epi.semana.SemanaEpi;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import org.springframework.stereotype.Service;

/**
 * Tendencia de un cantón entre las dos últimas semanas completas, para cualquier persona con sesión.
 * Solo devuelve la tendencia, cuántas lecturas la respaldan y de dónde salen: nunca el índice, la zona
 * ni la ovitrampa. Con pocas lecturas no dice nada, para que dos ovitrampas no parezcan un cantón.
 *
 * <p>El cantón de una zona es su campo {@code parroquia} (así lo siembra el catálogo de demostración).
 */
@Service
public class CantonService {

    public static final List<String> CANTONES = List.of(
            "Arenillas", "Atahualpa", "Balsas", "Chilla", "El Guabo", "Huaquillas", "Las Lajas",
            "Machala", "Marcabelí", "Pasaje", "Piñas", "Portovelo", "Santa Rosa", "Zaruma");
    /** Lecturas mínimas en cada una de las dos semanas. */
    public static final int MINIMO_LECTURAS = 8;
    /** Cambio mínimo del índice, en puntos porcentuales. */
    public static final double MINIMO_PUNTOS = 15.0;
    /** Y al menos esta diferencia de ovitrampas positivas. */
    public static final int MINIMO_OVITRAMPAS = 2;

    public record Lecturas(int anterior, int actual) {}

    public record Respuesta(String canton, String semanaAnterior, String semanaActual, Lecturas lecturas,
            String tendencia, String motivo, String origen) {}

    private final Conteos conteos;
    private final IndicadoresService indicadores;

    public CantonService(Conteos conteos, IndicadoresService indicadores) {
        this.conteos = conteos;
        this.indicadores = indicadores;
    }

    /** {@code ultimaCompleta} es la última semana ya terminada; la anterior es la que le precede. */
    public Respuesta tendencia(String canton, SemanaEpi ultimaCompleta) {
        SemanaEpi anterior = ultimaCompleta.sumar(-1);
        int[] a = new int[2];
        int[] b = new int[2];
        Set<String> origenes = new LinkedHashSet<>();
        for (String zona : conteos.zonasDelCanton(canton)) {
            for (Fila f : indicadores.filas(zona, anterior, ultimaCompleta)) {
                int[] destino = f.semana().equals(anterior.toString()) ? a : b;
                destino[0] += f.ovitrampasLeidas();
                destino[1] += f.ovitrampasPositivas();
                if (f.origen() != null) {
                    origenes.add(f.origen());
                }
            }
        }
        String origen = origenes.isEmpty() ? null : origenes.size() == 1 ? origenes.iterator().next() : "MIXTO";
        var lecturas = new Lecturas(a[0], b[0]);
        if (a[0] < MINIMO_LECTURAS || b[0] < MINIMO_LECTURAS) {
            return new Respuesta(canton, anterior.toString(), ultimaCompleta.toString(), lecturas, null,
                    "POCAS_LECTURAS", origen);
        }
        double cambio = 100.0 * b[1] / b[0] - 100.0 * a[1] / a[0];
        int ovitrampas = b[1] - a[1];
        String tendencia = "ESTABLE";
        if (Math.abs(cambio) >= MINIMO_PUNTOS && Math.abs(ovitrampas) >= MINIMO_OVITRAMPAS) {
            tendencia = cambio > 0 ? "SUBE" : "BAJA";
        }
        return new Respuesta(canton, anterior.toString(), ultimaCompleta.toString(), lecturas, tendencia, null, origen);
    }
}
