package ec.vectortrack.epi.indicadores;

import ec.vectortrack.epi.semana.SemanaEpi;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.bson.Document;
import org.springframework.stereotype.Service;

@Service
public class IndicadoresService {

    private final Conteos conteos;
    private final CacheIndicadores cache;

    public IndicadoresService(Conteos conteos, CacheIndicadores cache) {
        this.conteos = conteos;
        this.cache = cache;
    }

    public List<Fila> filas(String zona, SemanaEpi desde, SemanaEpi hasta) {
        Collection<String> zonas = zona == null ? conteos.idsDeZonas().stream().sorted().toList() : List.of(zona);
        List<SemanaEpi> semanas = new ArrayList<>();
        for (SemanaEpi s = desde; s.compareTo(hasta) <= 0; s = s.sumar(1)) {
            semanas.add(s);
        }
        List<String> claves = new ArrayList<>();
        zonas.forEach(z -> semanas.forEach(s -> claves.add(CacheIndicadores.clave(z, s.toString()))));
        if (claves.isEmpty()) {
            return List.of();
        }
        List<Fila> filas = cache.leer(claves);

        Set<String> pendientes = new LinkedHashSet<>();
        int i = 0;
        for (String z : zonas) {
            for (int s = 0; s < semanas.size(); s++) {
                if (filas.get(i++) == null) {
                    pendientes.add(z);
                }
            }
        }
        if (pendientes.isEmpty()) {
            return filas;
        }

        Map<String, Document> grupos = new HashMap<>();
        for (Document d : conteos.agregar(pendientes, desde.desde(), hasta.sumar(1).desde())) {
            Document id = d.get("_id", Document.class);
            grupos.put(CacheIndicadores.clave(id.getString("zona"), id.getString("semana")), d);
        }
        i = 0;
        for (String z : zonas) {
            Document copia = pendientes.contains(z) ? conteos.zona(z) : null;
            for (SemanaEpi s : semanas) {
                if (filas.get(i) == null) {
                    Fila fila = fila(z, copia, s, grupos.get(claves.get(i)));
                    cache.guardar(fila);
                    filas.set(i, fila);
                }
                i++;
            }
        }
        return filas;
    }

    /** Una semana calculada en MongoDB, sin pasar por la caché. */
    public List<Fila> frescas(Collection<String> zonas, SemanaEpi semana) {
        Map<String, Document> grupos = new HashMap<>();
        for (Document d : conteos.agregar(zonas, semana.desde(), semana.sumar(1).desde())) {
            grupos.put(d.get("_id", Document.class).getString("zona"), d);
        }
        return zonas.stream().map(z -> fila(z, conteos.zona(z), semana, grupos.get(z))).toList();
    }

    private static Fila fila(String zona, Document copia, SemanaEpi semana, Document grupo) {
        // El nombre sale del $lookup; en las semanas sin lecturas no hay grupo y se toma de la copia
        String nombre = copia == null ? null : copia.getString("nombre");
        String parroquia = copia == null ? null : copia.getString("parroquia");
        if (grupo == null) {
            return Fila.de(zona, nombre, parroquia, semana.toString(), semana.inicio(), 0, 0, 0, null);
        }
        List<Document> unida = grupo.getList("zona", Document.class);
        if (!unida.isEmpty()) {
            nombre = unida.get(0).getString("nombre");
            parroquia = unida.get(0).getString("parroquia");
        }
        Set<String> origenes = new LinkedHashSet<>();
        for (Object lista : grupo.getList("origenes", Object.class)) {
            ((List<?>) lista).forEach(o -> origenes.add((String) o));
        }
        return Fila.de(zona, nombre, parroquia, semana.toString(), semana.inicio(),
                grupo.get("leidas", Number.class).intValue(),
                grupo.get("positivas", Number.class).intValue(),
                grupo.get("huevos", Number.class).intValue(),
                origenes.size() == 1 ? origenes.iterator().next() : "MIXTO");
    }
}
