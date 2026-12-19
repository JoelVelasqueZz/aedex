// Package eventos publica datos.updated en Redis Streams.
package eventos

import (
	"context"

	"github.com/redis/go-redis/v9"
)

const Stream = "eventos:datos"

type Actualizado struct {
	Fuente, Provincias, Desde, Hasta, IngestaID string
}

type Redis struct{ Cliente *redis.Client }

func (r Redis) Publicar(ctx context.Context, e Actualizado) error {
	return r.Cliente.XAdd(ctx, &redis.XAddArgs{Stream: Stream, MaxLen: 10000, Approx: true, Values: map[string]any{
		"tipo": "datos.updated", "fuente": e.Fuente, "provincias": e.Provincias,
		"desde": e.Desde, "hasta": e.Hasta, "ingesta_id": e.IngestaID,
	}}).Err()
}
