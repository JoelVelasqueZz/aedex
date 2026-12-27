package ec.vectortrack.auth.usuario;

import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.transaction.annotation.Transactional;

public interface UsuarioRepository extends JpaRepository<Usuario, Long> {
    Optional<Usuario> findByEmail(String email);

    boolean existsByEmail(String email);

    Optional<Usuario> findByGoogleSub(String googleSub);

    /** Solo escribe `google_sub`, y solo si la cuenta aún no tenía uno. Devuelve 0 si ya lo tenía. */
    @Transactional
    @Modifying(clearAutomatically = true)
    @Query("update Usuario u set u.googleSub = :sub where u.id = :id and u.googleSub is null")
    int unirGoogle(Long id, String sub);

    boolean existsByIdAndRolAndActivoTrue(Long id, Rol rol);

    List<Usuario> findByIdInAndRolInOrderById(Collection<Long> ids, Collection<Rol> roles);

    @Query("select u from Usuario u where u.rol = :rol and u.activo order by lower(u.nombre), u.id")
    List<Usuario> activosConRol(Rol rol);

    /** `q` llega con `%`, `_` y `!` ya escapados con `!`. */
    @Query("""
            select u from Usuario u
            where (lower(u.nombre) like lower(concat('%', :q, '%')) escape '!'
                or lower(u.email) like lower(concat('%', :q, '%')) escape '!')
              and u.rol in :roles and u.activo in :estados
            order by lower(u.nombre), u.id""")
    Page<Usuario> buscar(String q, Collection<Rol> roles, Collection<Boolean> estados, Pageable pagina);

    /** Siempre en el mismo orden, para que dos cambios a la vez esperen en vez de bloquearse entre sí. */
    @Query(value = "SELECT id FROM usuario WHERE rol = 'ADMIN' AND activo ORDER BY id FOR UPDATE", nativeQuery = true)
    List<Long> bloquearAdminActivos();

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from Usuario u where u.id = :id")
    Optional<Usuario> bloquear(Long id);

    /** `FOR SHARE`: espera a quien esté cambiando la fila, pero varias entradas no se estorban. */
    @Lock(LockModeType.PESSIMISTIC_READ)
    @Query("select u from Usuario u where u.id = :id")
    Optional<Usuario> leerSinCambios(Long id);
}
