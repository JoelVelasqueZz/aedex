# auth-service

Registro, login con JWT (HS256) y roles `TECNICO`, `SUPERVISOR`, `ADMIN`, `CIUDADANO`. Java 21, Spring Boot, PostgreSQL (base `auth_db`).

## Endpoints

| Método | Ruta | Acceso |
|---|---|---|
| POST | `/api/auth/register` | público; el usuario queda como `CIUDADANO` |
| POST | `/api/auth/login` | público; devuelve `accessToken` |
| GET | `/api/auth/me` | con JWT |
| PUT | `/api/auth/me` | con JWT; cambia el nombre (`{nombre}`) |
| PUT | `/api/auth/me/password` | con JWT; `{passwordActual, passwordNueva}`; 204 |
| POST | `/api/auth/me/verificar` | con JWT; `{password}`; 204 si es la actual (la app lo usa antes de borrar los reportes) |
| DELETE | `/api/auth/me` | con JWT; `{password}`; **solo `CIUDADANO`** (el personal pide la baja a la administración); borra la fila del usuario. Repetirlo con la cuenta ya borrada responde 204 |
| POST | `/api/auth/users` | solo `ADMIN`; crea usuarios con cualquier rol |

**Cuenta propia (D7).** Una contraseña actual incorrecta responde **403** (no 401: la sesión sigue válida), y tras 5 fallos seguidos en 15 minutos por usuario, **429**. El contador vive en memoria del servicio (`LimitadorIntentos`): no toca la base y se reinicia con el servicio. No se registra ninguna contraseña ni token; solo el id en «contraseña cambiada» y «cuenta borrada». Sin cambios de tablas. Límite conocido: el JWT ya emitido sigue siendo válido hasta que vence (60 min), también tras cambiar la contraseña o borrar la cuenta. Los reportes los borra la app antes (`DELETE /api/inspecciones/reportes/mios`) y después llama a `DELETE /api/auth/me`, así el borrado se puede repetir si falla a medias.

## Variables

Ver [.env.example](../../.env.example): `AUTH_DB_*`, `JWT_SECRET` (mínimo 32 bytes), `JWT_EXPIRATION_MINUTES`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`. El administrador se crea al arrancar solo si ese email no existe; cambiar la clave en `.env` después no la actualiza.

## Pruebas

Desde la raíz del repositorio, en PowerShell. No necesita JDK ni Maven instalados:

```powershell
docker run --rm -v "${PWD}/servicios/ms1-auth:/app" -v vectortrack-m2:/root/.m2 -v /var/run/docker.sock:/var/run/docker.sock -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal -w /app maven:3.9-eclipse-temurin-21 mvn -B test
```

Para una sola prueba, añadir al final `-Dtest=JwtServiceTest` o `-Dtest=AuthFlowTest#registroLoginYPerfil`.

## Paquetes

Bajo `ec.vectortrack.auth`: `AuthServiceApplication` (raíz), `usuario` (entidad, rol y repositorio), `autenticacion` (controlador, servicio, JWT, DTO y creación del administrador inicial), `seguridad` (configuración de Spring Security y claves JWT) y `errores` (manejo de errores). Las pruebas siguen el mismo paquete.

Pendiente para fases siguientes: refresh tokens y sesiones en Redis.
