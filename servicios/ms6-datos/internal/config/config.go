// Package config lee el entorno y los archivos YAML de provincias y fuentes.
package config

import (
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode"

	"golang.org/x/text/runes"
	"golang.org/x/text/transform"
	"golang.org/x/text/unicode/norm"
	"gopkg.in/yaml.v3"
)

type Provincia struct {
	Codigo    string   `yaml:"codigo" json:"codigo" bson:"_id"`
	INEC      string   `yaml:"inec" json:"inec" bson:"inec"`
	Nombre    string   `yaml:"nombre" json:"nombre" bson:"nombre"`
	Capital   string   `yaml:"capital" json:"capital" bson:"capital"`
	Lat       float64  `yaml:"lat" json:"lat" bson:"lat"`
	Lon       float64  `yaml:"lon" json:"lon" bson:"lon"`
	Poblacion int      `yaml:"poblacion" json:"poblacion" bson:"poblacion"`
	Prioridad int      `yaml:"prioridad" json:"prioridad" bson:"prioridad"`
	Alias     []string `yaml:"alias" json:"-" bson:"-"`
}

type Fuente struct {
	Clave      string `yaml:"-" json:"clave" bson:"_id"`
	Nombre     string `yaml:"nombre" json:"nombre" bson:"nombre"`
	URL        string `yaml:"url" json:"url" bson:"url"`
	Archivo    string `yaml:"archivo" json:"-" bson:"-"`
	Descargado string `yaml:"descargado" json:"descargado,omitempty" bson:"descargado,omitempty"`
	SHA256     string `yaml:"sha256" json:"-" bson:"-"`
	Desde      string `yaml:"desde" json:"-" bson:"-"`
	Licencia   string `yaml:"licencia" json:"licencia" bson:"licencia"`
	Cita       string `yaml:"cita" json:"cita" bson:"cita"`
	Atribucion string `yaml:"atribucion" json:"atribucion" bson:"atribucion"`
	Enlace     string `yaml:"enlace" json:"enlace" bson:"enlace"`
}

type Provincias struct {
	Lista  []Provincia
	porKey map[string]string
}

// Normaliza deja un nombre sin tildes, en mayúsculas y con espacios simples.
func Normaliza(s string) string {
	t := transform.Chain(norm.NFD, runes.Remove(runes.In(unicode.Mn)), norm.NFC)
	sin, _, err := transform.String(t, s)
	if err != nil {
		sin = s
	}
	return strings.Join(strings.Fields(strings.ToUpper(sin)), " ")
}

// Codigo traduce el nombre que usa una fuente al código de la configuración.
func (p Provincias) Codigo(nombre string) (string, bool) {
	c, ok := p.porKey[Normaliza(nombre)]
	return c, ok
}

func (p Provincias) Por(codigo string) (Provincia, bool) {
	i := slices.IndexFunc(p.Lista, func(x Provincia) bool { return x.Codigo == codigo })
	if i < 0 {
		return Provincia{}, false
	}
	return p.Lista[i], true
}

func NuevasProvincias(lista []Provincia) Provincias {
	p := Provincias{Lista: lista, porKey: map[string]string{}}
	for _, x := range lista {
		for _, n := range append([]string{x.Codigo, x.Nombre}, x.Alias...) {
			p.porKey[Normaliza(n)] = x.Codigo
		}
	}
	return p
}

func LeerProvincias(ruta string) (Provincias, error) {
	var doc struct {
		Provincias []Provincia `yaml:"provincias"`
	}
	if err := leerYAML(ruta, &doc); err != nil {
		return Provincias{}, err
	}
	if len(doc.Provincias) == 0 {
		return Provincias{}, fmt.Errorf("%s no tiene provincias", ruta)
	}
	return NuevasProvincias(doc.Provincias), nil
}

func LeerFuentes(ruta string) (map[string]Fuente, error) {
	var doc struct {
		Fuentes map[string]Fuente `yaml:"fuentes"`
	}
	if err := leerYAML(ruta, &doc); err != nil {
		return nil, err
	}
	for k, f := range doc.Fuentes {
		f.Clave = k
		doc.Fuentes[k] = f
	}
	return doc.Fuentes, nil
}

func leerYAML(ruta string, destino any) error {
	b, err := os.ReadFile(filepath.Clean(ruta))
	if err != nil {
		return err
	}
	return yaml.Unmarshal(b, destino)
}

type Entorno struct {
	Puerto        string
	MongoURI      string
	Base          string
	RedisAddr     string
	RedisPassword string
	JWTSecret     string
	DirConfig     string
	DirDatos      string
	DirCache      string
	Offline       bool
	MaxBytes      int64
	Timeout       time.Duration
}

func LeerEntorno() (Entorno, error) {
	v := func(k, def string) string {
		if x := os.Getenv(k); x != "" {
			return x
		}
		return def
	}
	maxB, err := strconv.ParseInt(v("DATOS_DESCARGA_MAX_BYTES", "104857600"), 10, 64)
	if err != nil {
		return Entorno{}, fmt.Errorf("DATOS_DESCARGA_MAX_BYTES: %w", err)
	}
	seg, err := strconv.Atoi(v("DATOS_DESCARGA_TIMEOUT_S", "180"))
	if err != nil {
		return Entorno{}, fmt.Errorf("DATOS_DESCARGA_TIMEOUT_S: %w", err)
	}
	e := Entorno{
		Puerto:        v("PORT", "3000"),
		MongoURI:      v("DATOS_MONGO_URI", "mongodb://mongo1:27018,mongo2:27019,mongo3:27020/?replicaSet=rs0"),
		Base:          v("DATOS_DB_NAME", "vectortrack_datos"),
		RedisAddr:     v("REDIS_HOST", "redis") + ":" + v("REDIS_PORT", "6379"),
		RedisPassword: os.Getenv("REDIS_PASSWORD"),
		JWTSecret:     os.Getenv("JWT_SECRET"),
		DirConfig:     v("DATOS_CONFIG_DIR", "/app/config"),
		DirDatos:      v("DATOS_DATOS_DIR", "/app/datos"),
		DirCache:      v("DATOS_CACHE_DIR", "/cache"),
		Offline:       strings.EqualFold(os.Getenv("DATOS_MODO_OFFLINE"), "true"),
		MaxBytes:      maxB,
		Timeout:       time.Duration(seg) * time.Second,
	}
	if len(e.JWTSecret) < 32 {
		return Entorno{}, fmt.Errorf("falta JWT_SECRET (al menos 32 bytes)")
	}
	return e, nil
}
