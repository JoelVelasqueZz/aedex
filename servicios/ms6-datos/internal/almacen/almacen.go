// Package almacen guarda las series en la base propia del servicio (MongoDB).
package almacen

import (
	"context"
	"errors"
	"slices"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"

	"datos-service/internal/config"
	"datos-service/internal/modelo"
)

const (
	Casos      = "casos_semanales"
	Clima      = "clima_semanal"
	Enso       = "enos_mensual"
	Provincias = "provincias"
	Fuentes    = "fuentes"
	Ingestas   = "ingestas"
)

// Ingesta es la bitácora de una ejecución: de dónde salió cada dato y qué cambió.
type Ingesta struct {
	ID           bson.ObjectID `bson:"_id" json:"id"`
	Fuente       string        `bson:"fuente" json:"fuente"`
	URL          string        `bson:"url" json:"url"`
	Licencia     string        `bson:"licencia" json:"licencia"`
	DescargadoEn time.Time     `bson:"descargado_en" json:"descargadoEn"`
	DeCache      bool          `bson:"de_cache" json:"deCache"`
	SHA256       string        `bson:"sha256" json:"sha256"`
	Inicio       time.Time     `bson:"inicio" json:"inicio"`
	Fin          time.Time     `bson:"fin" json:"fin"`
	Filas        int           `bson:"filas_leidas" json:"filasLeidas"`
	Insertadas   int64         `bson:"insertadas" json:"insertadas"`
	Actualizadas int64         `bson:"actualizadas" json:"actualizadas"`
	Eliminadas   int64         `bson:"eliminadas" json:"eliminadas"`
	Advertencias []string      `bson:"advertencias" json:"advertencias"`
	Resultado    string        `bson:"resultado" json:"resultado"`
	Error        string        `bson:"error,omitempty" json:"error,omitempty"`
}

type Almacen struct {
	cliente *mongo.Client
	db      *mongo.Database
}

func Conectar(uri, base string) (*Almacen, error) {
	c, err := mongo.Connect(options.Client().ApplyURI(uri).SetServerSelectionTimeout(10 * time.Second))
	if err != nil {
		return nil, err
	}
	return &Almacen{cliente: c, db: c.Database(base)}, nil
}

func (a *Almacen) Cerrar(ctx context.Context) error { return a.cliente.Disconnect(ctx) }

func (a *Almacen) Ping(ctx context.Context) error { return a.cliente.Ping(ctx, nil) }

func entero(min, max int) bson.M {
	return bson.M{"bsonType": bson.A{"int", "long"}, "minimum": min, "maximum": max}
}

func texto() bson.M { return bson.M{"bsonType": "string"} }

func numero() bson.M { return bson.M{"bsonType": bson.A{"double", "int", "long"}} }

func esquema(requeridos []string, propiedades bson.M) bson.M {
	return bson.M{"$jsonSchema": bson.M{"bsonType": "object", "required": requeridos, "properties": propiedades}}
}

