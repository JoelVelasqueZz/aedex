// Package semana calcula semanas epidemiológicas (domingo a sábado; la semana 1
// es la que contiene el 4 de enero), el calendario de la OPS que usa el MSP.
package semana

import "time"

func inicioDeAnio(anio int) time.Time {
	ene4 := time.Date(anio, time.January, 4, 0, 0, 0, 0, time.UTC)
	return ene4.AddDate(0, 0, -int(ene4.Weekday()))
}

// DeFecha devuelve el año y la semana epidemiológica de una fecha.
func DeFecha(d time.Time) (anio, semana int) {
	d = time.Date(d.Year(), d.Month(), d.Day(), 0, 0, 0, 0, time.UTC)
	for anio = d.Year() + 1; ; anio-- {
		if inicio := inicioDeAnio(anio); !d.Before(inicio) {
			return anio, int(d.Sub(inicio).Hours()/24)/7 + 1
		}
	}
}

// Inicio devuelve el domingo en que empieza la semana.
func Inicio(anio, semana int) time.Time {
	return inicioDeAnio(anio).AddDate(0, 0, 7*(semana-1))
}
