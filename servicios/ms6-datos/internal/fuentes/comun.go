// Package fuentes convierte cada archivo descargado en registros agregados.
package fuentes

import (
	"cmp"
	"encoding/csv"
	"fmt"
	"io"
	"slices"
	"strings"

	"datos-service/internal/modelo"
	"datos-service/internal/semana"
)

// leerCSV recorre un CSV con cabecera y entrega cada fila como función columna -> valor.
func leerCSV(r io.Reader, columnas []string, fila func(func(string) string) error) (int, error) {
	lector := csv.NewReader(r)
	lector.ReuseRecord = true
	cabecera, err := lector.Read()
	if err != nil {
		return 0, fmt.Errorf("sin cabecera: %w", err)
	}
	indice := map[string]int{}
	for i, c := range cabecera {
		indice[strings.TrimPrefix(c, "\ufeff")] = i
	}
	for _, c := range columnas {
		if _, ok := indice[c]; !ok {
			return 0, fmt.Errorf("falta la columna %q: el formato de la fuente cambió", c)
		}
	}
	var registro []string
	valor := func(c string) string { return strings.TrimSpace(registro[indice[c]]) }
	n := 0
	for {
		registro, err = lector.Read()
		if err == io.EOF {
			return n, nil
		}
		if err != nil {
			return n, err
		}
		n++
		if err := fila(valor); err != nil {
			return n, fmt.Errorf("fila %d: %w", n, err)
		}
	}
}

type clave struct {
	nivel, provincia, canton string
	anio, semana             int
}

type acumulado map[clave]int

func (a acumulado) casos(fuente, tipoSemana string, estado func(clave) string) []modelo.Casos {
	salida := make([]modelo.Casos, 0, len(a))
	for k, v := range a {
		salida = append(salida, modelo.Casos{
			Nivel: k.nivel, Provincia: k.provincia, Canton: k.canton,
			Anio: k.anio, Semana: k.semana, Orden: k.anio*100 + k.semana,
			FechaInicio: semana.Inicio(k.anio, k.semana), Casos: v,
			Fuente: fuente, Prioridad: modelo.Prioridad(fuente), TipoSemana: tipoSemana, Estado: estado(k),
		})
	}
	slices.SortFunc(salida, func(x, y modelo.Casos) int {
		return cmp.Or(cmp.Compare(x.Nivel, y.Nivel), cmp.Compare(x.Provincia, y.Provincia),
			cmp.Compare(x.Canton, y.Canton), cmp.Compare(x.Orden, y.Orden))
	})
	return salida
}

func siempre(estado string) func(clave) string { return func(clave) string { return estado } }
