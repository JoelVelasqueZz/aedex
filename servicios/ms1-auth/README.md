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
| GET | `/api/auth/users` | solo `ADMIN`; `?q=&rol=&activo=&pagina=1&tamano=25` (máximo 100) → `{items, pagina, tamano, total}`. Sin `rol` devuelve solo personal |
| PATCH | `/api/auth/users/{id}` | solo `ADMIN`; `{activo?, rol?}`; responde el usuario actualizado |
| GET | `/api/auth/users/nombres?ids=1,2` | `SUPERVISOR` y `ADMIN`; hasta 100 ids; solo `{id, nombre}` del personal |

**Administración de usuarios.** Nadie puede desactivarse ni quitarse el rol a sí mismo (**409**), y las cuentas de ciudadanía se desactivan pero no cambian de rol (**409**); nadie pasa a `CIUDADANO` (**400**). Cada cambio bloquea las filas de los `ADMIN` activos y exige que quien llama esté entre ellas, así que siempre queda uno aunque dos se desactiven a la vez. Las rutas de administración comprueban en la base que quien llama sigue siendo `ADMIN` activo (**403**): su token puede ser anterior al cambio. El registro lleva solo ids, nunca correos.

**Cuenta desactivada.** `POST /login` responde **403** «Tu cuenta está desactivada» solo si la contraseña es correcta; si no, el **401** de siempre, igual que con un correo que no existe. Un token ya emitido sigue valiendo hasta que vence (60 min).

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

Bajo `ec.vectortrack.auth`: `AuthServiceApplication` (raíz), `usuario` (entidad, rol y repositorio), `autenticacion` (controlador, servicio, JWT, DTO y creación del administrador inicial), `administracion` (lista, activación, cambio de rol y nombres), `seguridad` (configuración de Spring Security y claves JWT) y `errores` (manejo de errores). Las pruebas siguen el mismo paquete.

Pendiente para fases siguientes: refresh tokens y sesiones en Redis.
