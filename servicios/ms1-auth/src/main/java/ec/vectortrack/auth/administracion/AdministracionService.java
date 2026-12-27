package ec.vectortrack.auth.administracion;

import ec.vectortrack.auth.usuario.Rol;
import ec.vectortrack.auth.usuario.Usuario;
import ec.vectortrack.auth.usuario.UsuarioRepository;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.locks.LockSupport;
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

    /** `corteMs`: hasta cuándo dejan de valer sus tokens; `null` si no hay que cortar. */
    public record Resultado(UsuariosDtos.UsuarioAdmin usuario, Long corteMs) {
    }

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
    public Resultado cambiar(long quien, long id, UsuariosDtos.Cambio cambio) {
        if (cambio.activo() == null && cambio.rol() == null) {
            throw error(HttpStatus.BAD_REQUEST, "Indica el estado o el rol");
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
        if (cambio.rol() != null && cambio.rol() != u.getRol()) {
            exigirRolPosible(u, cambio.rol());
            log.info("usuario {} pasa de {} a {} por {}", id, u.getRol(), cambio.rol(), quien);
            u.cambiarRol(cambio.rol());
        }
        if (cambio.activo() != null && cambio.activo() != u.isActivo()) {
            log.info("usuario {} {} por {}", id, cambio.activo() ? "reactivado" : "desactivado", quien);
            u.cambiarActivo(cambio.activo());
        }
        boolean corta = id != quien && (cambio.rol() != null || Boolean.FALSE.equals(cambio.activo()));
        return new Resultado(UsuariosDtos.UsuarioAdmin.de(u), corta ? momentoDeCorte() : null);
    }

    private static void exigirRolPosible(Usuario u, Rol nuevo) {
        if (nuevo == Rol.CIUDADANO && !u.soloGoogle()) {
            throw error(HttpStatus.BAD_REQUEST, "Solo vuelve a ciudadanía quien entra únicamente con Google");
        }
        if (nuevo == Rol.ADMIN && u.soloGoogle()) {
            throw error(HttpStatus.CONFLICT, "Para administrar hace falta una cuenta con contraseña");
        }
        if (nuevo == Rol.ADMIN && u.getRol() == Rol.CIUDADANO) {
            throw error(HttpStatus.CONFLICT, "Una cuenta de ciudadanía no pasa directo a administración");
        }
    }

    /**
     * La hora de ahora, con la fila bloqueada, y espera a que pase ese milisegundo: quien estaba entrando ya
     * tiene su token (hora menor o igual) y quien espera la fila lo recibirá con una hora mayor.
     */
    public static long momentoDeCorte() {
        long corte = System.currentTimeMillis();
        while (System.currentTimeMillis() <= corte) {
            LockSupport.parkNanos(200_000);
        }
        return corte;
    }

    /** Nombres del personal, también desactivado: el historial lo necesita. La ciudadanía no aparece. */
    public List<UsuariosDtos.Nombre> nombres(List<Long> ids) {
        return usuarios.findByIdInAndRolInOrderById(ids, PERSONAL).stream()
                .map(u -> new UsuariosDtos.Nombre(u.getId(), u.getNombre()))
                .toList();
    }

    public List<UsuariosDtos.Nombre> tecnicosActivos() {
        return usuarios.activosConRol(Rol.TECNICO).stream()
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
