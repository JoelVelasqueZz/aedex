package descarga

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestLimiteCacheYSinConexion(t *testing.T) {
	pedidos := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		pedidos++
		if pedidos == 1 {
			w.WriteHeader(http.StatusTooManyRequests)
			return
		}
		w.Write([]byte("hola"))
	}))
	defer srv.Close()
	d := &Descargador{Cliente: srv.Client(), Dir: t.TempDir(), MaxBytes: 4, EsperaLimite: time.Millisecond}
	ctx := context.Background()

	a, err := d.Obtener(ctx, "a.txt", srv.URL, "")
	if err != nil || a.DeCache || pedidos != 2 {
		t.Fatalf("debía reintentar tras el 429: %v %+v %d", err, a, pedidos)
	}
	if _, err := d.Obtener(ctx, "b.txt", srv.URL, "0000"); err == nil {
		t.Fatal("un sha distinto debe fallar")
	}
	d.MaxBytes = 3
	if _, err := d.Obtener(ctx, "c.txt", srv.URL, ""); err == nil {
		t.Fatal("debía superar el límite")
	}
	srv.Close()
	d.Offline = true
	b, err := d.Obtener(ctx, "a.txt", srv.URL, a.SHA256)
	if err != nil || !b.DeCache {
		t.Fatalf("sin conexión debe leer la caché: %v", err)
	}
	if _, err := d.Obtener(ctx, "nada.txt", srv.URL, ""); !errors.Is(err, ErrSinCache) {
		t.Fatalf("sin copia debe avisar: %v", err)
	}
}
