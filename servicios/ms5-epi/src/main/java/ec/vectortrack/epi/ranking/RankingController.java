package ec.vectortrack.epi.ranking;

import ec.vectortrack.epi.semana.SemanaEpi;
import java.time.Instant;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
public class RankingController {

    private final RankingService ranking;

    public RankingController(RankingService ranking) {
        this.ranking = ranking;
    }

    @GetMapping("/api/epi/ranking")
    public RankingService.Ranking consultar(@RequestParam(required = false) String semana) {
        return ranking.consultar(leer(semana));
    }

    /** Solo ADMIN (ver SecurityConfig). Rehace la clave desde MongoDB. */
    @PostMapping("/api/epi/ranking/reconstruir")
    public RankingService.Ranking reconstruir(@RequestParam(required = false) String semana) {
        try {
            return ranking.reconstruir(leer(semana));
        } catch (DataAccessException e) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Redis no responde; inténtalo más tarde");
        }
    }

    private static SemanaEpi leer(String semana) {
        try {
            return semana == null || semana.isBlank() ? SemanaEpi.de(Instant.now()) : SemanaEpi.leer(semana);
        } catch (IllegalArgumentException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, e.getMessage());
        }
    }
}
