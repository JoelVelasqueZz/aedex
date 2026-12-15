package ec.vectortrack.auth.errores;

import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

/** Devuelve ProblemDetail (400, 401, 409...) sin detalles internos. */
@RestControllerAdvice
public class ErroresHandler extends ResponseEntityExceptionHandler {
}
