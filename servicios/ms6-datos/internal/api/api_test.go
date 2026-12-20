// Prueba de integración: MongoDB y Redis reales en contenedores, fuentes de ejemplo.
package api

import (
	"context"
	"encoding/json"
	"maps"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/redis/go-redis/v9"
	"github.com/testcontainers/testcontainers-go"
	"github.com/testcontainers/testcontainers-go/wait"
	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"

	"datos-service/internal/almacen"
	"datos-service/internal/config"
	"datos-service/internal/descarga"
	"datos-service/internal/eventos"
	"datos-service/internal/ingesta"
	"datos-service/internal/modelo"
	"datos-service/internal/semana"
)

var secreto = []byte("secreto-solo-para-pruebas-de-32-bytes!!")

func contenedor(t *testing.T, imagen, puerto string) string {
	t.Helper()
	ctx := context.Background()
	c, err := testcontainers.GenericContainer(ctx, testcontainers.GenericContainerRequest{
		ContainerRequest: testcontainers.ContainerRequest{Image: imagen, ExposedPorts: []string{puerto},
			WaitingFor: wait.ForListeningPort(puerto).WithStartupTimeout(2 * time.Minute)},
		Started: true,
	})
	testcontainers.CleanupContainer(t, c)
	if err != nil {
		t.Fatal(err)
	}
	dir, err := c.PortEndpoint(ctx, puerto, "")
	if err != nil {
		t.Fatal(err)
	}
	return dir
}

func token(rol string, caduca time.Duration) string {
	s, _ := jwt.NewWithClaims(jwt.SigningMethodHS256,
		jwt.MapClaims{"sub": "x", "rol": rol, "exp": time.Now().Add(caduca).Unix()}).SignedString(secreto)
	return s
}

