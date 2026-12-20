package fuentes

import (
	"archive/zip"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"datos-service/internal/config"
	"datos-service/internal/modelo"
)

var provincias = config.NuevasProvincias([]config.Provincia{
	{Codigo: "EL_ORO", Nombre: "El Oro"},
	{Codigo: "CANAR", Nombre: "Cañar", Alias: []string{"CA?AR"}},
	{Codigo: "ZAMORA_CHINCHIPE", Nombre: "Zamora Chinchipe", Alias: []string{"ZAMORA CHINCIPE"}},
})

func buscar(casos []modelo.Casos, nivel, provincia string, anio, semana int) (modelo.Casos, bool) {
	for _, c := range casos {
		if c.Nivel == nivel && c.Provincia == provincia && c.Canton == "" && c.Anio == anio && c.Semana == semana {
			return c, true
		}
	}
	return modelo.Casos{}, false
}

func TestOpenDengueSoloEcuadorSemanalYSinInventarCeros(t *testing.T) {
	ruta := filepath.Join(t.TempDir(), "x.zip")
	f, _ := os.Create(ruta)
	z := zip.NewWriter(f)
	w, _ := z.Create("../../x.csv")
	w.Write([]byte("adm_0_name,adm_1_name,calendar_start_date,dengue_total,S_res,T_res\n" +
		"ECUADOR,EL ORO,2018-12-30,1,Admin1,Week\n" +
		"ECUADOR,ZAMORA CHINCIPE,2019-01-20,3,Admin1,Week\n" +
		"ECUADOR,NA,2018-12-30,9,Admin0,Week\n" +
		"PERU,EL ORO,2018-12-30,50,Admin1,Week\n" +
		"ECUADOR,EL ORO,2019-01-01,70,Admin1,Year\n"))
	z.Close()
	f.Close()
	l, err := OpenDengue(ruta, modelo.Provincia, provincias)
	if err != nil {
		t.Fatal(err)
	}
	if len(l.Casos) != 2 {
		t.Fatalf("solo dos semanas con dato, sin rellenar huecos: %+v", l.Casos)
	}
	if c, ok := buscar(l.Casos, modelo.Provincia, "EL_ORO", 2019, 1); !ok || c.Casos != 1 {
		t.Errorf("El Oro 2019-01: %+v", l.Casos)
	}
	if _, ok := buscar(l.Casos, modelo.Provincia, "ZAMORA_CHINCHIPE", 2019, 4); !ok {
		t.Errorf("el alias con errata debe reconocerse: %+v", l.Casos)
	}
}

func TestOBSALUDAgregaYRellenaCerosDeSuPeriodo(t *testing.T) {
	csv := "Año,Semana,Unidad operativa,Provincia,Canton,Total_casos\n" +
		"2024,1,HOSPITAL X,EL ORO,MACHALA,3\n" +
		"2024,1,CENTRO Y,EL ORO,PASAJE,2\n" +
		"2024,2,HOSPITAL X,CA?AR,AZOGUES,1\n" +
		"2024,2,HOSPITAL X,ZONA NO DELIMITADA,,4\n"
	l, err := OBSALUD(strings.NewReader(csv), provincias)
	if err != nil {
		t.Fatal(err)
	}
	esperado := []struct {
		nivel, provincia string
		semana, casos    int
	}{
		{modelo.Provincia, "EL_ORO", 1, 5}, {modelo.Provincia, "EL_ORO", 2, 0},
		{modelo.Provincia, "CANAR", 2, 1}, {modelo.Nacional, "", 2, 5},
	}
	for _, e := range esperado {
		c, ok := buscar(l.Casos, e.nivel, e.provincia, 2024, e.semana)
		if !ok || c.Casos != e.casos {
			t.Errorf("%s %s semana %d: %+v ok=%v", e.nivel, e.provincia, e.semana, c, ok)
		}
	}
	if len(l.Advertencias) != 1 {
		t.Errorf("debe avisar de la zona no delimitada: %v", l.Advertencias)
	}
}

func TestGacetasConservaEstados(t *testing.T) {
	csv := "provincia,anio,semana,casos,estado,nota\n" +
		"EL ORO,2026,44,10,OK,\n" +
		"EL ORO,2026,45,12,PRELIMINAR,\n" +
		"CANAR,2026,45,1,REVISION_MANUAL,no cuadra\n"
	l, err := Gacetas(strings.NewReader(csv), provincias)
	if err != nil {
		t.Fatal(err)
	}
	if c, _ := buscar(l.Casos, modelo.Provincia, "EL_ORO", 2026, 45); c.Estado != modelo.Preliminar {
		t.Errorf("preliminar: %+v", c)
	}
	if c, _ := buscar(l.Casos, modelo.Nacional, "", 2026, 45); c.Casos != 13 || c.Estado == modelo.OK {
		t.Errorf("nacional: %+v", c)
	}
	if len(l.Advertencias) != 1 {
		t.Errorf("una fila en revisión: %v", l.Advertencias)
	}
}

func TestONI(t *testing.T) {
	l, err := ONI(strings.NewReader(" SEAS  YR   TOTAL   ANOM\n  DJF 1950  25.01  -1.32\n  SON 2026  29.44   2.73\n"))
	if err != nil || len(l.Enso) != 2 || l.Enso[0].Mes != 1 || l.Enso[1].Mes != 10 || l.Enso[1].ONI != 2.73 {
		t.Fatalf("%v %+v", err, l.Enso)
	}
	if _, err := ONI(strings.NewReader("<html>error</html>\n")); err == nil {
		t.Fatal("una página de error no puede entrar como dato")
	}
}

func TestOpenMeteoSoloSemanasCompletas(t *testing.T) {
	dias, dos := []string{}, []string{}
	for _, d := range []string{"2024-12-29", "2024-12-30", "2024-12-31", "2025-01-01", "2025-01-02", "2025-01-03", "2025-01-04", "2025-01-05"} {
		dias, dos = append(dias, `"`+d+`"`), append(dos, "2")
	}
	v := "[" + strings.Join(dos, ",") + "]"
	json := `{"daily":{"time":[` + strings.Join(dias, ",") + `],"precipitation_sum":` + v + `,"temperature_2m_mean":` + v +
		`,"temperature_2m_min":` + v + `,"temperature_2m_max":` + v + `,"relative_humidity_2m_mean":` + v + `}}`
	l, err := OpenMeteo(strings.NewReader(json), "EL_ORO")
	if err != nil {
		t.Fatal(err)
	}
	// El 5 de enero es domingo: abre una semana incompleta que no entra
	if len(l.Clima) != 1 || l.Clima[0].Anio != 2025 || l.Clima[0].Semana != 1 || l.Clima[0].LluviaMM != 14 ||
		l.Clima[0].DiasLluvia != 7 || l.Clima[0].TempMedia != 2 {
		t.Fatalf("%+v", l.Clima)
	}
}
