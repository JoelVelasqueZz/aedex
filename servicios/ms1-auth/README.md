# auth-service

Registro, login con JWT (HS256) y roles `TECNICO`, `SUPERVISOR`, `ADMIN`, `CIUDADANO`. Java 21, Spring Boot, PostgreSQL (base `auth_db`).

## Endpoints

| Método | Ruta | Acceso |
|---|---|---|
| POST | `/api/auth/register` | público; el usuario queda como `CIUDADANO` |
| POST | `/api/auth/login` | público; devuelve `accessToken` |
| POST | `/api/auth/google/inicio` | público; `{activo, clientId, nonce}`. Sin `GOOGLE_CLIENT_ID` o sin Redis, `{activo: false}` |
| POST | `/api/auth/google` | público; `{googleToken, crear, password?}` → `accessToken`. Ver «Entrar con Google» |
| GET | `/api/auth/me` | con JWT; incluye `tienePassword` y `tieneGoogle` |
| PUT | `/api/auth/me` | con JWT; cambia el nombre (`{nombre}`) |
| PUT | `/api/auth/me/password` | con JWT; `{passwordActual, passwordNueva}`; 204 |
| POST | `/api/auth/me/verificar` | con JWT; `{password}` o `{googleToken}`, uno solo; 204 si es correcto (la app lo usa antes de borrar los reportes) |
| DELETE | `/api/auth/me` | con JWT; `{password}` o `{googleToken}`; **solo `CIUDADANO`** (el personal pide la baja a la administración); borra la fila del usuario. Repetirlo con la cuenta ya borrada responde 204 |
| POST | `/api/auth/users` | solo `ADMIN`; crea usuarios con cualquier rol |
| GET | `/api/auth/users` | solo `ADMIN`; `?q=&rol=&activo=&pagina=1&tamano=25` (máximo 100) → `{items, pagina, tamano, total}`. Sin `rol` devuelve solo personal |
| PATCH | `/api/auth/users/{id}` | solo `ADMIN`; `{activo?, rol?}`; responde el usuario actualizado |
| GET | `/api/auth/users/nombres?ids=1,2` | `SUPERVISOR` y `ADMIN`; hasta 100 ids; solo `{id, nombre}` del personal |
| GET | `/api/auth/users/nombres?rol=TECNICO` | `SUPERVISOR` y `ADMIN`; `{id, nombre}` de los técnicos activos |
| POST | `/api/auth/segundo-factor` | con ticket; `{pendiente, codigo \| recuperacion}` → `accessToken` |
| POST | `/api/auth/segundo-factor/alta` y `/alta/confirmar` | con ticket, solo si el rol lo exige; la segunda da la sesión y los códigos |
| GET | `/api/auth/me/segundo-factor` | `SUPERVISOR` y `ADMIN`; estado |
| POST | `/api/auth/me/segundo-factor/alta`, `/confirmar`, `/desactivar`, `/codigos` | `SUPERVISOR` y `ADMIN`; ver «Verificación en dos pasos» |
| GET, DELETE | `/api/auth/users/{id}/segundo-factor` | solo `ADMIN`; estado y restablecer (nunca el propio; 409 si no hay nada que quitar y el rol no usa dos pasos) |

**Administración de usuarios.** Nadie puede desactivarse ni quitarse el rol a sí mismo (**409**). La ciudadanía puede pasar a `TECNICO` o `SUPERVISOR`, nunca directo a `ADMIN`, y solo vuelve a `CIUDADANO` quien entra únicamente con Google (**409** en los demás casos). La lista marca esas cuentas con `solo_google`. Cada cambio bloquea las filas de los `ADMIN` activos y exige que quien llama esté entre ellas, así que siempre queda uno aunque dos se desactiven a la vez. Las rutas de administración comprueban en la base que quien llama sigue siendo `ADMIN` activo (**403**): su token puede ser anterior al cambio. El registro lleva solo ids, nunca correos.

**Cuenta desactivada.** `POST /login` responde **403** «Tu cuenta está desactivada» solo si la contraseña es correcta; si no, el **401** de siempre, igual que con un correo que no existe.

**Corte de sesiones (Redis).** Al desactivar a alguien o cambiarle el rol se anota `auth:corte:{id}` (milisegundos, 65 min de vida) y el gateway rechaza con 401 los tokens emitidos hasta entonces; el JWT lleva `emitido_ms` para compararlos. La respuesta del `PATCH` incluye `sesion_cortada`: con `false`, Redis no respondió, el cambio quedó guardado y el token sigue hasta 60 min; repetir la petición repite el corte. Reactivar no corta. Al arrancar se registra «Redis disponible para el corte de sesiones» o un aviso. Una caída de Redis no impide iniciar sesión ni marca el servicio como enfermo.

