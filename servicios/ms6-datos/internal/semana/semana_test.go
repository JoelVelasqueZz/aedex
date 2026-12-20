package semana

import (
	"testing"
	"time"
)

func fecha(s string) time.Time {
	t, err := time.Parse("2006-01-02", s)
	if err != nil {
		panic(err)
	}
	return t
}

func TestDeFecha(t *testing.T) {
	casos := []struct {
		dia       string
		anio, num int
	}{
		{"2018-12-30", 2019, 1}, // primera fila de El Oro 2019 en OpenDengue
		{"2019-01-05", 2019, 1},
		{"2019-01-06", 2019, 2},
		{"2025-12-28", 2025, 53},
		{"2026-01-04", 2026, 1},
		{"2026-11-29", 2026, 48},
	}
	for _, c := range casos {
		a, s := DeFecha(fecha(c.dia))
		if a != c.anio || s != c.num {
			t.Errorf("%s: %d-%d, se esperaba %d-%d", c.dia, a, s, c.anio, c.num)
		}
	}
}

func TestInicioEsDomingoYRevierte(t *testing.T) {
	for anio := 2013; anio <= 2026; anio++ {
		for _, s := range []int{1, 20, 52} {
			d := Inicio(anio, s)
			a, n := DeFecha(d)
			if d.Weekday() != time.Sunday || a != anio || n != s {
				t.Errorf("%d-%d: %s -> %d-%d", anio, s, d.Format("2006-01-02"), a, n)
			}
		}
	}
}
