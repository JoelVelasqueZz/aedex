CREATE TABLE usuario (
    id            BIGSERIAL PRIMARY KEY,
    nombre        VARCHAR(120) NOT NULL,
    email         VARCHAR(160) NOT NULL UNIQUE,
    password_hash VARCHAR(100) NOT NULL,
    rol           VARCHAR(20)  NOT NULL
                  CHECK (rol IN ('TECNICO', 'SUPERVISOR', 'ADMIN', 'CIUDADANO')),
    zona_id       VARCHAR(64),             -- las zonas son de tag-service: sin FK
    activo        BOOLEAN      NOT NULL DEFAULT TRUE,
    creado_en     TIMESTAMPTZ  NOT NULL DEFAULT now()
);
