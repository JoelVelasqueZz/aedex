package ec.vectortrack.auth.segundofactor;

import ec.vectortrack.auth.autenticacion.Dtos;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Las tres rutas de `/segundo-factor` son públicas y solo aceptan el ticket del ingreso (ver SecurityConfig). */
@RestController
@RequestMapping("/api/auth")
class SegundoFactorController {

    private final SegundoFactorService servicio;

    SegundoFactorController(SegundoFactorService servicio) {
        this.servicio = servicio;
    }

    @PostMapping("/segundo-factor")
    Dtos.Token verificar(@Valid @RequestBody SegundoFactorDtos.Verificacion v) {
        return servicio.verificar(v.pendiente(), v.codigo(), v.recuperacion());
    }

    @PostMapping("/segundo-factor/alta")
    SegundoFactorDtos.Alta altaPendiente(@Valid @RequestBody SegundoFactorDtos.Ticket t) {
        return servicio.altaPendiente(t.pendiente());
    }

    @PostMapping("/segundo-factor/alta/confirmar")
    SegundoFactorDtos.SesionNueva confirmarAltaPendiente(@Valid @RequestBody SegundoFactorDtos.ConfirmacionAlta c) {
        return servicio.confirmarAltaPendiente(c.pendiente(), c.codigo());
    }

    @GetMapping("/me/segundo-factor")
    SegundoFactorDtos.Estado estado(@AuthenticationPrincipal Jwt jwt) {
        return servicio.estado(id(jwt));
    }

    @PostMapping("/me/segundo-factor/alta")
    SegundoFactorDtos.Alta alta(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody SegundoFactorDtos.Password p) {
        return servicio.iniciarAlta(id(jwt), p.password());
    }

    @PostMapping("/me/segundo-factor/confirmar")
    SegundoFactorDtos.Codigos confirmar(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody SegundoFactorDtos.Codigo c) {
        return servicio.confirmarAlta(id(jwt), c.codigo());
    }

    @PostMapping("/me/segundo-factor/desactivar")
    SegundoFactorDtos.Desactivado desactivar(@AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody SegundoFactorDtos.Desactivacion d) {
        return servicio.desactivar(id(jwt), d.password(), d.codigo(), d.recuperacion());
    }

    @PostMapping("/me/segundo-factor/codigos")
    SegundoFactorDtos.Codigos regenerar(@AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody SegundoFactorDtos.Regeneracion r) {
        return servicio.regenerar(id(jwt), r.password(), r.codigo());
    }

    @GetMapping("/users/{id}/segundo-factor")
    SegundoFactorDtos.EstadoDeOtro estadoDe(@AuthenticationPrincipal Jwt jwt, @PathVariable long id) {
        return servicio.estadoDe(id(jwt), id);
    }

    @DeleteMapping("/users/{id}/segundo-factor")
    SegundoFactorDtos.Restablecido restablecer(@AuthenticationPrincipal Jwt jwt, @PathVariable long id) {
        return servicio.restablecer(id(jwt), id);
    }

    private static long id(Jwt jwt) {
        return Long.parseLong(jwt.getSubject());
    }
}
