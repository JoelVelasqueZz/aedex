# Corte de sesiones en Redis

Clave con TTL usada como marca: `auth:corte:{id}` guarda el milisegundo hasta el que dejan de valer los tokens de una persona. La escribe auth-service y la lee el gateway en cada petición ([ARQUITECTURA.md](../../ARQUITECTURA.md), sección 6).

Recorrido real en el stack local, por el gateway, con la cuenta de demostración de supervisión (22 de diciembre de 2026). No se muestran tokens ni contraseñas.

```text
token emitido (emitido_ms)          1797969365419
GET /api/zonas con ese token        200
PATCH activo=false                  200 sesion_cortada=True
GET /api/zonas con el mismo token   401 {"statusCode": 401, "error": "Tu cuenta cambió. Entra de nuevo", "codigo": "CUENTA_CAMBIADA", "servicio": "tag-service"}
redis> SCAN auth:corte:*            auth:corte:5
redis> GET auth:corte:5             1797969365569
redis> TTL auth:corte:5             3899
login desactivado                   403 Tu cuenta está desactivada
PATCH activo=true                   200 sesion_cortada=False
rol -> TECNICO    y entrar ya      token rol=TECNICO emitido 106 ms tras el corte, mismo segundo=True, GET /api/zonas 200
rol -> SUPERVISOR y entrar ya      token rol=SUPERVISOR emitido 101 ms tras el corte, mismo segundo=True, GET /api/zonas 200
rol -> TECNICO    y entrar ya      token rol=TECNICO emitido 114 ms tras el corte, mismo segundo=True, GET /api/zonas 200
rol -> SUPERVISOR y entrar ya      token rol=SUPERVISOR emitido 161 ms tras el corte, mismo segundo=True, GET /api/zonas 200
cuenta restaurada                   rol=SUPERVISOR activo=True
```

- El mismo token pasa de 200 a **401** en cuanto se desactiva la cuenta, sin esperar a que venza.
- El TTL (3900 s) es la vida del token (60 min) más 5 min: después no puede quedar ninguno vigente y la clave se borra sola.
- Al cambiar el rol, entrar enseguida da un token posterior al corte **aunque sea del mismo segundo**, así que no se rechaza.

Para repetirlo, desactivar una cuenta de prueba y ejecutar:

```powershell
docker compose exec redis redis-cli --scan --pattern 'auth:corte:*'
```

```powershell
docker compose exec redis redis-cli TTL auth:corte:5
```
