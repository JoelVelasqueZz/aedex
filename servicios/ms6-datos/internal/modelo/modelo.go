// Package modelo son los registros que guarda el servicio. Solo agregados: ningún dato personal.
package modelo

import "time"

const (
	Nacional  = "NACIONAL"
	Provincia = "PROVINCIA"
	Canton    = "CANTON"

	OK             = "OK"
	Preliminar     = "PRELIMINAR"
	RevisionManual = "REVISION_MANUAL"

	FuenteOpenDengue = "OPENDENGUE"
	FuenteOBSALUD    = "OBSALUD"
	FuenteGaceta     = "GACETA_MSP"
)

// Prioridad decide qué fuente vale cuando dos cubren la misma semana.
func Prioridad(fuente string) int {
	switch fuente {
	case FuenteGaceta:
		return 3
	case FuenteOBSALUD:
		return 2
	}
	return 1
}

type Casos struct {
	Nivel       string    `bson:"nivel" json:"nivel"`
	Provincia   string    `bson:"provincia" json:"provincia,omitempty"`
	Canton      string    `bson:"canton" json:"canton,omitempty"`
	Anio        int       `bson:"anio" json:"anio"`
	Semana      int       `bson:"semana" json:"semana"`
	Orden       int       `bson:"orden" json:"-"`
	FechaInicio time.Time `bson:"fecha_inicio" json:"fechaInicio"`
	Casos       int       `bson:"casos" json:"casos"`
	Fuente      string    `bson:"fuente" json:"fuente"`
	Prioridad   int       `bson:"prioridad" json:"-"`
	TipoSemana  string    `bson:"tipo_semana" json:"tipoSemana"`
	Estado      string    `bson:"estado" json:"estado"`
}

type Clima struct {
	Provincia   string    `bson:"provincia" json:"provincia"`
	Anio        int       `bson:"anio" json:"anio"`
	Semana      int       `bson:"semana" json:"semana"`
	Orden       int       `bson:"orden" json:"-"`
	FechaInicio time.Time `bson:"fecha_inicio" json:"fechaInicio"`
	LluviaMM    float64   `bson:"lluvia_mm" json:"lluviaMm"`
	DiasLluvia  int       `bson:"dias_lluvia" json:"diasLluvia"`
	TempMedia   float64   `bson:"temp_media" json:"tempMedia"`
	TempMin     float64   `bson:"temp_min" json:"tempMin"`
	TempMax     float64   `bson:"temp_max" json:"tempMax"`
	Humedad     float64   `bson:"humedad" json:"humedad"`
	Fuente      string    `bson:"fuente" json:"fuente"`
}

type Enso struct {
	Anio      int     `bson:"anio" json:"anio"`
	Mes       int     `bson:"mes" json:"mes"`
	Temporada string  `bson:"temporada" json:"temporada"`
	ONI       float64 `bson:"oni" json:"oni"`
	Fuente    string  `bson:"fuente" json:"fuente"`
}

// Lote es lo que entrega un adaptador de fuente.
type Lote struct {
	Casos        []Casos
	Clima        []Clima
	Enso         []Enso
	FilasLeidas  int
	Advertencias []string
}
