package ec.vectortrack.auth.segundofactor;

import ec.vectortrack.auth.autenticacion.PasoExtra;
import ec.vectortrack.auth.errores.Errores;
import ec.vectortrack.auth.usuario.Usuario;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.ErrorResponseException;

/**
 * Decide si una cuenta puede recibir ya su sesión. Si no, responde 409 con un ticket. Se usa 409 porque las
 * apps anteriores muestran entonces el texto del servidor; con 401 o 403 dirían otra cosa.
 */
@Component
class PuertaSegundoFactor implements PasoExtra {

    private final AjustesSegundoFactor ajustes;
    private final AlmacenSegundoFactor almacen;
    private final AlmacenTemporal temporal;

    PuertaSegundoFactor(AjustesSegundoFactor ajustes, AlmacenSegundoFactor almacen, AlmacenTemporal temporal) {
        this.ajustes = ajustes;
        this.almacen = almacen;
        this.temporal = temporal;
    }

    @Override
    public void exigir(Usuario u, String googleSubPorUnir) {
        if (!AjustesSegundoFactor.admite(u.getRol())) {
            return;
        }
        boolean activo = almacen.activo(u.getId());
        if (!activo && !ajustes.obligatorio(u.getRol())) {
            return;
        }
        if (!ajustes.disponible()) {
            throw AjustesSegundoFactor.noDisponible();
        }
        String ticket = temporal.crear(u.getId(),
                activo ? AlmacenTemporal.Tipo.VERIFICAR : AlmacenTemporal.Tipo.ALTA, googleSubPorUnir);
        ErrorResponseException falta = activo
                ? Errores.con(HttpStatus.CONFLICT, "SEGUNDO_FACTOR",
                        "Esta cuenta usa verificación en dos pasos. Actualiza la app de AEDEX para entrar")
                : Errores.con(HttpStatus.CONFLICT, "ALTA_SEGUNDO_FACTOR",
                        "Tu rol exige verificación en dos pasos. Actualiza la app de AEDEX para activarla");
        falta.getBody().setProperty("pendiente", ticket);
        falta.getBody().setProperty("venceEnSegundos", AlmacenTemporal.VIGENCIA.toSeconds());
        throw falta;
    }
}
