package ec.vectortrack.auth.autenticacion;

import ec.vectortrack.auth.usuario.Rol;
import ec.vectortrack.auth.usuario.UsuarioRepository;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.web.server.ResponseStatusException;

class AuthServiceTest {

    private final UsuarioRepository usuarios = mock(UsuarioRepository.class);
    private final AuthService auth =
            new AuthService(usuarios, new BCryptPasswordEncoder(4), mock(JwtService.class));

    @Test
    void emailRepetidoDa409() {
        when(usuarios.existsByEmail("ana@test.ec")).thenReturn(true);

        ResponseStatusException e = assertThrows(ResponseStatusException.class,
                () -> auth.crear("Ana", " ANA@test.ec ", "Secreto123", Rol.CIUDADANO));

        assertEquals(HttpStatus.CONFLICT, e.getStatusCode());
        verify(usuarios, never()).saveAndFlush(any());
    }

    @Test
    void emailDesconocidoDa401() {
        when(usuarios.findByEmail("nadie@test.ec")).thenReturn(Optional.empty());

        ResponseStatusException e = assertThrows(ResponseStatusException.class,
                () -> auth.login("nadie@test.ec", "Secreto123"));

        assertEquals(HttpStatus.UNAUTHORIZED, e.getStatusCode());
    }
}
