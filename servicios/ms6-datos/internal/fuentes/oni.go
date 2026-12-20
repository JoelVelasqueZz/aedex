package fuentes

import (
	"bufio"
	"fmt"
	"io"
	"slices"
	"strconv"
	"strings"

	"datos-service/internal/modelo"
)

var temporadas = []string{"DJF", "JFM", "FMA", "MAM", "AMJ", "MJJ", "JJA", "JAS", "ASO", "SON", "OND", "NDJ"}

// ONI lee el archivo oficial de NOAA (SEAS YR TOTAL ANOM). El mes es el central del trimestre.
func ONI(r io.Reader) (modelo.Lote, error) {
	var lote modelo.Lote
	s := bufio.NewScanner(r)
	for s.Scan() {
		c := strings.Fields(s.Text())
		if len(c) == 0 || c[0] == "SEAS" {
			continue
		}
		if len(c) != 4 {
			return lote, fmt.Errorf("línea inesperada en ONI: %q", s.Text())
		}
		mes := slices.Index(temporadas, c[0]) + 1
		anio, err1 := strconv.Atoi(c[1])
		oni, err2 := strconv.ParseFloat(c[3], 64)
		if mes == 0 || err1 != nil || err2 != nil || oni < -5 || oni > 5 {
			return lote, fmt.Errorf("línea inesperada en ONI: %q", s.Text())
		}
		lote.FilasLeidas++
		lote.Enso = append(lote.Enso, modelo.Enso{Anio: anio, Mes: mes, Temporada: c[0], ONI: oni, Fuente: "NOAA_CPC"})
	}
	return lote, s.Err()
}
