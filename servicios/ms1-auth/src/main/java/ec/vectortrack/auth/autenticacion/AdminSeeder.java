package ec.vectortrack.auth.autenticacion;

import ec.vectortrack.auth.usuario.Rol;
import ec.vectortrack.auth.usuario.UsuarioRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

/** Crea el primer ADMIN desde ADMIN_EMAIL y ADMIN_PASSWORD. */
@Component
public class AdminSeeder implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(AdminSeeder.class);

    private final AuthService auth;
    private final UsuarioRepository usuarios;
    private final String email;
    private final String password;

    public AdminSeeder(AuthService auth, UsuarioRepository usuarios,
            @Value("${app.admin.email}") String email,
            @Value("${app.admin.password}") String password) {
        this.auth = auth;
        this.usuarios = usuarios;
        this.email = email;
        this.password = password;
    }

    @Override
    public void run(ApplicationArguments args) {
        if (email.isBlank() || password.isBlank() || usuarios.existsByEmail(AuthService.normalizar(email))) {
            return;
        }
        if (password.length() < 8) {
            throw new IllegalStateException("ADMIN_PASSWORD debe tener al menos 8 caracteres");
        }
        auth.crear("Administrador", email, password, Rol.ADMIN);
        log.info("Administrador inicial creado");
    }
}
