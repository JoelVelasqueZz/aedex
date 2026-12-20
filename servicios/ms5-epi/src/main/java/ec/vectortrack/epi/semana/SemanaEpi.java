package ec.vectortrack.epi.semana;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.TemporalAdjusters;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Semana epidemiológica (domingo a sábado; la 1 es la que contiene el 4 de enero), en hora de
 * Ecuador. Es la misma regla de datos-service y del panel.
 */
public record SemanaEpi(int anio, int semana) implements Comparable<SemanaEpi> {

    public static final ZoneId ECUADOR = ZoneId.of("America/Guayaquil");
    private static final Pattern TEXTO = Pattern.compile("(\\d{4})-(\\d{2})");

    private static LocalDate inicioDeAnio(int anio) {
        return LocalDate.of(anio, 1, 4).with(TemporalAdjusters.previousOrSame(DayOfWeek.SUNDAY));
    }

    public static SemanaEpi de(LocalDate fecha) {
        int anio = fecha.getYear() + 1;
        while (fecha.isBefore(inicioDeAnio(anio))) {
            anio--;
        }
        long dias = fecha.toEpochDay() - inicioDeAnio(anio).toEpochDay();
        return new SemanaEpi(anio, (int) (dias / 7) + 1);
    }

    public static SemanaEpi de(Instant momento) {
        return de(LocalDate.ofInstant(momento, ECUADOR));
    }

    /** Lee «2026-45». Lanza IllegalArgumentException si la semana no existe. */
    public static SemanaEpi leer(String texto) {
        Matcher m = TEXTO.matcher(texto);
        if (m.matches()) {
            SemanaEpi s = new SemanaEpi(Integer.parseInt(m.group(1)), Integer.parseInt(m.group(2)));
            if (s.semana >= 1 && de(s.inicio()).equals(s)) {
                return s;
            }
        }
        throw new IllegalArgumentException("Semana inválida (AAAA-SS): " + texto);
    }

    public LocalDate inicio() {
        return inicioDeAnio(anio).plusWeeks(semana - 1L);
    }

    public Instant desde() {
        return inicio().atStartOfDay(ECUADOR).toInstant();
    }

    public SemanaEpi sumar(int semanas) {
        return de(inicio().plusWeeks(semanas));
    }

    @Override
    public int compareTo(SemanaEpi otra) {
        return inicio().compareTo(otra.inicio());
    }

    @Override
    public String toString() {
        return String.format("%04d-%02d", anio, semana);
    }
}