func pedir(t *testing.T, h http.Handler, metodo, ruta, tk, cuerpo string) (int, string) {
	t.Helper()
	r := httptest.NewRequest(metodo, ruta, strings.NewReader(cuerpo))
	if tk != "" {
		r.Header.Set("Authorization", "Bearer "+tk)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w.Code, w.Body.String()
}

func TestIngestaIdempotenteEventoYRoles(t *testing.T) {
	ctx := context.Background()
	uri := "mongodb://" + contenedor(t, "mongo:8", "27017/tcp") + "/?directConnection=true"
	rdb := redis.NewClient(&redis.Options{Addr: contenedor(t, "redis:7-alpine", "6379/tcp")})
	t.Cleanup(func() { rdb.Close() })

	alm, err := almacen.Conectar(uri, "prueba")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { alm.Cerrar(context.Background()) })
	provincias := config.NuevasProvincias([]config.Provincia{
		{Codigo: "EL_ORO", Nombre: "El Oro", Poblacion: 100000},
		{Codigo: "GUAYAS", Nombre: "Guayas", Poblacion: 1000000},
	})
	fuentes := map[string]config.Fuente{
		"gacetas_msp": {Clave: "gacetas_msp", Archivo: "g.csv", Descargado: "2026-12-19", URL: "http://x", Licencia: "l", Atribucion: "MSP"},
	}
	for i := 0; i < 2; i++ { // preparar dos veces no falla
		if err := alm.Preparar(ctx); err != nil {
			t.Fatal(err)
		}
	}
	if err := alm.Catalogo(ctx, provincias.Lista, fuentes); err != nil {
		t.Fatal(err)
	}

	dir := t.TempDir()
	csv := "provincia,anio,semana,casos,estado,nota\n"
	for _, s := range []string{"36,10", "37,10", "38,10", "39,10", "40,20", "41,20", "42,20", "43,20"} {
		sem, casos, _ := strings.Cut(s, ",")
		csv += "EL ORO,2026," + sem + "," + casos + ",OK,\n" + "GUAYAS,2026," + sem + "," + casos + ",OK,\n"
	}
	csv += "EL ORO,2026,44,999,PRELIMINAR,\n"
	if err := os.WriteFile(filepath.Join(dir, "g.csv"), []byte(csv), 0o600); err != nil {
		t.Fatal(err)
	}
	ing := &ingesta.Servicio{Almacen: alm, Fuentes: fuentes, Provincias: provincias, DirDatos: dir,
		Publicador: eventos.Redis{Cliente: rdb}, Descargador: &descarga.Descargador{Dir: dir}}

	primera, err := ing.Una(ctx, "gacetas_msp")
	if err != nil || primera.Insertadas != 26 || primera.Resultado != "OK" {
		t.Fatalf("primera: %v %+v", err, primera)
	}
	segunda, err := ing.Una(ctx, "gacetas_msp")
	if err != nil || segunda.Insertadas != 0 || segunda.Actualizadas != 0 || segunda.Resultado != "SIN_CAMBIOS" {
		t.Fatalf("la segunda no debe cambiar nada: %v %+v", err, segunda)
	}
	mensajes, err := rdb.XRange(ctx, eventos.Stream, "-", "+").Result()
	if err != nil || len(mensajes) != 1 {
		t.Fatalf("un solo evento: %v %v", err, mensajes)
	}
	v := mensajes[0].Values
	if v["tipo"] != "datos.updated" || v["provincias"] != "EL_ORO,GUAYAS" || v["desde"] != "2026-36" || v["hasta"] != "2026-44" {
		t.Fatalf("evento: %v", v)
	}

	// Una corrección de la fuente retira las filas que ya no trae
	recortado := strings.Replace(csv, "EL ORO,2026,44,999,PRELIMINAR,\n", "", 1)
	if err := os.WriteFile(filepath.Join(dir, "g.csv"), []byte(recortado), 0o600); err != nil {
		t.Fatal(err)
	}
	tercera, err := ing.Una(ctx, "gacetas_msp")
	// La fila provincial y la nacional de esa semana
	if err != nil || tercera.Eliminadas != 2 || tercera.Resultado != "OK" {
		t.Fatalf("debía retirar la semana 44: %v %+v", err, tercera)
	}

	// El validador rechaza un documento mal formado
	c, err := mongo.Connect(options.Client().ApplyURI(uri))
	if err != nil {
		t.Fatal(err)
	}
	defer c.Disconnect(ctx)
	if _, err := c.Database("prueba").Collection(almacen.Casos).InsertOne(ctx, bson.M{"casos": -1}); err == nil {
		t.Fatal("el $jsonSchema debe rechazarlo")
	}

	// Ranking: sin la semana preliminar y ordenado por tasa
	semanas, puestos, err := alm.Ranking(ctx, 4)
	if err != nil || len(semanas) != 4 || semanas[3] != 202643 {
		t.Fatalf("%v %v", err, semanas)
	}
	if puestos[0].Provincia != "EL_ORO" || puestos[0].Casos != 80 || puestos[0].Tasa != 80 || puestos[1].Tasa != 8 {
		t.Fatalf("%+v", puestos)
	}

	ahora := semana.Inicio(2026, 48)
	h := (&API{Almacen: alm, Ingesta: ing, Fuentes: fuentes, Provincias: provincias, Secreto: secreto,
		Ahora: func() time.Time { return ahora }}).Rutas()

	sinFirma, _ := jwt.NewWithClaims(jwt.SigningMethodNone,
		jwt.MapClaims{"rol": "ADMIN", "exp": time.Now().Add(time.Hour).Unix()}).SignedString(jwt.UnsafeAllowNoneSignatureType)
	accesos := []struct {
		metodo, ruta, token, cuerpo string
		codigo                      int
	}{
		{"GET", "/salud", "", "", 200},
		{"GET", "/api/datos/series?provincia=EL_ORO", "", "", 401},
		{"GET", "/api/datos/series?provincia=EL_ORO", sinFirma, "", 401},
		{"GET", "/api/datos/series?provincia=EL_ORO", token("ADMIN", -time.Minute), "", 401},
		{"GET", "/api/datos/series?provincia=EL_ORO", token("CIUDADANO", time.Hour), "", 403},
		{"GET", "/api/datos/series?provincia=EL_ORO", token("TECNICO", time.Hour), "", 403},
		{"GET", "/api/datos/series?provincia=EL_ORO", token("SERVICIO", time.Hour), "", 200},
		{"GET", "/api/datos/series?provincia=MARTE", token("ADMIN", time.Hour), "", 400},
		{"GET", "/api/datos/series?provincia=EL_ORO&desde=ayer", token("ADMIN", time.Hour), "", 400},
		{"GET", "/api/datos/situacion", token("CIUDADANO", time.Hour), "", 403},
		{"GET", "/api/datos/situacion/ciudadano", token("CIUDADANO", time.Hour), "", 200},
		{"POST", "/api/datos/ingestas", token("SUPERVISOR", time.Hour), "{}", 403},
		{"POST", "/api/datos/ingestas", token("SERVICIO", time.Hour), "{}", 403},
		{"POST", "/api/datos/ingestas", token("ADMIN", time.Hour), `{"url":"http://malo"}`, 400},
		{"POST", "/api/datos/ingestas", token("ADMIN", time.Hour), `{"fuente":"http://malo"}`, 400},
	}
	for _, x := range accesos {
		if codigo, cuerpo := pedir(t, h, x.metodo, x.ruta, x.token, x.cuerpo); codigo != x.codigo {
			t.Errorf("%s %s: %d, se esperaba %d (%s)", x.metodo, x.ruta, codigo, x.codigo, cuerpo)
		}
	}

	_, cuerpo := pedir(t, h, "GET", "/api/datos/situacion/ciudadano", token("CIUDADANO", time.Hour), "")
	var tarjeta Tarjeta
	if err := json.Unmarshal([]byte(cuerpo), &tarjeta); err != nil || tarjeta.Tendencia != "SUBE" {
		t.Errorf("tarjeta: %s", cuerpo)
	}

	codigo, cuerpo := pedir(t, h, "GET", "/api/datos/situacion", token("ADMIN", time.Hour), "")
	if codigo != 200 || !strings.Contains(cuerpo, `"preliminar":true`) || !strings.Contains(cuerpo, `"variacionAnual":null`) {
		t.Errorf("sin año anterior no hay variación: %d %s", codigo, cuerpo)
	}
}

