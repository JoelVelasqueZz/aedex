package ec.vectortrack.epi.indicadores;

import com.mongodb.MongoWriteException;
import com.mongodb.client.AggregateIterable;
import com.mongodb.client.MongoCollection;
import com.mongodb.client.model.CreateCollectionOptions;
import com.mongodb.client.model.Filters;
import com.mongodb.client.model.IndexOptions;
import com.mongodb.client.model.Indexes;
import com.mongodb.client.model.TimeSeriesGranularity;
import com.mongodb.client.model.TimeSeriesOptions;
import com.mongodb.client.model.UpdateOptions;
import com.mongodb.client.model.Updates;
import jakarta.annotation.PostConstruct;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Date;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import org.bson.Document;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.stereotype.Repository;

/** Base propia: {@code conteos_huevos} (time-series) y la copia de {@code zonas}. */
@Repository
public class Conteos {

    public static final String COLECCION = "conteos_huevos";
    public static final String INDICE_ZONA = "zona_fecha";

    private final MongoTemplate mongo;

    public Conteos(MongoTemplate mongo) {
        this.mongo = mongo;
    }

    @PostConstruct
    void preparar() {
        var db = mongo.getDb();
        if (!db.listCollectionNames().into(new ArrayList<>()).contains(COLECCION)) {
            db.createCollection(COLECCION, new CreateCollectionOptions().timeSeriesOptions(
                    new TimeSeriesOptions("timestamp").metaField("meta").granularity(TimeSeriesGranularity.HOURS)));
        }
        conteos().createIndex(Indexes.ascending("meta.zona_id", "timestamp"), new IndexOptions().name(INDICE_ZONA));
        conteos().createIndex(Indexes.ascending("inspeccion_id"), new IndexOptions().name("inspeccion"));
    }

    private MongoCollection<Document> conteos() {
        return mongo.getDb().getCollection(COLECCION);
    }

    private MongoCollection<Document> zonas() {
        return mongo.getDb().getCollection("zonas");
    }

    public Document buscar(String inspeccionId) {
        return conteos().find(Filters.eq("inspeccion_id", inspeccionId)).first();
    }

    /** La time-series no admite índice único: quien llama comprueba antes con {@link #buscar}. */
    public void insertar(String inspeccionId, String zonaId, String objetoId, int huevos, Instant momento,
            String semana, String origen) {
        insertar(inspeccionId, zonaId, objetoId, huevos, momento, semana, origen, null);
    }

    /** {@code lote}: solo en los datos de demostración. */
    public void insertar(String inspeccionId, String zonaId, String objetoId, int huevos, Instant momento,
            String semana, String origen, String lote) {
        Document punto = new Document("timestamp", Date.from(momento))
                .append("meta", new Document("zona_id", zonaId).append("objeto_id", objetoId))
                .append("inspeccion_id", inspeccionId)
                .append("huevos", huevos)
                .append("semana", semana)
                .append("origen", origen);
        if (lote != null) {
            punto.append("lote", lote);
        }
        conteos().insertOne(punto);
    }

    public void borrarConteos(String lote) {
        conteos().deleteMany(Filters.eq("lote", lote));
    }

    public void borrarZonas(String lote) {
        zonas().deleteMany(Filters.eq("lote", lote));
    }

    /** Un evento que no sea más nuevo que lo guardado no pisa la zona. */
    public void guardarZona(String id, String nombre, String parroquia, Document geom, Instant momento, String lote) {
        var cambios = new ArrayList<>(List.of(Updates.set("nombre", nombre), Updates.set("parroquia", parroquia),
                Updates.set("geom", geom), Updates.set("actualizado_en", Date.from(momento))));
        if (lote != null) {
            cambios.add(Updates.set("lote", lote));
        }
        try {
            zonas().updateOne(
                    Filters.and(Filters.eq("_id", id), Filters.lt("actualizado_en", Date.from(momento))),
                    Updates.combine(cambios),
                    new UpdateOptions().upsert(true));
        } catch (MongoWriteException e) {
            if (e.getError().getCode() != 11000) { // ya existe una versión igual o más nueva
                throw e;
            }
        }
    }

    public Document zona(String id) {
        return zonas().find(Filters.eq("_id", id)).first();
    }

    /** Las zonas de un cantón: su campo {@code parroquia} lleva el nombre del cantón. */
    public List<String> zonasDelCanton(String canton) {
        List<String> ids = new ArrayList<>();
        zonas().find(Filters.eq("parroquia", canton)).forEach(d -> ids.add(d.getString("_id")));
        return ids;
    }

    public Set<String> idsDeZonas() {
        Set<String> ids = new LinkedHashSet<>();
        zonas().distinct("_id", String.class).into(ids);
        conteos().distinct("meta.zona_id", String.class).into(ids);
        return ids;
    }

    /** Primero una fila por ovitrampa y semana; después, por zona y semana con su nombre. */
    public List<Document> pipeline(Collection<String> zonaIds, Instant desde, Instant hasta) {
        return List.of(
                new Document("$match", new Document("meta.zona_id", new Document("$in", List.copyOf(zonaIds)))
                        .append("timestamp", new Document("$gte", Date.from(desde)).append("$lt", Date.from(hasta)))),
                new Document("$group", new Document("_id", new Document("zona", "$meta.zona_id")
                                .append("semana", "$semana").append("objeto", "$meta.objeto_id"))
                        .append("huevos", new Document("$sum", "$huevos"))
                        .append("origenes", new Document("$addToSet", "$origen"))),
                new Document("$group", new Document("_id", new Document("zona", "$_id.zona")
                                .append("semana", "$_id.semana"))
                        .append("leidas", new Document("$sum", 1))
                        .append("positivas", new Document("$sum", new Document("$cond",
                                List.of(new Document("$gt", List.of("$huevos", 0)), 1, 0))))
                        .append("huevos", new Document("$sum", "$huevos"))
                        .append("origenes", new Document("$push", "$origenes"))),
                new Document("$lookup", new Document("from", "zonas").append("localField", "_id.zona")
                        .append("foreignField", "_id").append("as", "zona")));
    }

    /**
     * Con hint: con pocos datos MongoDB prefiere recorrer los buckets por fecha, y ese coste crece con
     * todas las zonas; el índice por zona se mantiene acotado.
     */
    public AggregateIterable<Document> consulta(Collection<String> zonaIds, Instant desde, Instant hasta) {
        return conteos().aggregate(pipeline(zonaIds, desde, hasta)).hintString(INDICE_ZONA);
    }

    public List<Document> agregar(Collection<String> zonaIds, Instant desde, Instant hasta) {
        return consulta(zonaIds, desde, hasta).into(new ArrayList<>());
    }
}
