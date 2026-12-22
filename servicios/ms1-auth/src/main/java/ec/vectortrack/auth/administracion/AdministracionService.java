package ec.vectortrack.auth.administracion;

import ec.vectortrack.auth.usuario.Rol;
import ec.vectortrack.auth.usuario.Usuario;
import ec.vectortrack.auth.usuario.UsuarioRepository;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class AdministracionService {

    private static final Logger log = LoggerFactory.getLogger(AdministracionService.class);
    private static final Set<Rol> PERSONAL = EnumSet.complementOf(EnumSet.of(Rol.CIUDADANO));

    private final UsuarioRepository usuarios;

    public AdministracionService(UsuarioRepository usuarios) {
        this.usuarios = usuarios;
    }

    /** El token puede ser anterior a una desactivación o a un cambio de rol: manda la base. */
    public void exigirAdmin(long quien) {
        if (!usuarios.existsByIdAndRolAndActivoTrue(quien, Rol.ADMIN)) {
            throw noAdministra();
        }
    }

    public UsuariosDtos.Pagina listar(long quien, String q, Rol rol, Boolean activo, int pagina, int tamano) {
        exigirAdmin(quien);
        Page<Usuario> p = usuarios.buscar(escapar(q.trim()),
                rol == null ? PERSONAL : Set.of(rol),
                activo == null ? Set.of(true, false) : Set.of(activo),
                PageRequest.of(pagina - 1, tamano));
        return new UsuariosDtos.Pagina(p.map(UsuariosDtos.UsuarioAdmin::de).getContent(), pagina, tamano, p.getTotalElements());
    }

    /**
     * Bloquea las filas de los ADMIN activos y exige que quien llama esté entre ellas. Los cambios van así
     * de uno en uno y, como nadie se quita el rol ni se desactiva a sí mismo, siempre queda un ADMIN activo.
     */
    @Transactional
    public UsuariosDtos.UsuarioAdmin cambiar(long quien, long id, UsuariosDtos.Cambio cambio) {
        if (cambio.activo() == null && cambio.rol() == null) {
            throw error(HttpStatus.BAD_REQUEST, "Indica el estado o el rol");
        }
        if (cambio.rol() == Rol.CIUDADANO) {
            throw error(HttpStatus.BAD_REQUEST, "El personal no puede pasar a ciudadanía");
        }
        if (!usuarios.bloquearAdminActivos().contains(quien)) {
            throw noAdministra();
        }
        if (id == quien && Boolean.FALSE.equals(cambio.activo())) {
            throw error(HttpStatus.CONFLICT, "No puedes desactivar tu propia cuenta");
        }
        if (id == quien && cambio.rol() != null && cambio.rol() != Rol.ADMIN) {
            throw error(HttpStatus.CONFLICT, "No puedes quitarte el rol de administración");
        }
        Usuario u = usuarios.bloquear(id).orElseThrow(() -> error(HttpStatus.NOT_FOUND, "El usuario no existe"));
        if (cambio.rol() != null && u.getRol() == Rol.CIUDADANO) {
            throw error(HttpStatus.CONFLICT, "Una cuenta de ciudadanía no cambia de rol");
        }
        if (cambio.rol() != null && cambio.rol() != u.getRol()) {
            log.info("usuario {} pasa de {} a {} por {}", id, u.getRol(), cambio.rol(), quien);
            u.cambiarRol(cambio.rol());
        }
        if (cambio.activo() != null && cambio.activo() != u.isActivo()) {
            log.info("usuario {} {} por {}", id, cambio.activo() ? "reactivado" : "desactivado", quien);
            u.cambiarActivo(cambio.activo());
        }
        return UsuariosDtos.UsuarioAdmin.de(u);
    }

    /** Nombres del personal, también desactivado: el historial lo necesita. La ciudadanía no aparece. */
    public List<UsuariosDtos.Nombre> nombres(List<Long> ids) {
        return usuarios.findByIdInAndRolInOrderById(ids, PERSONAL).stream()
                .map(u -> new UsuariosDtos.Nombre(u.getId(), u.getNombre()))
                .toList();
    }

    /** `%` y `_` se buscan como texto; el carácter de escape es `!` (ver UsuarioRepository). */
    private static String escapar(String q) {
        return q.replace("!", "!!").replace("%", "!%").replace("_", "!_");
    }

    private static ResponseStatusException noAdministra() {
        return error(HttpStatus.FORBIDDEN, "Tu cuenta ya no puede administrar usuarios");
    }

    private static ResponseStatusException error(HttpStatus estado, String detalle) {
        return new ResponseStatusException(estado, detalle);
    }
}
