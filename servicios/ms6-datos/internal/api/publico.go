package api

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"slices"
	"time"

	"github.com/redis/go-redis/v9"

	"datos-service/internal/modelo"
	"datos-service/internal/semana"
)

const (
	claveTendencia   = "cache:publico:tendencia"
	ttlTendencia     = 10 * time.Minute
	semanasPublicas  = 26
	provinciaPublica = "EL_ORO"
	esperaCache      = 500 * time.Millisecond
	// Con el último dato confirmado más viejo que esto no se dice si los casos suben o bajan
	vigencia = 70 * 24 * time.Hour
)

// Cache guarda respuestas públicas ya calculadas. Es prescindible: sin ella se lee MongoDB.
type Cache interface {
	Leer(ctx context.Context, clave string) ([]byte, error)
	Guardar(ctx context.Context, clave string, valor []byte, ttl time.Duration) error
}

// CacheRedis usa cadenas con vencimiento (GET y SET ... EX).
type CacheRedis struct{ Cliente *redis.Client }

func (c CacheRedis) Leer(ctx context.Context, clave string) ([]byte, error) {
	valor, err := c.Cliente.Get(ctx, clave).Bytes()
	if err == redis.Nil {
		return nil, nil
	}
	return valor, err
}

func (c CacheRedis) Guardar(ctx context.Context, clave string, valor []byte, ttl time.Duration) error {
	return c.Cliente.Set(ctx, clave, valor, ttl).Err()
}

type SemanaPublica struct {
	Semana string `json:"semana"`
	// Inicio es el domingo en que empieza
	Inicio     string `json:"inicio"`
	Casos      int    `json:"casos"`
	Preliminar bool   `json:"preliminar"`
}

type Tendencia struct {
	Origen    string          `json:"origen"`
	Provincia string          `json:"provincia"`
	Semanas   []SemanaPublica `json:"semanas"`
	// Comparacion: las 4 últimas semanas confirmadas con las 4 anteriores
	Comparacion *Variacion `json:"comparacion"`
	FechaCorte  *string    `json:"fechaCorte"`
	Fuentes     []string   `json:"fuentes"`
}

// tendencia es pública: solo casos semanales de toda la provincia, que ya publica el Ministerio.
func (a *API) tendencia(w http.ResponseWriter, r *http.Request) {
	cuerpo := a.deCache(r.Context(), claveTendencia)
	if cuerpo == nil {
		// Se pide un año y se muestran las últimas: las fuentes publican con semanas de atraso
		anio, sem := semana.DeFecha(a.Ahora())
		hasta := anio*100 + sem
		serie, err := a.Almacen.Serie(r.Context(), modelo.Provincia, provinciaPublica, hasta-100, hasta)
		if err != nil {
			interno(w, err)
			return
		}
		if cuerpo, err = json.Marshal(a.crearTendencia(unaPorSemana(serie))); err != nil {
			interno(w, err)
			return
		}
		a.aCache(r.Context(), claveTendencia, cuerpo, ttlTendencia)
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=300")
	_, _ = w.Write(cuerpo)
}

func (a *API) crearTendencia(serie []modelo.Casos) Tendencia {
	t := Tendencia{Origen: "REAL", Provincia: provinciaPublica, Semanas: []SemanaPublica{}, Fuentes: []string{}}
	var confirmado time.Time
	for _, c := range serie {
		if c.Estado == modelo.OK {
			confirmado = c.FechaInicio.AddDate(0, 0, 6)
		}
	}
	if a.Ahora().Sub(confirmado) <= vigencia {
		t.Comparacion = variacion(serie, func(i int, c []modelo.Casos) (int, bool) {
			if i < 4 {
				return 0, false
			}
			return c[i-4].Casos, true
		})
	}
	for _, c := range serie[max(0, len(serie)-semanasPublicas):] {
		t.Semanas = append(t.Semanas, SemanaPublica{Semana: etiqueta(c.Orden), Inicio: c.FechaInicio.Format("2006-01-02"),
			Casos: c.Casos, Preliminar: c.Estado != modelo.OK})
		if f := a.atribucion(c.Fuente); !slices.Contains(t.Fuentes, f) {
			t.Fuentes = append(t.Fuentes, f)
		}
		corte := c.FechaInicio.AddDate(0, 0, 6).Format("2006-01-02")
		t.FechaCorte = &corte
	}
	return t
}

// deCache devuelve nil si no hay caché, no está la clave, el valor no es JSON o Redis falla.
func (a *API) deCache(ctx context.Context, clave string) []byte {
	if a.Cache == nil {
		return nil
	}
	ctx, cancel := context.WithTimeout(ctx, esperaCache)
	defer cancel()
	valor, err := a.Cache.Leer(ctx, clave)
	if err != nil {
		slog.Warn("caché no disponible; se usa MongoDB", "error", err)
		return nil
	}
	if !json.Valid(valor) {
		return nil
	}
	return valor
}

func (a *API) aCache(ctx context.Context, clave string, valor []byte, ttl time.Duration) {
	if a.Cache == nil {
		return
	}
	ctx, cancel := context.WithTimeout(ctx, esperaCache)
	defer cancel()
	if err := a.Cache.Guardar(ctx, clave, valor, ttl); err != nil {
		slog.Warn("no se pudo guardar en caché", "error", err)
	}
}
