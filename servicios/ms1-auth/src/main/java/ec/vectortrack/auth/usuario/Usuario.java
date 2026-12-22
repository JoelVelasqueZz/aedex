package ec.vectortrack.auth.usuario;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import java.time.Instant;
import org.hibernate.annotations.DynamicUpdate;

/** Con DynamicUpdate solo se escribe lo que cambia: renombrarse no pisa una desactivación simultánea. */
@Entity
@DynamicUpdate
public class Usuario {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String nombre;

    private String email;

    @Column(name = "password_hash")
    private String passwordHash;

    @Enumerated(EnumType.STRING)
    private Rol rol;

    @Column(name = "zona_id")
    private String zonaId;

    private boolean activo = true;

    @Column(name = "creado_en", updatable = false)
    private Instant creadoEn = Instant.now();

    protected Usuario() {
    }

    public Usuario(String nombre, String email, String passwordHash, Rol rol) {
        this.nombre = nombre;
        this.email = email;
        this.passwordHash = passwordHash;
        this.rol = rol;
    }

    public void renombrar(String nuevoNombre) { this.nombre = nuevoNombre; }
    public void cambiarPasswordHash(String nuevoHash) { this.passwordHash = nuevoHash; }

    public void cambiarRol(Rol nuevoRol) { this.rol = nuevoRol; }
    public void cambiarActivo(boolean nuevoEstado) { this.activo = nuevoEstado; }

    public Long getId() { return id; }
    public String getNombre() { return nombre; }
    public String getEmail() { return email; }
    public String getPasswordHash() { return passwordHash; }
    public Rol getRol() { return rol; }
    public boolean isActivo() { return activo; }
    public Instant getCreadoEn() { return creadoEn; }
}
