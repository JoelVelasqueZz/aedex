package fuentes

import (
	"fmt"
	"io"
	"strconv"

	"datos-service/internal/config"
	"datos-service/internal/modelo"
)

// Gacetas lee el CSV curado que genera extraccion/extraer.py. El total nacional es la
// suma de las provincias publicadas en la gaceta.
func Gacetas(r io.Reader, provincias config.Provincias) (modelo.Lote, error) {
	suma, estados, desconocidas := acumulado{}, map[clave]string{}, map[string]bool{}
	var revisar []string
	columnas := []string{"provincia", "anio", "semana", "casos", "estado", "nota"}
	n, err := leerCSV(r, columnas, func(v func(string) string) error {
		anio, err1 := strconv.Atoi(v("anio"))
		sem, err2 := strconv.Atoi(v("semana"))
		total, err3 := strconv.Atoi(v("casos"))
		if err1 != nil || err2 != nil || err3 != nil || sem < 1 || sem > 53 || total < 0 {
			return fmt.Errorf("año, semana o casos no válidos")
		}
		estado := v("estado")
		if estado != modelo.OK && estado != modelo.Preliminar && estado != modelo.RevisionManual {
			return fmt.Errorf("estado desconocido %q", estado)
		}
		codigo, ok := provincias.Codigo(v("provincia"))
		if !ok {
			desconocidas[v("provincia")] = true
			return nil
		}
		k := clave{nivel: modelo.Provincia, provincia: codigo, anio: anio, semana: sem}
		suma[k] += total
		estados[k] = estado
		nac := clave{nivel: modelo.Nacional, anio: anio, semana: sem}
		suma[nac] += total
		if estados[nac] == "" || estado != modelo.OK {
			estados[nac] = estado
		}
		if estado == modelo.RevisionManual {
			revisar = append(revisar, fmt.Sprintf("%s %d-%02d: %s", codigo, anio, sem, v("nota")))
		}
		return nil
	})
	lote := modelo.Lote{
		FilasLeidas:  n,
		Casos:        suma.casos(modelo.FuenteGaceta, "INICIO_SINTOMAS", func(k clave) string { return estados[k] }),
		Advertencias: revisar,
	}
	for p := range desconocidas {
		lote.Advertencias = append(lote.Advertencias, "provincia sin configurar: "+p)
	}
	return lote, err
}
