// Package descarga baja archivos de las URL configuradas, con límites, y los deja en caché.
package descarga

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"time"
)

type Descargador struct {
	Cliente  *http.Client
	Dir      string
	MaxBytes int64
	Offline  bool
	// Pausa entre reintentos cuando el servidor responde 429
	EsperaLimite time.Duration
}

type Archivo struct {
	Ruta         string
	SHA256       string
	DescargadoEn time.Time
	DeCache      bool
}

var ErrSinCache = errors.New("modo sin conexión: no hay copia en la caché")

// Obtener baja url a la caché con el nombre dado. Si sha no es vacío, debe coincidir.
// En modo sin conexión solo lee la caché.
func (d *Descargador) Obtener(ctx context.Context, nombre, url, sha string) (Archivo, error) {
	destino := filepath.Join(d.Dir, filepath.Base(nombre))
	if d.Offline {
		return d.deCache(destino, sha)
	}
	// Una versión fijada que ya está en caché no se vuelve a bajar
	if sha != "" {
		if a, err := d.deCache(destino, sha); err == nil {
			return a, nil
		}
	}
	if err := os.MkdirAll(d.Dir, 0o750); err != nil {
		return Archivo{}, err
	}
	for intento := 1; ; intento++ {
		a, limitado, err := d.bajar(ctx, destino, url, sha)
		if !limitado || intento == 4 {
			return a, err
		}
		select {
		case <-ctx.Done():
			return Archivo{}, ctx.Err()
		case <-time.After(d.EsperaLimite):
		}
	}
}

// Reciente devuelve la copia en caché si se bajó hace menos de la edad dada.
func (d *Descargador) Reciente(nombre string, edad time.Duration) (Archivo, bool) {
	a, err := d.deCache(filepath.Join(d.Dir, filepath.Base(nombre)), "")
	return a, err == nil && time.Since(a.DescargadoEn) < edad
}

func (d *Descargador) bajar(ctx context.Context, destino, url, sha string) (Archivo, bool, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return Archivo{}, false, err
	}
	req.Header.Set("User-Agent", "datos-service")
	res, err := d.Cliente.Do(req)
	if err != nil {
		return Archivo{}, false, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return Archivo{}, res.StatusCode == http.StatusTooManyRequests, fmt.Errorf("respuesta %d de %s", res.StatusCode, req.URL.Host)
	}
	tmp, err := os.CreateTemp(d.Dir, ".descarga-*")
	if err != nil {
		return Archivo{}, false, err
	}
	defer os.Remove(tmp.Name())
	suma := sha256.New()
	n, err := io.Copy(io.MultiWriter(tmp, suma), io.LimitReader(res.Body, d.MaxBytes+1))
	if cerr := tmp.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		return Archivo{}, false, err
	}
	if n > d.MaxBytes {
		return Archivo{}, false, fmt.Errorf("la descarga supera el límite de %d bytes", d.MaxBytes)
	}
	obtenido := hex.EncodeToString(suma.Sum(nil))
	if sha != "" && obtenido != sha {
		return Archivo{}, false, fmt.Errorf("sha256 distinto del fijado: %s", obtenido)
	}
	if err := os.Rename(tmp.Name(), destino); err != nil {
		return Archivo{}, false, err
	}
	return Archivo{Ruta: destino, SHA256: obtenido, DescargadoEn: time.Now().UTC()}, false, nil
}

func (d *Descargador) deCache(ruta, sha string) (Archivo, error) {
	f, err := os.Open(ruta)
	if err != nil {
		return Archivo{}, fmt.Errorf("%w (%s)", ErrSinCache, filepath.Base(ruta))
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		return Archivo{}, err
	}
	suma := sha256.New()
	if _, err := io.Copy(suma, f); err != nil {
		return Archivo{}, err
	}
	obtenido := hex.EncodeToString(suma.Sum(nil))
	if sha != "" && obtenido != sha {
		return Archivo{}, fmt.Errorf("la copia en caché no coincide con el sha256 fijado")
	}
	return Archivo{Ruta: ruta, SHA256: obtenido, DescargadoEn: info.ModTime().UTC(), DeCache: true}, nil
}
