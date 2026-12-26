// Package api expone las series. El JWT es el de auth-service (HS256).
package api

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"math"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"

	"datos-service/internal/almacen"
	"datos-service/internal/config"
	"datos-service/internal/ingesta"
	"datos-service/internal/modelo"
)

const (
	tecnico    = "TECNICO"
	ciudadano  = "CIUDADANO"
	supervisor = "SUPERVISOR"
	admin      = "ADMIN"
	// servicio es el rol interno con el que otros servicios leen; auth-service no lo emite
	servicio = "SERVICIO"
)

var (
	lectura    = []string{supervisor, admin, servicio}
	cualquiera = []string{ciudadano, tecnico, supervisor, admin, servicio}
)

type API struct {
	Almacen    *almacen.Almacen
	Ingesta    *ingesta.Servicio
	Fuentes    map[string]config.Fuente
	Provincias config.Provincias
	Secreto    []byte
	Ahora      func() time.Time
	// Cache es opcional; solo la usa lo público
	Cache Cache
}

func (a *API) Rutas() http.Handler {
	m := http.NewServeMux()
	salud := func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
		defer cancel()
		if err := a.Almacen.Ping(ctx); err != nil {
			responder(w, http.StatusServiceUnavailable, map[string]string{"estado": "sin base de datos"})
			return
		}
		responder(w, http.StatusOK, map[string]string{"estado": "ok"})
	}
	m.HandleFunc("GET /salud", salud)
	m.HandleFunc("GET /health", salud)
	m.HandleFunc("GET /api/datos/provincias", a.con(lectura, a.provincias))
	m.HandleFunc("GET /api/datos/series", a.con(lectura, a.series))
	m.HandleFunc("GET /api/datos/fuentes", a.con(lectura, a.fuentes))
	m.HandleFunc("GET /api/datos/ranking", a.con(lectura, a.ranking))
	m.HandleFunc("GET /api/datos/enos", a.con(lectura, a.enos))
	m.HandleFunc("GET /api/datos/situacion", a.con(lectura, a.situacion))
	m.HandleFunc("GET /api/datos/situacion/ciudadano", a.con(cualquiera, a.tarjeta))
	m.HandleFunc("GET /api/datos/ingestas", a.con(lectura, a.ingestas))
	m.HandleFunc("POST /api/datos/ingestas", a.con([]string{admin}, a.ingerir))
	// Sin token: solo agregados de la provincia (publico.go)
	m.HandleFunc("GET /api/publico/tendencia", a.tendencia)
	return m
}

func responder(w http.ResponseWriter, codigo int, cuerpo any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(codigo)
	_ = json.NewEncoder(w).Encode(cuerpo)
}

func fallo(w http.ResponseWriter, codigo int, mensaje string) {
	responder(w, codigo, map[string]any{"statusCode": codigo, "message": mensaje})
}

func interno(w http.ResponseWriter, err error) {
	slog.Error("error interno", "error", err)
	fallo(w, http.StatusInternalServerError, "Error interno")
}

func (a *API) con(roles []string, h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		token, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		claims := jwt.MapClaims{}
		if ok {
			_, err := jwt.ParseWithClaims(token, claims, func(*jwt.Token) (any, error) { return a.Secreto, nil },
				jwt.WithValidMethods([]string{"HS256"}), jwt.WithExpirationRequired())
			ok = err == nil
		}
		if !ok {
			fallo(w, http.StatusUnauthorized, "Token ausente o no válido")
			return
		}
		if rol, _ := claims["rol"].(string); !slices.Contains(roles, rol) {
			fallo(w, http.StatusForbidden, "Su rol no tiene acceso")
			return
		}
		h(w, r)
	}
}

func (a *API) provincias(w http.ResponseWriter, _ *http.Request) {
	responder(w, http.StatusOK, a.Provincias.Lista)
}

func (a *API) fuentes(w http.ResponseWriter, _ *http.Request) {
	salida := []config.Fuente{}
	for _, f := range a.Fuentes {
		salida = append(salida, f)
	}
	slices.SortFunc(salida, func(x, y config.Fuente) int { return strings.Compare(x.Clave, y.Clave) })
	responder(w, http.StatusOK, salida)
}

// orden convierte "2026-48" en 202648.
func orden(s string, defecto int) (int, error) {
	if s == "" {
		return defecto, nil
	}
	an, sem, ok := strings.Cut(s, "-")
	x, err1 := strconv.Atoi(an)
	y, err2 := strconv.Atoi(sem)
	if !ok || err1 != nil || err2 != nil || x < 2000 || x > 2100 || y < 1 || y > 53 {
		return 0, errors.New("use el formato AAAA-SS")
	}
	return x*100 + y, nil
}

