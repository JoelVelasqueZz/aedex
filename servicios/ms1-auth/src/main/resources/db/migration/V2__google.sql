-- Inicio con Google. `google_sub` es el identificador de Google: el correo puede cambiar de dueño.
ALTER TABLE usuario ADD COLUMN google_sub VARCHAR(255) UNIQUE;

-- Una cuenta creada con Google no tiene contraseña.
ALTER TABLE usuario ALTER COLUMN password_hash DROP NOT NULL;

-- Sin contraseña solo puede haber ciudadanía unida a Google: el personal siempre conserva la suya.
ALTER TABLE usuario ADD CONSTRAINT usuario_forma_de_entrar
    CHECK (password_hash IS NOT NULL OR (google_sub IS NOT NULL AND rol = 'CIUDADANO'));
