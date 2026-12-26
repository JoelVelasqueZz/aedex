package api

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/redis/go-redis/v9"
	"go.mongodb.org/mongo-driver/v2/bson"

	"datos-service/internal/almacen"
	"datos-service/internal/config"
	"datos-service/internal/modelo"
	"datos-service/internal/semana"
)

func filaPublica(anio, sem, casos int, estado string) modelo.Casos {
	return modelo.Casos{Nivel: modelo.Provincia, Provincia: "EL_ORO", Anio: anio, Semana: sem, Orden: anio*100 + sem,
		FechaInicio: semana.Inicio(anio, sem), Casos: casos, Fuente: modelo.FuenteGaceta,
		Prioridad: modelo.Prioridad(modelo.FuenteGaceta), TipoSemana: "prueba", Estado: estado}
}

func TestTendenciaPublica(t *testing.T) {
	ctx := context.Background()
	alm, err := almacen.Conectar("mongodb://"+contenedor(t, "mongo:8", "27017/tcp")+"/?directConnection=true", "publico")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { alm.Cerrar(context.Background()) })
	if err := alm.Preparar(ctx); err != nil {
		t.Fatal(err)
	}
	rdb := redis.NewClient(&redis.Options{Addr: contenedor(t, "redis:7-alpine", "6379/tcp")})
	t.Cleanup(func() { rdb.Close() })

	filas := []modelo.Casos{}
	for s := 10; s <= 47; s++ {
		casos, estado := 10, modelo.OK
		if s >= 42 {
			casos = 20
		}
		if s >= 46 {
			casos, estado = 999, modelo.Preliminar
		}
		filas = append(filas, filaPublica(2026, s, casos, estado))
	}
	// Ni otra provincia ni un cantón deben asomar
	otra := filaPublica(2026, 45, 7777, modelo.OK)
	otra.Provincia = "GUAYAS"
	canton := filaPublica(2026, 45, 8888, modelo.OK)
	canton.Nivel, canton.Canton = "CANTON", "MACHALA"
	if _, _, err := alm.Guardar(ctx, modelo.Lote{Casos: append(filas, otra, canton)}, bson.NewObjectID()); err != nil {
		t.Fatal(err)
	}

	ahora := semana.Inicio(2026, 49)
	a := &API{Almacen: alm, Secreto: secreto, Cache: CacheRedis{Cliente: rdb}, Ahora: func() time.Time { return ahora },
		Fuentes: map[string]config.Fuente{"gacetas_msp": {Atribucion: "MSP"}}}
	h := a.Rutas()

	codigo, cuerpo := pedir(t, h, "GET", "/api/publico/tendencia?provincia=GUAYAS", "", "")
	var x Tendencia
	if err := json.Unmarshal([]byte(cuerpo), &x); err != nil || codigo != 200 {
		t.Fatalf("%d %s", codigo, cuerpo)
	}
	if len(x.Semanas) != 26 || x.Semanas[0].Semana != "2026-22" || x.Semanas[25].Semana != "2026-47" {
		t.Errorf("semanas: %+v", x.Semanas)
	}
	if x.Semanas[23].Preliminar || !x.Semanas[24].Preliminar {
		t.Errorf("preliminares: %+v", x.Semanas[23:])
	}
	// Las preliminares no entran en la comparación
	if c := x.Comparacion; c == nil || c.Actual != 80 || c.Anterior != 40 || c.Porcentaje != 100 {
		t.Errorf("comparación: %+v", x.Comparacion)
	}
	if x.Origen != "REAL" || x.FechaCorte == nil || *x.FechaCorte != "2026-11-28" || len(x.Fuentes) != 1 || x.Fuentes[0] != "MSP" {
		t.Errorf("%s", cuerpo)
	}
	if strings.Contains(cuerpo, "7777") || strings.Contains(cuerpo, "8888") {
		t.Error("salieron datos de otro lugar")
	}

	// Redis: queda con vencimiento, se sirve de ahí y un valor dañado se rehace
	if ttl := rdb.TTL(ctx, claveTendencia).Val(); ttl <= 0 || ttl > ttlTendencia {
		t.Errorf("ttl: %v", ttl)
	}
	rdb.Set(ctx, claveTendencia, `{"de":"redis"}`, time.Minute)
	if _, c := pedir(t, h, "GET", "/api/publico/tendencia", "", ""); c != `{"de":"redis"}` {
		t.Errorf("no usó la caché: %s", c)
	}
	rdb.Set(ctx, claveTendencia, `{roto`, time.Minute)
	if _, c := pedir(t, h, "GET", "/api/publico/tendencia", "", ""); c != cuerpo {
		t.Errorf("valor dañado: %s", c)
	}

	// Sin Redis, o sin caché configurada, responde lo mismo desde MongoDB
	caido := redis.NewClient(&redis.Options{Addr: "127.0.0.1:1", MaxRetries: -1})
	defer caido.Close()
	for _, c := range []Cache{CacheRedis{Cliente: caido}, nil} {
		a.Cache = c
		if codigo, otro := pedir(t, h, "GET", "/api/publico/tendencia", "", ""); codigo != 200 || otro != cuerpo {
			t.Errorf("sin Redis: %d %s", codigo, otro)
		}
	}

	// Lo demás sigue cerrado
	for ruta, espera := range map[string]int{"/api/datos/series?provincia=EL_ORO": 401, "/api/publico/series": 404} {
		if codigo, _ := pedir(t, h, "GET", ruta, "", ""); codigo != espera {
			t.Errorf("%s: %d", ruta, codigo)
		}
	}
	if codigo, _ := pedir(t, h, "POST", "/api/publico/tendencia", "", "{}"); codigo != 405 {
		t.Errorf("POST: %d", codigo)
	}

	// Con datos viejos no dice si suben o bajan
	ahora = semana.Inicio(2027, 8)
	if _, c := pedir(t, h, "GET", "/api/publico/tendencia", "", ""); !strings.Contains(c, `"comparacion":null`) {
		t.Errorf("datos viejos: %s", c)
	}
}

func TestTendenciaSinDatos(t *testing.T) {
	a := &API{Ahora: time.Now}
	b, err := json.Marshal(a.crearTendencia(nil))
	if err != nil || string(b) != `{"origen":"REAL","provincia":"EL_ORO","semanas":[],"comparacion":null,"fechaCorte":null,"fuentes":[]}` {
		t.Errorf("%v %s", err, b)
	}
}
