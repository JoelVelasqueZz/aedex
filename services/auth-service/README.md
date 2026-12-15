# auth-service

Registro, login con JWT (HS256) y roles `TECNICO`, `SUPERVISOR`, `ADMIN`, `CIUDADANO`. Java 21, Spring Boot, PostgreSQL (base `auth_db`).

## Endpoints

| Método | Ruta | Acceso |
|---|---|---|
| POST | `/api/auth/register` | público; el usuario queda como `CIUDADANO` |
| POST | `/api/auth/login` | público; devuelve `accessToken` |
| GET | `/api/auth/me` | con JWT |
| POST | `/api/auth/users` | solo `ADMIN`; crea usuarios con cualquier rol |

## Variables

Ver [.env.example](../../.env.example): `AUTH_DB_*`, `JWT_SECRET` (mínimo 32 bytes), `JWT_EXPIRATION_MINUTES`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`. El administrador se crea al arrancar solo si ese email no existe; cambiar la clave en `.env` después no la actualiza.

## Pruebas

Desde la raíz del repositorio, en PowerShell. No necesita JDK ni Maven instalados:

```powershell
docker run --rm -v "${PWD}/services/auth-service:/app" -v vectortrack-m2:/root/.m2 -v /var/run/docker.sock:/var/run/docker.sock -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal -w /app maven:3.9-eclipse-temurin-21 mvn -B test
```

Para una sola prueba, añadir al final `-Dtest=JwtServiceTest` o `-Dtest=AuthFlowTest#registroLoginYPerfil`.

## Paquetes

Bajo `ec.vectortrack.auth`: `AuthServiceApplication` (raíz), `usuario` (entidad, rol y repositorio), `autenticacion` (controlador, servicio, JWT, DTO y creación del administrador inicial), `seguridad` (configuración de Spring Security y claves JWT) y `errores` (manejo de errores). Las pruebas siguen el mismo paquete.

Pendiente para fases siguientes: refresh tokens y sesiones en Redis.
