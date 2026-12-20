package ec.vectortrack.epi.indicadores;

import java.time.LocalDate;

/**
 * Indicadores de una zona en una semana. Sin lecturas los índices van en null, nunca en 0 %.
 * {@code origen} dice de dónde salió el dato: SIMULADO, CAMPO, MIXTO o null si no hay lecturas.
 */
public record Fila(
        String zonaId,
        String zonaNombre,
        String parroquia,
        String semana,
        LocalDate inicio,
        int ovitrampasLeidas,
        int ovitrampasPositivas,
        Double indicePositividad,
        int huevos,
        Double promedioHuevos,
        Double densidadHuevos,
        String origen) {

    static Fila de(String zonaId, String nombre, String parroquia, String semana, LocalDate inicio,
            int leidas, int positivas, int huevos, String origen) {
        return new Fila(zonaId, nombre, parroquia, semana, inicio, leidas, positivas,
                razon(100.0 * positivas, leidas), huevos, razon(huevos, leidas), razon(huevos, positivas), origen);
    }

    private static Double razon(double numerador, int denominador) {
        return denominador == 0 ? null : Math.round(numerador / denominador * 100) / 100.0;
    }
}
