package ec.vectortrack.auth.administracion;

import ec.vectortrack.auth.usuario.Rol;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Permisos por rol en SecurityConfig: `/nombres`, SUPERVISOR y ADMIN; el resto, solo ADMIN. */
@RestController
@RequestMapping("/api/auth/users")
public class UsuariosController {

    private final AdministracionService administracion;
    private final CorteSesiones cortes;

    public UsuariosController(AdministracionService administracion, CorteSesiones cortes) {
        this.administracion = administracion;
        this.cortes = cortes;
    }

    /** Sin `rol` devuelve solo personal: la ciudadanía hay que pedirla. */
    @GetMapping
    public UsuariosDtos.Pagina listar(@AuthenticationPrincipal Jwt jwt,
            @RequestParam(defaultValue = "") @Size(max = 160) String q,
            @RequestParam(required = false) Rol rol,
            @RequestParam(required = false) Boolean activo,
            @RequestParam(defaultValue = "1") @Min(1) @Max(1_000_000) int pagina,
            @RequestParam(defaultValue = "25") @Min(1) @Max(100) int tamano) {
        return administracion.listar(id(jwt), q, rol, activo, pagina, tamano);
    }

    /** El corte va después de confirmar en PostgreSQL; repetir la petición lo repite. */
    @PatchMapping("/{id}")
    public UsuariosDtos.UsuarioCambiado cambiar(@AuthenticationPrincipal Jwt jwt, @PathVariable long id,
            @RequestBody UsuariosDtos.Cambio cambio) {
        AdministracionService.Resultado r = administracion.cambiar(id(jwt), id, cambio);
        return new UsuariosDtos.UsuarioCambiado(r.usuario(), r.corteMs() == null ? null : cortes.cortar(id, r.corteMs()));
    }

    @GetMapping("/nombres")
    public List<UsuariosDtos.Nombre> nombres(@RequestParam @Size(max = 100) List<Long> ids) {
        return administracion.nombres(ids);
    }

    private static long id(Jwt jwt) {
        return Long.parseLong(jwt.getSubject());
    }
}
