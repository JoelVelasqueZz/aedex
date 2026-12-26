package ec.vectortrack.auth.segundofactor;

import java.time.Instant;

/** La hora con la que se comprueban los códigos. Aparte para que las pruebas puedan adelantarla. */
@FunctionalInterface
public interface Reloj {
    Instant ahora();
}