func TestTarjetaSinDatosRecientes(t *testing.T) {
	serie := []modelo.Casos{}
	for s := 1; s <= 8; s++ {
		serie = append(serie, modelo.Casos{Anio: 2025, Semana: s, Orden: 202500 + s, Casos: 5, Estado: modelo.OK,
			FechaInicio: semana.Inicio(2025, s)})
	}
	if x := CrearTarjeta(serie, semana.Inicio(2025, 10)); x.Tendencia != "ESTABLE" {
		t.Errorf("%+v", x)
	}
	if x := CrearTarjeta(serie, semana.Inicio(2026, 1)); x.Tendencia != "SIN_DATOS" {
		t.Errorf("datos viejos: %+v", x)
	}
}

// Retirar solo puede borrar filas de la fuente y el nivel que trae el lote.
func TestRetirarNoTocaOtrasFuentes(t *testing.T) {
	ctx := context.Background()
	alm, err := almacen.Conectar("mongodb://"+contenedor(t, "mongo:8", "27017/tcp")+"/?directConnection=true", "retiro")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { alm.Cerrar(context.Background()) })
	if err := alm.Preparar(ctx); err != nil {
		t.Fatal(err)
	}

	fila := func(fuente, nivel, provincia string, sem int) modelo.Casos {
		return modelo.Casos{Nivel: nivel, Provincia: provincia, Anio: 2025, Semana: sem, Orden: 202500 + sem,
			FechaInicio: semana.Inicio(2025, sem), Casos: 5, Fuente: fuente, Prioridad: modelo.Prioridad(fuente),
			TipoSemana: "prueba", Estado: modelo.OK}
	}
	var todo []modelo.Casos
	for _, sem := range []int{1, 2} { // las mismas semanas en todas las fuentes
		todo = append(todo,
			fila(modelo.FuenteOBSALUD, modelo.Provincia, "EL_ORO", sem),
			fila(modelo.FuenteOBSALUD, modelo.Nacional, "", sem),
			fila(modelo.FuenteGaceta, modelo.Provincia, "EL_ORO", sem),
			fila(modelo.FuenteOpenDengue, modelo.Provincia, "EL_ORO", sem),
			fila(modelo.FuenteOpenDengue, modelo.Nacional, "", sem))
	}
	if n, _, err := alm.Guardar(ctx, modelo.Lote{Casos: todo}, bson.NewObjectID()); err != nil || n != 10 {
		t.Fatalf("%v %d", err, n)
	}
	cuenta := func() map[string]int {
		r := map[string]int{}
		for _, nivel := range []string{modelo.Provincia, modelo.Nacional} {
			provincia := "EL_ORO"
			if nivel == modelo.Nacional {
				provincia = ""
			}
			filas, err := alm.Serie(ctx, nivel, provincia, 202501, 202552)
			if err != nil {
				t.Fatal(err)
			}
			for _, f := range filas {
				r[f.Fuente+" "+f.Nivel]++
			}
		}
		return r
	}

	// Un lote provincial de OpenDengue y otro de la gaceta que ya no traen la semana 2
	for _, c := range []struct{ fuente, clave string }{
		{modelo.FuenteOpenDengue, "OPENDENGUE PROVINCIA"}, {modelo.FuenteGaceta, "GACETA_MSP PROVINCIA"},
	} {
		antes := cuenta()
		n, err := alm.Retirar(ctx, []modelo.Casos{fila(c.fuente, modelo.Provincia, "EL_ORO", 1)})
		if err != nil || n != 1 {
			t.Fatalf("%s: %v, borradas %d", c.fuente, err, n)
		}
		antes[c.clave]--
		if despues := cuenta(); !maps.Equal(antes, despues) {
			t.Fatalf("%s borró de más: %v, se esperaba %v", c.fuente, despues, antes)
		}
	}
	if n, err := alm.Retirar(ctx, nil); err != nil || n != 0 {
		t.Fatalf("un lote vacío no borra: %v %d", err, n)
	}
}