// unaPorSemana deja la fuente de mayor prioridad. Una fila en revisión solo queda si no hay otra.
// La entrada viene ordenada por semana y prioridad descendente.
func unaPorSemana(filas []modelo.Casos) []modelo.Casos {
	salida := []modelo.Casos{}
	for _, f := range filas {
		n := len(salida)
		if n > 0 && salida[n-1].Orden == f.Orden {
			if salida[n-1].Estado == modelo.RevisionManual && f.Estado != modelo.RevisionManual {
				salida[n-1] = f
			}
			continue
		}
		salida = append(salida, f)
	}
	return salida
}

func (a *API) series(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	nivel, provincia := modelo.Provincia, q.Get("provincia")
	if provincia == modelo.Nacional {
		nivel, provincia = modelo.Nacional, ""
	} else if _, ok := a.Provincias.Por(provincia); !ok {
		fallo(w, http.StatusBadRequest, "Indique provincia=NACIONAL o un código de /api/datos/provincias")
		return
	}
	desde, err1 := orden(q.Get("desde"), 200001)
	hasta, err2 := orden(q.Get("hasta"), 210053)
	if err := errors.Join(err1, err2); err != nil {
		fallo(w, http.StatusBadRequest, "desde y hasta: use el formato AAAA-SS")
		return
	}
	casos, err := a.Almacen.Serie(r.Context(), nivel, provincia, desde, hasta)
	if err != nil {
		interno(w, err)
		return
	}
	clima := []modelo.Clima{}
	if provincia != "" {
		if clima, err = a.Almacen.ClimaDe(r.Context(), provincia, desde, hasta); err != nil {
			interno(w, err)
			return
		}
	}
	responder(w, http.StatusOK, map[string]any{"provincia": q.Get("provincia"), "casos": unaPorSemana(casos), "clima": clima})
}

func (a *API) ranking(w http.ResponseWriter, r *http.Request) {
	n := 4
	if s := r.URL.Query().Get("semanas"); s != "" {
		x, err := strconv.Atoi(s)
		if err != nil || x < 1 || x > 52 {
			fallo(w, http.StatusBadRequest, "semanas debe estar entre 1 y 52")
			return
		}
		n = x
	}
	semanas, puestos, err := a.Almacen.Ranking(r.Context(), n)
	if err != nil {
		interno(w, err)
		return
	}
	etiquetas := []string{}
	for _, o := range semanas {
		etiquetas = append(etiquetas, etiqueta(o))
	}
	responder(w, http.StatusOK, map[string]any{"semanas": etiquetas, "provincias": puestos})
}

func etiqueta(o int) string {
	return strconv.Itoa(o/100) + "-" + strconv.Itoa(100 + o%100)[1:]
}

func (a *API) enos(w http.ResponseWriter, r *http.Request) {
	filas, err := a.Almacen.EnsoTodo(r.Context())
	if err != nil {
		interno(w, err)
		return
	}
	responder(w, http.StatusOK, filas)
}

func (a *API) nacional(ctx context.Context) ([]modelo.Casos, error) {
	filas, err := a.Almacen.Serie(ctx, modelo.Nacional, "", 200001, 210053)
	return unaPorSemana(filas), err
}

type Variacion struct {
	Semanas    []string `json:"semanas"`
	Actual     int      `json:"casos"`
	Anterior   int      `json:"casosPeriodoAnterior"`
	Porcentaje float64  `json:"porcentaje"`
}

// variacion compara las últimas 4 semanas confirmadas con las 4 de referencia que dé la función.
// Devuelve nil si falta alguna semana de referencia o suma cero.
func variacion(serie []modelo.Casos, referencia func(i int, confirmadas []modelo.Casos) (int, bool)) *Variacion {
	confirmadas := []modelo.Casos{}
	for _, c := range serie {
		if c.Estado == modelo.OK {
			confirmadas = append(confirmadas, c)
		}
	}
	if len(confirmadas) < 4 {
		return nil
	}
	v := &Variacion{}
	for i := len(confirmadas) - 4; i < len(confirmadas); i++ {
		previo, ok := referencia(i, confirmadas)
		if !ok {
			return nil
		}
		v.Semanas = append(v.Semanas, etiqueta(confirmadas[i].Orden))
		v.Actual += confirmadas[i].Casos
		v.Anterior += previo
	}
	if v.Anterior == 0 {
		return nil
	}
	v.Porcentaje = math.Round(float64(v.Actual-v.Anterior)/float64(v.Anterior)*1000) / 10
	return v
}

