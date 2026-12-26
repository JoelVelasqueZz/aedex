-- Segundo factor (TOTP) de supervisión y administración. La tabla `usuario` no cambia.
-- Solo hay fila cuando está activo: el alta sin confirmar vive en Redis.

CREATE TABLE segundo_factor (
    usuario_id  BIGINT      PRIMARY KEY REFERENCES usuario (id) ON DELETE CASCADE,
    secreto     BYTEA       NOT NULL,                 -- AES-256-GCM; nunca en claro
    ultimo_paso BIGINT      NOT NULL,                 -- último intervalo de 30 s aceptado: un código no sirve dos veces
    activado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE segundo_factor_codigo (
    id         BIGSERIAL   PRIMARY KEY,
    usuario_id BIGINT      NOT NULL REFERENCES segundo_factor (usuario_id) ON DELETE CASCADE,
    hash       CHAR(64)    NOT NULL,                  -- HMAC-SHA256 del código de recuperación
    usado_en   TIMESTAMPTZ,
    UNIQUE (usuario_id, hash)
);

-- Qué pasó y cuándo, sin IP, correo ni códigos. Se conserva 90 días. Sin claves foráneas: sobrevive a la cuenta.
CREATE TABLE segundo_factor_registro (
    id         BIGSERIAL   PRIMARY KEY,
    usuario_id BIGINT      NOT NULL,
    actor_id   BIGINT,                                -- vacío: procedimiento de emergencia
    evento     VARCHAR(30) NOT NULL CHECK (evento IN
        ('ACTIVADO', 'DESACTIVADO', 'REGENERADO', 'RESTABLECIDO', 'FALLO', 'BLOQUEO', 'RECUPERACION_USADA')),
    en         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX segundo_factor_registro_en ON segundo_factor_registro (en);
