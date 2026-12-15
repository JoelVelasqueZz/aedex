package ec.vectortrack.auth.autenticacion;

import ec.vectortrack.auth.seguridad.SecurityConfig;
import ec.vectortrack.auth.usuario.Rol;
import ec.vectortrack.auth.usuario.Usuario;
import static org.junit.jupiter.api.Assertions.assertEquals;

import javax.crypto.SecretKey;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.test.util.ReflectionTestUtils;

class JwtServiceTest {

    @Test
    void elTokenLlevaIdEmailYRol() {
        SecurityConfig config = new SecurityConfig();
        SecretKey clave = config.jwtKey("clave-de-prueba-de-al-menos-32-bytes");
        JwtService servicio = new JwtService(config.jwtEncoder(clave), 15);
        Usuario usuario = new Usuario("Ana", "ana@test.ec", "hash", Rol.TECNICO);
        ReflectionTestUtils.setField(usuario, "id", 12L);

        Jwt jwt = config.jwtDecoder(clave).decode(servicio.emitir(usuario));

        assertEquals("12", jwt.getSubject());
        assertEquals("ana@test.ec", jwt.getClaimAsString("email"));
        assertEquals("TECNICO", jwt.getClaimAsString("rol"));
        assertEquals(900, servicio.expiraEnSegundos());
    }
}