func (a *API) situacion(w http.ResponseWriter, r *http.Request) {
	serie, err := a.nacional(r.Context())
	if err != nil {
		interno(w, err)
		return
	}
	enso, err := a.Almacen.EnsoTodo(r.Context())
	if err != nil {
		interno(w, err)
		return
	}
	porOrden := map[int]int{}
	for _, c := range serie {
		porOrden[c.Orden] = c.Casos
	}
	anual := variacion(serie, func(i int, c []modelo.Casos) (int, bool) {
		o := c[i].Orden - 100
		if x, ok := porOrden[o]; ok {
			return x, true
		}
		// Un año sin semana 53 se compara con su semana 52
		x, ok := porOrden[o-1]
		return x, ok && o%100 == 53
	})
	respuesta := map[string]any{
		"preliminar":      true,
		"leyenda":         "Datos preliminares, sujetos a validación",
		"casosSemanales":  serie[max(0, len(serie)-26):],
		"variacionAnual":  anual,
		"elNino":          nil,
		"fechaCorte":      nil,
		"fuenteDeCasos":   nil,
		"fuenteDelIndice": a.Fuentes["noaa_oni"].Atribucion,
	}
	if len(serie) > 0 {
		u := serie[len(serie)-1]
		respuesta["fechaCorte"] = u.FechaInicio.AddDate(0, 0, 6).Format("2006-01-02")
		respuesta["fuenteDeCasos"] = a.atribucion(u.Fuente)
	}
	if len(enso) > 0 {
		respuesta["elNino"] = enso[len(enso)-1]
	}
	responder(w, http.StatusOK, respuesta)
}

func (a *API) atribucion(fuente string) string {
	switch fuente {
	case modelo.FuenteGaceta:
		return a.Fuentes["gacetas_msp"].Atribucion
	case modelo.FuenteOBSALUD:
		return a.Fuentes["obsalud"].Atribucion
	}
	return a.Fuentes["opendengue_nacional"].Atribucion
}

type Tarjeta struct {
	Tendencia  string `json:"tendencia"` // SUBE, ESTABLE, BAJA o SIN_DATOS
	Mensaje    string `json:"mensaje"`
	FechaCorte string `json:"fechaCorte,omitempty"`
	Preliminar bool   `json:"preliminar"`
}

// CrearTarjeta resume las últimas semanas sin cifras. Con datos de hace más de 10 semanas no dice nada.
func CrearTarjeta(serie []modelo.Casos, ahora time.Time) Tarjeta {
	t := Tarjeta{Tendencia: "SIN_DATOS", Preliminar: true,
		Mensaje: "No hay información reciente. Elimine los recipientes con agua acumulada y revise la sección Prevención."}
	v := variacion(serie, func(i int, c []modelo.Casos) (int, bool) {
		if i < 4 {
			return 0, false
		}
		return c[i-4].Casos, true
	})
	if v == nil {
		return t
	}
	var corte time.Time
	for _, c := range serie {
		if c.Estado == modelo.OK {
			corte = c.FechaInicio.AddDate(0, 0, 6)
		}
	}
	if ahora.Sub(corte) > 70*24*time.Hour {
		return t
	}
	t.FechaCorte = corte.Format("2006-01-02")
	switch {
	case v.Porcentaje > 10:
		t.Tendencia, t.Mensaje = "SUBE", "Los casos de dengue en el país van en aumento. Revise su casa y elimine el agua acumulada."
	case v.Porcentaje < -10:
		t.Tendencia, t.Mensaje = "BAJA", "Los casos de dengue en el país van a la baja. Mantenga su casa sin agua acumulada."
	default:
		t.Tendencia, t.Mensaje = "ESTABLE", "Los casos de dengue en el país se mantienen estables. Siga revisando los recipientes con agua."
	}
	return t
}

func (a *API) tarjeta(w http.ResponseWriter, r *http.Request) {
	serie, err := a.nacional(r.Context())
	if err != nil {
		interno(w, err)
		return
	}
	responder(w, http.StatusOK, CrearTarjeta(serie, a.Ahora()))
}

func (a *API) ingestas(w http.ResponseWriter, r *http.Request) {
	filas, err := a.Almacen.UltimasIngestas(r.Context(), 50)
	if err != nil {
		interno(w, err)
		return
	}
	responder(w, http.StatusOK, filas)
}

// ingerir solo acepta el nombre de una fuente configurada: nunca una URL.
func (a *API) ingerir(w http.ResponseWriter, r *http.Request) {
	var cuerpo struct {
		Fuente string `json:"fuente"`
	}
	d := json.NewDecoder(io.LimitReader(r.Body, 1024))
	d.DisallowUnknownFields()
	if err := d.Decode(&cuerpo); err != nil && !errors.Is(err, io.EOF) {
		fallo(w, http.StatusBadRequest, `El cuerpo solo admite {"fuente": "..."}`)
		return
	}
	claves, err := a.Ingesta.Claves(cuerpo.Fuente)
	if err != nil {
		fallo(w, http.StatusBadRequest, "Fuente desconocida")
		return
	}
	liberar, err := a.Ingesta.Reservar()
	if err != nil {
		fallo(w, http.StatusConflict, "Ya hay una ingesta en curso")
		return
	}
	go func() {
		defer liberar()
		ctx, cancel := context.WithTimeout(context.Background(), time.Hour)
		defer cancel()
		if _, err := a.Ingesta.Varias(ctx, claves); err != nil {
			slog.Error("ingesta con errores", "error", err)
		}
	}()
	responder(w, http.StatusAccepted, map[string]any{"fuentes": claves, "estado": "EN_CURSO"})
}
