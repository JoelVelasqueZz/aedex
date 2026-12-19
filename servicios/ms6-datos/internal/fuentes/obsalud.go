package fuentes

import (
	"fmt"
	"io"
	"strconv"

	"datos-service/internal/config"
	"datos-service/internal/modelo"
)

// OBSALUD agrega la base del MSP (un registro por notificación) a provincia, cantón y país.
// La unidad notificante, su código, la edad o el sexo no se leen.
//
// La base es la lista completa de notificaciones de su periodo, así que una
// provincia sin filas en una semana cubierta tuvo cero casos notificados.
func OBSALUD(r io.Reader, provincias config.Provincias) (modelo.Lote, error) {
	suma, semanas, desconocidas := acumulado{}, map[[2]int]bool{}, map[string]int{}
	columnas := []string{"Año", "Semana", "Provincia", "Canton", "Total_casos"}
	n, err := leerCSV(r, columnas, func(v func(string) string) error {
		anio, err1 := strconv.Atoi(v("Año"))
		sem, err2 := strconv.Atoi(v("Semana"))
		total, err3 := strconv.Atoi(v("Total_casos"))
		if err1 != nil || err2 != nil || err3 != nil || sem < 1 || sem > 53 || total < 0 {
			return fmt.Errorf("año, semana o casos no válidos")
		}
		semanas[[2]int{anio, sem}] = true
		suma[clave{nivel: modelo.Nacional, anio: anio, semana: sem}] += total
		codigo, ok := provincias.Codigo(v("Provincia"))
		if !ok {
			desconocidas[v("Provincia")] += total
			return nil
		}
		suma[clave{nivel: modelo.Provincia, provincia: codigo, anio: anio, semana: sem}] += total
		if c := config.Normaliza(v("Canton")); c != "" {
			suma[clave{nivel: modelo.Canton, provincia: codigo, canton: c, anio: anio, semana: sem}] += total
		}
		return nil
	})
	for s := range semanas {
		for _, p := range provincias.Lista {
			suma[clave{nivel: modelo.Provincia, provincia: p.Codigo, anio: s[0], semana: s[1]}] += 0
		}
	}
	lote := modelo.Lote{FilasLeidas: n, Casos: suma.casos(modelo.FuenteOBSALUD, "NOTIFICACION", siempre(modelo.OK))}
	for p, c := range desconocidas {
		lote.Advertencias = append(lote.Advertencias, fmt.Sprintf("%q: %d casos solo en el total nacional", p, c))
	}
	return lote, err
}