var colecciones = []struct {
	nombre  string
	esquema bson.M
	unico   []string
}{
	{Casos, esquema(
		[]string{"nivel", "provincia", "canton", "anio", "semana", "orden", "fecha_inicio", "casos", "fuente", "tipo_semana", "estado"},
		bson.M{
			"nivel":     bson.M{"enum": bson.A{modelo.Nacional, modelo.Provincia, modelo.Canton}},
			"provincia": texto(), "canton": texto(), "anio": entero(2000, 2100), "semana": entero(1, 53),
			"fecha_inicio": bson.M{"bsonType": "date"}, "casos": entero(0, 1000000),
			"fuente": bson.M{"enum": bson.A{modelo.FuenteOpenDengue, modelo.FuenteOBSALUD, modelo.FuenteGaceta}},
			"estado": bson.M{"enum": bson.A{modelo.OK, modelo.Preliminar, modelo.RevisionManual}},
		}), []string{"nivel", "provincia", "canton", "anio", "semana", "fuente"}},
	{Clima, esquema(
		[]string{"provincia", "anio", "semana", "lluvia_mm", "temp_media", "humedad", "fuente"},
		bson.M{"provincia": texto(), "anio": entero(2000, 2100), "semana": entero(1, 53),
			"lluvia_mm": numero(), "temp_media": numero(), "humedad": numero(), "fuente": texto()}),
		[]string{"provincia", "anio", "semana", "fuente"}},
	{Enso, esquema(
		[]string{"anio", "mes", "oni", "fuente"},
		bson.M{"anio": entero(1900, 2100), "mes": entero(1, 12), "oni": numero(), "fuente": texto()}),
		[]string{"anio", "mes", "fuente"}},
	{Provincias, nil, nil},
	{Fuentes, nil, nil},
	{Ingestas, esquema([]string{"fuente", "url", "licencia", "inicio", "resultado"},
		bson.M{"fuente": texto(), "resultado": bson.M{"enum": bson.A{"OK", "SIN_CAMBIOS", "ERROR"}}}), nil},
}

// Preparar crea colecciones, validadores e índices. Se puede repetir sin efecto.
func (a *Almacen) Preparar(ctx context.Context) error {
	existentes, err := a.db.ListCollectionNames(ctx, bson.M{})
	if err != nil {
		return err
	}
	for _, c := range colecciones {
		if !slices.Contains(existentes, c.nombre) {
			o := options.CreateCollection()
			if c.esquema != nil {
				o.SetValidator(c.esquema)
			}
			if err := a.db.CreateCollection(ctx, c.nombre, o); err != nil {
				return err
			}
		} else if c.esquema != nil {
			if err := a.db.RunCommand(ctx, bson.D{{Key: "collMod", Value: c.nombre}, {Key: "validator", Value: c.esquema}}).Err(); err != nil {
				return err
			}
		}
		if c.unico == nil {
			continue
		}
		claves := bson.D{}
		for _, k := range c.unico {
			claves = append(claves, bson.E{Key: k, Value: 1})
		}
		if _, err := a.db.Collection(c.nombre).Indexes().CreateOne(ctx,
			mongo.IndexModel{Keys: claves, Options: options.Index().SetUnique(true)}); err != nil {
			return err
		}
	}
	return nil
}

func (a *Almacen) Catalogo(ctx context.Context, provincias []config.Provincia, fuentes map[string]config.Fuente) error {
	for _, p := range provincias {
		if _, err := a.db.Collection(Provincias).ReplaceOne(ctx, bson.M{"_id": p.Codigo}, p, options.Replace().SetUpsert(true)); err != nil {
			return err
		}
	}
	for clave, f := range fuentes {
		if _, err := a.db.Collection(Fuentes).ReplaceOne(ctx, bson.M{"_id": clave}, f, options.Replace().SetUpsert(true)); err != nil {
			return err
		}
	}
	return nil
}

// Retirar borra los casos que la fuente ya no trae: cada ingesta de casos es una copia
// completa de su fuente y nivel, así que una corrección no deja filas viejas.
func (a *Almacen) Retirar(ctx context.Context, casos []modelo.Casos) (int64, error) {
	type grupo struct{ fuente, nivel string }
	clave := func(c modelo.Casos) [4]any { return [4]any{c.Provincia, c.Canton, c.Anio, c.Semana} }
	vigentes := map[grupo]map[[4]any]bool{}
	for _, c := range casos {
		g := grupo{c.Fuente, c.Nivel}
		if vigentes[g] == nil {
			vigentes[g] = map[[4]any]bool{}
		}
		vigentes[g][clave(c)] = true
	}
	var total int64
	for g, v := range vigentes {
		cur, err := a.db.Collection(Casos).Find(ctx, bson.M{"fuente": g.fuente, "nivel": g.nivel},
			options.Find().SetProjection(bson.M{"provincia": 1, "canton": 1, "anio": 1, "semana": 1}))
		if err != nil {
			return total, err
		}
		var sobran []bson.ObjectID
		for cur.Next(ctx) {
			var d struct {
				ID           bson.ObjectID `bson:"_id"`
				modelo.Casos `bson:",inline"`
			}
			if err := cur.Decode(&d); err != nil {
				return total, err
			}
			if !v[clave(d.Casos)] {
				sobran = append(sobran, d.ID)
			}
		}
		if err := cur.Err(); err != nil {
			return total, err
		}
		if len(sobran) == 0 {
			continue
		}
		r, err := a.db.Collection(Casos).DeleteMany(ctx, bson.M{"_id": bson.M{"$in": sobran}})
		if err != nil {
			return total, err
		}
		total += r.DeletedCount
	}
	return total, nil
}

