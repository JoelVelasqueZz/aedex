package ec.vectortrack.auth.autenticacion;

import ec.vectortrack.auth.administracion.AdministracionService;
import ec.vectortrack.auth.seguridad.SecurityConfig;
import ec.vectortrack.auth.usuario.Rol;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService auth;
    private final AdministracionService administracion;

    public AuthController(AuthService auth, AdministracionService administracion) {
        this.auth = auth;
        this.administracion = administracion;
    }

    /** Registro público: siempre CIUDADANO, el rol no se puede elegir. */
    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public Dtos.Perfil register(@Valid @RequestBody Dtos.Registro r) {
        return auth.crear(r.nombre(), r.email(), r.password(), Rol.CIUDADANO);
    }

    @PostMapping("/login")
    public Dtos.Token login(@Valid @RequestBody Dtos.Login l) {
        return auth.login(l.email(), l.password());
    }

    @GetMapping("/me")
    public Dtos.Perfil me(@AuthenticationPrincipal Jwt jwt) {
        return auth.perfil(Long.valueOf(jwt.getSubject()));
    }

    @PutMapping("/me")
    public Dtos.Perfil renombrar(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody Dtos.CambioNombre c) {
        return auth.renombrar(Long.valueOf(jwt.getSubject()), c.nombre());
    }

    @PutMapping("/me/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void cambiarPassword(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody Dtos.CambioPassword c) {
        auth.cambiarPassword(Long.valueOf(jwt.getSubject()), c.passwordActual(), c.passwordNueva());
    }

    @PostMapping("/me/verificar")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void verificar(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody Dtos.Confirmacion c) {
        auth.verificar(Long.valueOf(jwt.getSubject()), c.password());
    }

    /** Solo CIUDADANO, con su contraseña. Repetirlo tras un fallo a medias responde 204. */
    @DeleteMapping("/me")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void borrarCuenta(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody Dtos.Confirmacion c) {
        auth.borrarCuenta(Long.valueOf(jwt.getSubject()), jwt.getClaimAsString("rol"), c.password());
    }

    /** Solo ADMIN (ver SecurityConfig), y que lo siga siendo en la base. */
    @PostMapping("/users")
    @ResponseStatus(HttpStatus.CREATED)
    public Dtos.Perfil crearUsuario(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody Dtos.NuevoUsuario n) {
        administracion.exigirAdmin(Long.parseLong(jwt.getSubject()));
        return auth.crear(n.nombre(), n.email(), n.password(), n.rol());
    }
}
