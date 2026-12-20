package ec.vectortrack.epi.eventos;

import com.fasterxml.jackson.databind.ObjectMapper;
import ec.vectortrack.epi.indicadores.CacheIndicadores;
import ec.vectortrack.epi.indicadores.Conteos;
import ec.vectortrack.epi.ranking.RankingService;
import ec.vectortrack.epi.semana.SemanaEpi;
import java.io.IOException;
import java.time.Instant;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.bson.Document;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/** Aplica cada evento. Lanza una excepción si es inválido; repetirlo no cambia nada. */
@Component
public class Eventos {

    private static final Logger LOG = LoggerFactory.getLogger(Eventos.class);
    private static final String BORRADO = "demo.borrado";
    private static final Set<String> TIPOS = Set.of("OVITRAMPA", "PUNTO_CRITICO", "VIVIENDA");

    private final Conteos conteos;
    private final CacheIndicadores cache;
    private final ObjectMapper json;
    private final RankingService ranking;
    private final String origen;

    public Eventos(Conteos conteos, CacheIndicadores cache, ObjectMapper json, RankingService ranking,
            @Value("${app.datos-simulados}") boolean simulados) {
        this.conteos = conteos;
        this.cache = cache;
        this.json = json;
        this.ranking = ranking;
        this.origen = simulados ? "SIMULADO" : "CAMPO";
    }

    public void inspeccion(Map<String, String> c) {
        if (BORRADO.equals(c.get("evento"))) {
            conteos.borrarConteos(texto(c, "lote"));
            olvidarDerivados();
            return;
        }
        if (!"inspection.created".equals(c.get("evento"))) {
            return;
        }
        String id = uuid(c, "inspeccion_id");
        String objeto = uuid(c, "objeto_id");
        String zona = texto(c, "zona_id");
        String tipo = texto(c, "tipo");
        int huevos = Integer.parseInt(texto(c, "huevos"));
        Instant momento = Instant.parse(texto(c, "timestamp"));
        if (!TIPOS.contains(tipo) || huevos < 0) {
            throw new IllegalArgumentException("inspection.created con tipo o huevos inválidos");
        }
        if (!tipo.equals("OVITRAMPA")) {
            return;
        }
        String semana = SemanaEpi.de(momento).toString();
        Document previo = conteos.buscar(id);
        if (previo == null) {
            String lote = c.get("lote"); // lo que trae lote es de demostración
            conteos.insertar(id, zona, objeto, huevos, momento, semana, lote == null ? origen : "SIMULADO", lote);
        } else if (previo.getInteger("huevos") != huevos) {
            // ms3 no corrige ni anula inspecciones: se conserva la primera lectura
            LOG.warn("La inspección {} llegó otra vez con otro valor; se conserva el primero", id);
        }
        // También en la reentrega: la primera pudo caerse antes de invalidar o de actualizar el ranking
        cache.borrar(zona, semana);
        ranking.actualizar(zona, SemanaEpi.de(momento));
    }

    public void zona(Map<String, String> c) {
        if (BORRADO.equals(c.get("evento"))) {
            conteos.borrarZonas(texto(c, "lote"));
            olvidarDerivados();
            return;
        }
        if (!"zona.updated".equals(c.get("evento"))) {
            return;
        }
        String id = texto(c, "zona_id");
        Document geom;
        try {
            geom = new Document(json.readValue(texto(c, "geom"), Map.class));
        } catch (IOException e) {
            throw new IllegalArgumentException("zona.updated con geom inválido");
        }
        conteos.guardarZona(id, texto(c, "nombre"), texto(c, "parroquia"), geom,
                Instant.parse(texto(c, "timestamp")), c.get("lote"));
        cache.borrarZona(id);
    }

    /** Caché y ranking son derivados: se rehacen solos desde MongoDB. */
    private void olvidarDerivados() {
        conteos.idsDeZonas().forEach(cache::borrarZona);
        ranking.olvidar();
    }

    private static String texto(Map<String, String> c, String campo) {
        String valor = c.get(campo);
        if (valor == null || valor.isBlank()) {
            throw new IllegalArgumentException("Falta el campo " + campo);
        }
        return valor;
    }

    private static String uuid(Map<String, String> c, String campo) {
        return UUID.fromString(texto(c, campo)).toString();
    }
}
