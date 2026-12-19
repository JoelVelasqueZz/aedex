// Package ingesta baja cada fuente configurada, la convierte y la guarda.
package ingesta

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"

	"datos-service/internal/almacen"
	"datos-service/internal/config"
	"datos-service/internal/descarga"
	"datos-service/internal/eventos"
	"datos-service/internal/fuentes"
	"datos-service/internal/modelo"
)

type Publicador interface {
	Publicar(context.Context, eventos.Actualizado) error
}

type Servicio struct {
	Almacen     *almacen.Almacen
	Descargador *descarga.Descargador
	Fuentes     map[string]config.Fuente
	Provincias  config.Provincias
	DirDatos    string
	Publicador  Publicador
	// Pausa entre consultas a Open-Meteo, que limita las llamadas por minuto
	Pausa time.Duration

	ocupado sync.Mutex
}

var (
	ErrDesconocida = errors.New("fuente desconocida")
	ErrOcupado     = errors.New("ya hay una ingesta en curso")
)

// Orden en que se ingieren todas
var orden = []string{"opendengue_nacional", "opendengue_provincia", "obsalud", "gacetas_msp", "noaa_oni", "openmeteo"}

// Claves traduce "todas" o el nombre de una fuente configurada a la lista a ingerir.
func (s *Servicio) Claves(pedida string) ([]string, error) {
	if pedida == "" || pedida == "todas" {
		var salida []string
		for _, k := range orden {
			if _, ok := s.Fuentes[k]; ok {
				salida = append(salida, k)
			}
		}
		return salida, nil
	}
	if _, ok := s.Fuentes[pedida]; !ok || !slices.Contains(orden, pedida) {
		return nil, ErrDesconocida
	}
	return []string{pedida}, nil
}

// Reservar impide dos ingestas a la vez; la función devuelta libera.
func (s *Servicio) Reservar() (func(), error) {
	if !s.ocupado.TryLock() {
		return nil, ErrOcupado
	}
	return s.ocupado.Unlock, nil
}

// Varias ingiere en orden; una fuente que falla no detiene a las demás.
func (s *Servicio) Varias(ctx context.Context, claves []string) ([]almacen.Ingesta, error) {
	var salida []almacen.Ingesta
	var errs []error
	for _, k := range claves {
		r, err := s.Una(ctx, k)
		salida = append(salida, r)
		if err != nil {
			errs = append(errs, fmt.Errorf("%s: %w", k, err))
		}
		slog.Info("ingesta", "fuente", k, "resultado", r.Resultado, "insertadas", r.Insertadas,
			"actualizadas", r.Actualizadas, "eliminadas", r.Eliminadas, "filas", r.Filas, "error", r.Error)
	}
	return salida, errors.Join(errs...)
}

// Una ingiere una fuente y deja su registro en la bitácora, también si falla.
func (s *Servicio) Una(ctx context.Context, clave string) (almacen.Ingesta, error) {
	f, ok := s.Fuentes[clave]
	if !ok {
		return almacen.Ingesta{}, ErrDesconocida
	}
	r := almacen.Ingesta{ID: bson.NewObjectID(), Fuente: clave, URL: f.URL, Licencia: f.Licencia,
		Inicio: time.Now().UTC(), Advertencias: []string{}, Resultado: "OK"}
	lote, err := s.leer(ctx, f, &r)
	if err == nil {
		r.Filas = lote.FilasLeidas
		r.Advertencias = append(r.Advertencias, lote.Advertencias...)
		slices.Sort(r.Advertencias)
		if len(lote.Casos)+len(lote.Clima)+len(lote.Enso) == 0 {
			err = errors.New("la fuente no dio ningún registro")
		} else {
			r.Insertadas, r.Actualizadas, err = s.Almacen.Guardar(ctx, lote, r.ID)
			if err == nil {
				r.Eliminadas, err = s.Almacen.Retirar(ctx, lote.Casos)
			}
		}
	}
	cambios := r.Insertadas+r.Actualizadas+r.Eliminadas > 0
	switch {
	case err != nil:
		r.Resultado, r.Error = "ERROR", err.Error()
	case !cambios:
		r.Resultado = "SIN_CAMBIOS"
	}
	if cambios && s.Publicador != nil {
		if perr := s.Publicador.Publicar(ctx, resumen(clave, r.ID, lote)); perr != nil {
			slog.Error("no se publicó datos.updated", "error", perr)
			r.Advertencias = append(r.Advertencias, "no se publicó el evento datos.updated")
		}
	}
	r.Fin = time.Now().UTC()
	if rerr := s.Almacen.Registrar(ctx, r); rerr != nil {
		return r, errors.Join(err, rerr)
	}
	return r, err
}

func resumen(clave string, id bson.ObjectID, l modelo.Lote) eventos.Actualizado {
	provincias, periodos := map[string]bool{}, []string{}
	for _, c := range l.Casos {
		if c.Provincia != "" {
			provincias[c.Provincia] = true
		}
		periodos = append(periodos, fmt.Sprintf("%d-%02d", c.Anio, c.Semana))
	}
	for _, c := range l.Clima {
		provincias[c.Provincia] = true
		periodos = append(periodos, fmt.Sprintf("%d-%02d", c.Anio, c.Semana))
	}
	for _, e := range l.Enso {
		periodos = append(periodos, fmt.Sprintf("%d-%02d", e.Anio, e.Mes))
	}
	e := eventos.Actualizado{Fuente: clave, IngestaID: id.Hex(),
		Provincias: strings.Join(slices.Sorted(maps.Keys(provincias)), ",")}
	if len(periodos) > 0 {
		e.Desde, e.Hasta = slices.Min(periodos), slices.Max(periodos)
	}
	return e
}

