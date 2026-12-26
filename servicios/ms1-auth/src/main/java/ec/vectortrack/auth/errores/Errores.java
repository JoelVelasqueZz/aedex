package ec.vectortrack.auth.errores;

import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.ErrorResponseException;

public final class Errores {

    private Errores() {
    }

    /** ProblemDetail con `codigo`, para que panel y app distingan casos con el mismo estado. */
    public static ErrorResponseException con(HttpStatus estado, String codigo, String detalle) {
        ProblemDetail p = ProblemDetail.forStatusAndDetail(estado, detalle);
        p.setProperty("codigo", codigo);
        return new ErrorResponseException(estado, p, null);
    }
}
