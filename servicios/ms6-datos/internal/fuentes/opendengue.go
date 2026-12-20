package fuentes

import (
	"archive/zip"
	"fmt"
	"io"
	"strconv"
	"strings"
	"time"

	"datos-service/internal/config"
	"datos-service/internal/modelo"
	"datos-service/internal/semana"
)

// Límite del CSV descomprimido: el archivo es externo y no confiable
const maxDescomprimido = 1 << 30

// OpenDengue lee las filas semanales de Ecuador. nivel: modelo.Nacional o modelo.Provincia.
func OpenDengue(rutaZip, nivel string, provincias config.Provincias) (modelo.Lote, error) {
	z, err := zip.OpenReader(rutaZip)
	if err != nil {
		return modelo.Lote{}, err
	}
	defer z.Close()
	for _, f := range z.File {
		// Solo se lee en memoria; nunca se escriben rutas que vengan del zip
		if !strings.HasSuffix(f.Name, ".csv") {
			continue
		}
		r, err := f.Open()
		if err != nil {
			return modelo.Lote{}, err
		}
		defer r.Close()
		return openDengueCSV(io.LimitReader(r, maxDescomprimido), nivel, provincias)
	}
	return modelo.Lote{}, fmt.Errorf("el zip no contiene un CSV")
}

func openDengueCSV(r io.Reader, nivel string, provincias config.Provincias) (modelo.Lote, error) {
	resolucion := "Admin0"
	if nivel == modelo.Provincia {
		resolucion = "Admin1"
	}
	suma, desconocidas := acumulado{}, map[string]bool{}
	columnas := []string{"adm_0_name", "adm_1_name", "calendar_start_date", "dengue_total", "S_res", "T_res"}
	n, err := leerCSV(r, columnas, func(v func(string) string) error {
		if !strings.EqualFold(v("adm_0_name"), "ECUADOR") || v("S_res") != resolucion || v("T_res") != "Week" {
			return nil
		}
		total, err := strconv.Atoi(v("dengue_total"))
		if err != nil {
			return nil // sin dato
		}
		fecha, err := time.Parse("2006-01-02", v("calendar_start_date"))
		if err != nil {
			return err
		}
		k := clave{nivel: nivel}
		k.anio, k.semana = semana.DeFecha(fecha)
		if nivel == modelo.Provincia {
			codigo, ok := provincias.Codigo(v("adm_1_name"))
			if !ok {
				desconocidas[v("adm_1_name")] = true
				return nil
			}
			k.provincia = codigo
		}
		suma[k] += total
		return nil
	})
	lote := modelo.Lote{FilasLeidas: n, Casos: suma.casos(modelo.FuenteOpenDengue, "DESCONOCIDA", siempre(modelo.OK))}
	for p := range desconocidas {
		lote.Advertencias = append(lote.Advertencias, "provincia sin configurar: "+p)
	}
	return lote, err
}