func (s *Servicio) leer(ctx context.Context, f config.Fuente, r *almacen.Ingesta) (modelo.Lote, error) {
	switch f.Clave {
	case "opendengue_nacional", "opendengue_provincia":
		a, err := s.obtener(ctx, f, f.Clave+".zip", f.URL, r)
		if err != nil {
			return modelo.Lote{}, err
		}
		nivel := modelo.Nacional
		if f.Clave == "opendengue_provincia" {
			nivel = modelo.Provincia
		}
		return fuentes.OpenDengue(a.Ruta, nivel, s.Provincias)
	case "obsalud":
		a, err := s.obtener(ctx, f, "obsalud.csv", f.URL, r)
		if err != nil {
			return modelo.Lote{}, err
		}
		return conArchivo(a.Ruta, func(x *os.File) (modelo.Lote, error) { return fuentes.OBSALUD(x, s.Provincias) })
	case "gacetas_msp":
		ruta := filepath.Join(s.DirDatos, filepath.Base(f.Archivo))
		b, err := os.ReadFile(ruta)
		if err != nil {
			return modelo.Lote{}, err
		}
		suma := sha256.Sum256(b)
		r.SHA256, r.DeCache = hex.EncodeToString(suma[:]), true
		if r.DescargadoEn, err = time.Parse("2006-01-02", f.Descargado); err != nil {
			return modelo.Lote{}, fmt.Errorf("fecha de descarga de %s: %w", f.Clave, err)
		}
		return conArchivo(ruta, func(x *os.File) (modelo.Lote, error) { return fuentes.Gacetas(x, s.Provincias) })
	case "noaa_oni":
		a, err := s.obtener(ctx, f, "oni.txt", f.URL, r)
		if err != nil {
			return modelo.Lote{}, err
		}
		return conArchivo(a.Ruta, fuentesONI)
	case "openmeteo":
		return s.clima(ctx, f, r)
	}
	return modelo.Lote{}, ErrDesconocida
}

func fuentesONI(x *os.File) (modelo.Lote, error) { return fuentes.ONI(x) }

func (s *Servicio) obtener(ctx context.Context, f config.Fuente, nombre, url string, r *almacen.Ingesta) (descarga.Archivo, error) {
	a, err := s.Descargador.Obtener(ctx, nombre, url, f.SHA256)
	r.SHA256, r.DescargadoEn, r.DeCache = a.SHA256, a.DescargadoEn, a.DeCache
	return a, err
}

func conArchivo(ruta string, leer func(*os.File) (modelo.Lote, error)) (modelo.Lote, error) {
	x, err := os.Open(ruta)
	if err != nil {
		return modelo.Lote{}, err
	}
	defer x.Close()
	return leer(x)
}

// clima pide una provincia por consulta. Cada respuesta queda en caché, así que
// una ejecución interrumpida por el límite de la API retoma donde quedó.
func (s *Servicio) clima(ctx context.Context, f config.Fuente, r *almacen.Ingesta) (modelo.Lote, error) {
	// El archivo de Open-Meteo llega con unos cinco días de retraso
	hasta := time.Now().UTC().AddDate(0, 0, -6).Format("2006-01-02")
	var total modelo.Lote
	pidio := false
	r.DeCache = true
	for _, p := range s.Provincias.Lista {
		nombre := "openmeteo_" + p.Codigo + ".json"
		a, reciente := s.Descargador.Reciente(nombre, 20*time.Hour)
		if !reciente || s.Descargador.Offline {
			if pidio {
				select {
				case <-ctx.Done():
					return total, ctx.Err()
				case <-time.After(s.Pausa):
				}
			}
			var err error
			a, err = s.Descargador.Obtener(ctx, nombre, fuentes.URLOpenMeteo(f.URL, p, f.Desde, hasta), "")
			if err != nil {
				return total, fmt.Errorf("%s: %w", p.Codigo, err)
			}
			pidio = !a.DeCache
		}
		r.DeCache = r.DeCache && (a.DeCache || reciente)
		// Se informa la descarga más antigua del conjunto
		if r.DescargadoEn.IsZero() || a.DescargadoEn.Before(r.DescargadoEn) {
			r.DescargadoEn = a.DescargadoEn
		}
		lote, err := conArchivo(a.Ruta, func(x *os.File) (modelo.Lote, error) { return fuentes.OpenMeteo(x, p.Codigo) })
		if err != nil {
			return total, fmt.Errorf("%s: %w", p.Codigo, err)
		}
		total.Clima = append(total.Clima, lote.Clima...)
		total.FilasLeidas += lote.FilasLeidas
	}
	// La respuesta trae tiempos de generación: el checksum se calcula sobre las filas
	b, err := json.Marshal(total.Clima)
	if err != nil {
		return total, err
	}
	suma := sha256.Sum256(b)
	r.SHA256 = hex.EncodeToString(suma[:])
	return total, nil
}
