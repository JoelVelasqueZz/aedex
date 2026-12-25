// datos-service: series reales de dengue, clima y El Niño.
//
//	datos-service                  sirve la API
//	datos-service ingest [fuente]  ingiere una fuente o todas
//	datos-service healthcheck      consulta /salud (para Docker)
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"github.com/redis/go-redis/v9"

	"datos-service/internal/almacen"
	"datos-service/internal/api"
	"datos-service/internal/config"
	"datos-service/internal/descarga"
	"datos-service/internal/eventos"
	"datos-service/internal/ingesta"
)

func main() {
	if len(os.Args) > 1 && os.Args[1] == "healthcheck" {
		puerto := os.Getenv("PORT")
		if puerto == "" {
			puerto = "3000"
		}
		c := http.Client{Timeout: 4 * time.Second}
		r, err := c.Get("http://127.0.0.1:" + puerto + "/salud")
		if err != nil || r.StatusCode != http.StatusOK {
			os.Exit(1)
		}
		return
	}
	if err := correr(os.Args[1:]); err != nil {
		slog.Error("datos-service", "error", err)
		os.Exit(1)
	}
}

func correr(args []string) error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	env, err := config.LeerEntorno()
	if err != nil {
		return err
	}
	provincias, err := config.LeerProvincias(filepath.Join(env.DirConfig, "provincias.yaml"))
	if err != nil {
		return err
	}
	fuentes, err := config.LeerFuentes(filepath.Join(env.DirConfig, "fuentes.yaml"))
	if err != nil {
		return err
	}
	alm, err := almacen.Conectar(env.MongoURI, env.Base)
	if err != nil {
		return err
	}
	defer alm.Cerrar(context.Background())
	if err := alm.Preparar(ctx); err != nil {
		return fmt.Errorf("preparar la base: %w", err)
	}
	if err := alm.Catalogo(ctx, provincias.Lista, fuentes); err != nil {
		return err
	}
	rdb := redis.NewClient(&redis.Options{Addr: env.RedisAddr, Password: env.RedisPassword})
	defer rdb.Close()

	ing := &ingesta.Servicio{
		Almacen:    alm,
		Fuentes:    fuentes,
		Provincias: provincias,
		DirDatos:   env.DirDatos,
		Publicador: eventos.Redis{Cliente: rdb},
		Pausa:      20 * time.Second,
		Descargador: &descarga.Descargador{
			Cliente: &http.Client{Timeout: env.Timeout}, Dir: env.DirCache,
			MaxBytes: env.MaxBytes, Offline: env.Offline, EsperaLimite: 65 * time.Second,
		},
	}

	if len(args) > 0 {
		if args[0] != "ingest" {
			return fmt.Errorf("orden desconocida: %s", args[0])
		}
		pedida := ""
		if len(args) > 1 {
			pedida = args[1]
		}
		claves, err := ing.Claves(pedida)
		if err != nil {
			return err
		}
		_, err = ing.Varias(ctx, claves)
		return err
	}

	a := &api.API{Almacen: alm, Ingesta: ing, Fuentes: fuentes, Provincias: provincias,
		Secreto: []byte(env.JWTSecret), Ahora: time.Now,
		Cache: api.CacheRedis{Cliente: rdb}}
	srv := &http.Server{Addr: ":" + env.Puerto, Handler: a.Rutas(),
		ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 30 * time.Second}
	go func() {
		<-ctx.Done()
		c, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = srv.Shutdown(c)
	}()
	slog.Info("escuchando", "puerto", env.Puerto, "modoSinConexion", env.Offline)
	if err := srv.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}