// Guardar hace upsert por la clave natural: repetir los mismos datos no modifica nada.
func (a *Almacen) Guardar(ctx context.Context, lote modelo.Lote, ingesta bson.ObjectID) (insertadas, actualizadas int64, err error) {
	op := func(filtro bson.D, doc any) mongo.WriteModel {
		return mongo.NewUpdateOneModel().SetFilter(filtro).SetUpsert(true).
			SetUpdate(bson.M{"$set": doc, "$setOnInsert": bson.M{"ingesta_id": ingesta}})
	}
	porColeccion := map[string][]mongo.WriteModel{}
	for _, c := range lote.Casos {
		porColeccion[Casos] = append(porColeccion[Casos], op(bson.D{{Key: "nivel", Value: c.Nivel}, {Key: "provincia", Value: c.Provincia},
			{Key: "canton", Value: c.Canton}, {Key: "anio", Value: c.Anio}, {Key: "semana", Value: c.Semana}, {Key: "fuente", Value: c.Fuente}}, c))
	}
	for _, c := range lote.Clima {
		porColeccion[Clima] = append(porColeccion[Clima], op(bson.D{{Key: "provincia", Value: c.Provincia},
			{Key: "anio", Value: c.Anio}, {Key: "semana", Value: c.Semana}, {Key: "fuente", Value: c.Fuente}}, c))
	}
	for _, e := range lote.Enso {
		porColeccion[Enso] = append(porColeccion[Enso], op(bson.D{{Key: "anio", Value: e.Anio}, {Key: "mes", Value: e.Mes},
			{Key: "fuente", Value: e.Fuente}}, e))
	}
	for nombre, ops := range porColeccion {
		r, err := a.db.Collection(nombre).BulkWrite(ctx, ops, options.BulkWrite().SetOrdered(false))
		if r != nil {
			insertadas += r.UpsertedCount
			actualizadas += r.ModifiedCount
		}
		if err != nil {
			return insertadas, actualizadas, err
		}
	}
	return insertadas, actualizadas, nil
}

func (a *Almacen) Registrar(ctx context.Context, i Ingesta) error {
	_, err := a.db.Collection(Ingestas).InsertOne(ctx, i)
	return err
}

func buscar[T any](ctx context.Context, c *mongo.Collection, filtro any, o ...options.Lister[options.FindOptions]) ([]T, error) {
	cur, err := c.Find(ctx, filtro, o...)
	if err != nil {
		return nil, err
	}
	salida := []T{}
	return salida, cur.All(ctx, &salida)
}

func (a *Almacen) UltimasIngestas(ctx context.Context, n int64) ([]Ingesta, error) {
	return buscar[Ingesta](ctx, a.db.Collection(Ingestas), bson.M{},
		options.Find().SetSort(bson.D{{Key: "inicio", Value: -1}}).SetLimit(n))
}

// Serie devuelve los casos de un nivel entre dos órdenes (anio*100+semana), todas las fuentes.
func (a *Almacen) Serie(ctx context.Context, nivel, provincia string, desde, hasta int) ([]modelo.Casos, error) {
	return buscar[modelo.Casos](ctx, a.db.Collection(Casos),
		bson.M{"nivel": nivel, "provincia": provincia, "canton": "", "orden": bson.M{"$gte": desde, "$lte": hasta}},
		options.Find().SetSort(bson.D{{Key: "orden", Value: 1}, {Key: "prioridad", Value: -1}}))
}