**Cuenta propia (D7).** Una contraseña actual incorrecta responde **403** (no 401: la sesión sigue válida), y tras 5 fallos seguidos en 15 minutos por usuario, **429**. El contador vive en memoria del servicio (`LimitadorIntentos`): no toca la base y se reinicia con el servicio. No se registra ninguna contraseña ni token; solo el id en «contraseña cambiada» y «cuenta borrada». Sin cambios de tablas. Límite conocido: el JWT ya emitido sigue siendo válido hasta que vence (60 min), también tras cambiar la contraseña o borrar la cuenta. Los reportes los borra la app antes (`DELETE /api/inspecciones/reportes/mios`) y después llama a `DELETE /api/auth/me`, así el borrado se puede repetir si falla a medias.

**Entrar con Google.** `VerificadorGoogle` comprueba en el servidor la firma (claves públicas de Google), `aud`, `iss`, vencimiento, `nonce` y correo verificado; no se cree nada de lo que diga la app. El `nonce` (`auth:google:nonce:{n}`, 30 min) sirve una vez y se gasta al completar la operación.

| Situación | Respuesta |
|---|---|
| Token falso, vencido, de otra app o con `nonce` usado | 401 |
| Google no verificó el correo | 403 `CORREO_SIN_VERIFICAR` |
| Cuenta ya unida | 200 (403 si está desactivada) |
| El correo ya tiene cuenta con contraseña | 409 `CORREO_CON_CUENTA`; al repetir con `password` correcta se unen. Incorrecta: 403 `PASSWORD_INCORRECTA`, y 429 tras 5 fallos en 15 minutos |
| Ese correo está unido a otra cuenta de Google | 409 `OTRA_CUENTA_GOOGLE` |
| Sin cuenta | `crear: false` → 404 `SIN_CUENTA`; `crear: true` → cuenta nueva, siempre `CIUDADANO` |

El rol sale siempre de la base. Se guardan solo identificador (`google_sub`), correo y nombre. Una cuenta sin contraseña necesita `google_sub` y no puede ser `ADMIN` (restricción de la tabla, `V4__personal_con_google.sql`), y confirma su borrado con un token de Google recién emitido. Los registros llevan solo ids: `logServerErrorDetail=false` evita que PostgreSQL escriba correos en ellos.

**Verificación en dos pasos** (paquete `segundofactor`; el diseño está en [ARQUITECTURA.md](../../docs/ARQUITECTURA.md#verificación-en-dos-pasos)). `login` y `google` responden 409 `{codigo, pendiente, venceEnSegundos}` en vez de un token. En `/me/segundo-factor/alta`, `/codigos` y `/desactivar`, una cuenta sin contraseña manda `googleToken` en lugar de `password`; si la cuenta tiene contraseña, se rechaza.

| Situación | Respuesta |
|---|---|
| Código errado | 401 `CODIGO_INCORRECTO` con ticket; 403 con sesión |
| Ticket vencido o gastado | 401 `PENDIENTE_VENCIDO` |
| Quinto intento fallido | 429 `DEMASIADOS_INTENTOS`, `esperaSegundos` y `Retry-After` |
| 15 códigos errados en 24 horas | el mismo 429, con 24 horas de espera |
| Alta sin confirmar a los 10 minutos | 409 `ALTA_VENCIDA` |
| Sin Redis o sin clave | 503 |

## Variables

Ver [.env.example](../../.env.example): `AUTH_DB_*`, `JWT_SECRET` (mínimo 32 bytes), `JWT_EXPIRATION_MINUTES`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `GOOGLE_CLIENT_ID` (opcional), `SEGUNDO_FACTOR_CLAVE` (32 bytes o más; vacía, no se ofrece), `SEGUNDO_FACTOR_OBLIGATORIO` (vacía, `SUPERVISOR`, `ADMIN` o ambos; otro valor no deja arrancar), `REDIS_PASSWORD` (`REDIS_HOST` y `REDIS_PORT` los fija compose). El administrador se crea al arrancar solo si ese email no existe; cambiar la clave en `.env` después no la actualiza.

## Pruebas

Desde la raíz del repositorio, en PowerShell. No necesita JDK ni Maven instalados:

```powershell
docker run --rm -v "${PWD}/servicios/ms1-auth:/app" -v vectortrack-m2:/root/.m2 -v /var/run/docker.sock:/var/run/docker.sock -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal -w /app maven:3.9-eclipse-temurin-21 mvn -B test
```

Para una sola prueba, añadir al final `-Dtest=JwtServiceTest` o `-Dtest=AuthFlowTest#registroLoginYPerfil`.

## Paquetes

Bajo `ec.vectortrack.auth`: `AuthServiceApplication` (raíz), `usuario` (entidad, rol y repositorio), `autenticacion` (controlador, servicio, JWT, Google, DTO y creación del administrador inicial), `administracion` (lista, activación, cambio de rol y nombres; corte de sesiones), `seguridad` (configuración de Spring Security y claves JWT), `segundofactor` (TOTP, códigos, ticket y registro) y `errores` (manejo de errores). Las pruebas siguen el mismo paquete.

Pendiente para fases siguientes: refresh tokens.
