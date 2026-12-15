package ec.vectortrack.auth.autenticacion;

import ec.vectortrack.auth.usuario.Rol;
import ec.vectortrack.auth.usuario.Usuario;
import ec.vectortrack.auth.usuario.UsuarioRepository;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class AuthService {

    /** BCrypt solo usa los primeros 72 bytes. */
    private static final int MAX_BYTES_PASSWORD = 72;

    private final UsuarioRepository usuarios;
    private final PasswordEncoder encoder;
    private final JwtService jwt;
    private final String hashSenuelo;

    public AuthService(UsuarioRepository usuarios, PasswordEncoder encoder, JwtService jwt) {
        this.usuarios = usuarios;
        this.encoder = encoder;
        this.jwt = jwt;
        this.hashSenuelo = encoder.encode("sin-usuario");
    }

    public Dtos.Perfil crear(String nombre, String email, String password, Rol rol) {
        if (excedeLimite(password)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "La contraseña es demasiado larga");
        }
        String correo = normalizar(email);
        if (usuarios.existsByEmail(correo)) {
            throw emailRepetido();
        }
        try {
            Usuario nuevo = new Usuario(nombre.trim(), correo, encoder.encode(password), rol);
            return Dtos.Perfil.de(usuarios.saveAndFlush(nuevo));
        } catch (DataIntegrityViolationException e) {
            // Dos registros simultáneos con el mismo email
            throw emailRepetido();
        }
    }

    public Dtos.Token login(String email, String password) {
        Usuario usuario = usuarios.findByEmail(normalizar(email)).orElse(null);
        // Se compara siempre, para no delatar por tiempo si el email existe
        String hash = usuario == null ? hashSenuelo : usuario.getPasswordHash();
        boolean coincide = !excedeLimite(password) && encoder.matches(password, hash);
        if (usuario == null || !usuario.isActivo() || !coincide) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Credenciales inválidas");
        }
        return new Dtos.Token(jwt.emitir(usuario), "Bearer", jwt.expiraEnSegundos());
    }

    public Dtos.Perfil perfil(Long id) {
        return usuarios.findById(id)
                .filter(Usuario::isActivo)
                .map(Dtos.Perfil::de)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Usuario no disponible"));
    }

    public static String normalizar(String email) {
        return email.trim().toLowerCase(Locale.ROOT);
    }

    private static boolean excedeLimite(String password) {
        return password.getBytes(StandardCharsets.UTF_8).length > MAX_BYTES_PASSWORD;
    }

    private static ResponseStatusException emailRepetido() {
        return new ResponseStatusException(HttpStatus.CONFLICT, "El email ya está registrado");
    }
}
