package fuentes

import (
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/url"
	"slices"
	"strconv"
	"time"

	"datos-service/internal/config"
	"datos-service/internal/modelo"
	"datos-service/internal/semana"
)

const variables = "precipitation_sum,temperature_2m_mean,temperature_2m_min,temperature_2m_max,relative_humidity_2m_mean"

// URLOpenMeteo arma la consulta de la capital de una provincia a partir de la URL configurada.
func URLOpenMeteo(base string, p config.Provincia, desde, hasta string) string {
	q := url.Values{
		"latitude":   {strconv.FormatFloat(p.Lat, 'f', 5, 64)},
		"longitude":  {strconv.FormatFloat(p.Lon, 'f', 5, 64)},
		"start_date": {desde},
		"end_date":   {hasta},
		"daily":      {variables},
		"timezone":   {"America/Guayaquil"},
	}
	return base + "?" + q.Encode()
}

// OpenMeteo agrupa los datos diarios en semanas epidemiológicas. Solo entran semanas completas.
func OpenMeteo(r io.Reader, provincia string) (modelo.Lote, error) {
	var doc struct {
		Daily struct {
			Time    []string   `json:"time"`
			Lluvia  []*float64 `json:"precipitation_sum"`
			Media   []*float64 `json:"temperature_2m_mean"`
			Min     []*float64 `json:"temperature_2m_min"`
			Max     []*float64 `json:"temperature_2m_max"`
			Humedad []*float64 `json:"relative_humidity_2m_mean"`
		} `json:"daily"`
	}
	if err := json.NewDecoder(r).Decode(&doc); err != nil {
		return modelo.Lote{}, err
	}
	d := doc.Daily
	n := len(d.Time)
	if n == 0 || len(d.Lluvia) != n || len(d.Media) != n || len(d.Min) != n || len(d.Max) != n || len(d.Humedad) != n {
		return modelo.Lote{}, fmt.Errorf("respuesta de Open-Meteo incompleta")
	}
	semanas, dias := map[int]*modelo.Clima{}, map[int]int{}
	for i, t := range d.Time {
		if d.Lluvia[i] == nil || d.Media[i] == nil || d.Min[i] == nil || d.Max[i] == nil || d.Humedad[i] == nil {
			continue
		}
		fecha, err := time.Parse("2006-01-02", t)
		if err != nil {
			return modelo.Lote{}, err
		}
		a, s := semana.DeFecha(fecha)
		k := a*100 + s
		c := semanas[k]
		if c == nil {
			c = &modelo.Clima{Provincia: provincia, Anio: a, Semana: s, Orden: k,
				FechaInicio: semana.Inicio(a, s), Fuente: "OPEN_METEO"}
			semanas[k] = c
		}
		dias[k]++
		c.LluviaMM += *d.Lluvia[i]
		if *d.Lluvia[i] >= 1 {
			c.DiasLluvia++
		}
		c.TempMedia += *d.Media[i] / 7
		c.TempMin += *d.Min[i] / 7
		c.TempMax += *d.Max[i] / 7
		c.Humedad += *d.Humedad[i] / 7
	}
	lote := modelo.Lote{FilasLeidas: n}
	dos := func(x float64) float64 { return math.Round(x*100) / 100 }
	for k, c := range semanas {
		if dias[k] != 7 {
			continue
		}
		c.LluviaMM, c.TempMedia, c.TempMin = dos(c.LluviaMM), dos(c.TempMedia), dos(c.TempMin)
		c.TempMax, c.Humedad = dos(c.TempMax), dos(c.Humedad)
		lote.Clima = append(lote.Clima, *c)
	}
	slices.SortFunc(lote.Clima, func(x, y modelo.Clima) int { return x.Orden - y.Orden })
	return lote, nil
}