func (a *Almacen) ClimaDe(ctx context.Context, provincia string, desde, hasta int) ([]modelo.Clima, error) {
	return buscar[modelo.Clima](ctx, a.db.Collection(Clima),
		bson.M{"provincia": provincia, "orden": bson.M{"$gte": desde, "$lte": hasta}},
		options.Find().SetSort(bson.D{{Key: "orden", Value: 1}}))
}

func (a *Almacen) EnsoTodo(ctx context.Context) ([]modelo.Enso, error) {
	return buscar[modelo.Enso](ctx, a.db.Collection(Enso), bson.M{},
		options.Find().SetSort(bson.D{{Key: "anio", Value: 1}, {Key: "mes", Value: 1}}))
}

type Puesto struct {
	Provincia string  `bson:"_id" json:"provincia"`
	Nombre    string  `bson:"nombre" json:"nombre"`
	Casos     int     `bson:"casos" json:"casos"`
	Semanas   int     `bson:"semanas" json:"semanasConDato"`
	Poblacion int     `bson:"poblacion" json:"poblacion"`
	Tasa      float64 `bson:"tasa" json:"tasaPor100000"`
}

// PipelineRanking: tasa por 100 000 habitantes de cada provincia en las semanas dadas.
func PipelineRanking(semanas []int) mongo.Pipeline {
	return mongo.Pipeline{
		{{Key: "$match", Value: bson.M{"nivel": modelo.Provincia, "canton": "", "estado": modelo.OK, "orden": bson.M{"$in": semanas}}}},
		// Si dos fuentes cubren la misma semana, vale la de mayor prioridad
		{{Key: "$sort", Value: bson.D{{Key: "prioridad", Value: -1}}}},
		{{Key: "$group", Value: bson.M{"_id": bson.M{"p": "$provincia", "o": "$orden"}, "casos": bson.M{"$first": "$casos"}}}},
		{{Key: "$group", Value: bson.M{"_id": "$_id.p", "casos": bson.M{"$sum": "$casos"}, "semanas": bson.M{"$sum": 1}}}},
		{{Key: "$lookup", Value: bson.M{"from": Provincias, "localField": "_id", "foreignField": "_id", "as": "p"}}},
		{{Key: "$unwind", Value: "$p"}},
		{{Key: "$project", Value: bson.M{"casos": 1, "semanas": 1, "nombre": "$p.nombre", "poblacion": "$p.poblacion",
			"tasa": bson.M{"$round": bson.A{bson.M{"$divide": bson.A{bson.M{"$multiply": bson.A{"$casos", 100000}}, "$p.poblacion"}}, 2}}}}},
		{{Key: "$sort", Value: bson.D{{Key: "tasa", Value: -1}, {Key: "_id", Value: 1}}}},
	}
}

// Ranking usa las últimas n semanas con dato confirmado.
func (a *Almacen) Ranking(ctx context.Context, n int) ([]int, []Puesto, error) {
	var ordenes []int
	err := a.db.Collection(Casos).Distinct(ctx, "orden", bson.M{"nivel": modelo.Provincia, "estado": modelo.OK}).Decode(&ordenes)
	if errors.Is(err, mongo.ErrNoDocuments) || (err == nil && len(ordenes) == 0) {
		return []int{}, []Puesto{}, nil
	}
	if err != nil {
		return nil, nil, err
	}
	slices.Sort(ordenes)
	ordenes = ordenes[max(0, len(ordenes)-n):]
	cur, err := a.db.Collection(Casos).Aggregate(ctx, PipelineRanking(ordenes))
	if err != nil {
		return nil, nil, err
	}
	puestos := []Puesto{}
	return ordenes, puestos, cur.All(ctx, &puestos)
}
