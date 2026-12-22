package ec.vectortrack.auth.autenticacion;

import ec.vectortrack.auth.usuario.Usuario;
import java.time.Duration;
import java.time.Instant;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.stereotype.Service;

@Service
public class JwtService {

    private final JwtEncoder encoder;
    private final Duration vigencia;

    public JwtService(JwtEncoder encoder, @Value("${app.jwt.expiration-minutes}") long minutos) {
        this.encoder = encoder;
        this.vigencia = Duration.ofMinutes(minutos);
    }

    public String emitir(Usuario usuario) {
        Instant ahora = Instant.now();
        JwtClaimsSet claims = JwtClaimsSet.builder()
                .subject(String.valueOf(usuario.getId()))
                .claim("email", usuario.getEmail())
                .claim("rol", usuario.getRol().name())
                .issuedAt(ahora)
                // `iat` solo tiene segundos: el corte de sesiones necesita más precisión
                .claim("emitido_ms", ahora.toEpochMilli())
                .expiresAt(ahora.plus(vigencia))
                .build();
        JwsHeader header = JwsHeader.with(MacAlgorithm.HS256).build();
        return encoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
    }

    public long expiraEnSegundos() {
        return vigencia.toSeconds();
    }
}
