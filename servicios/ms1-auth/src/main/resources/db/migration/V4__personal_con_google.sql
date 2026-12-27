-- La administración puede dar el rol de técnico o supervisión a quien entra solo con Google.
-- Un ADMIN sigue necesitando contraseña. No cambia ninguna fila.
ALTER TABLE usuario DROP CONSTRAINT usuario_forma_de_entrar;
ALTER TABLE usuario ADD CONSTRAINT usuario_forma_de_entrar
    CHECK (password_hash IS NOT NULL OR (google_sub IS NOT NULL AND rol IN ('CIUDADANO', 'TECNICO', 'SUPERVISOR')));
