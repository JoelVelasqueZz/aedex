# VectorTrack El Oro

Vigilancia del dengue con NFC, IA y microservicios, con enfoque NoSQL (MongoDB y Redis como núcleo de los datos, PostgreSQL para los maestros relacionales). Proyecto académico.

## Estado

Bases de datos en docker-compose, [auth-service](services/auth-service/README.md) (Fase 1) y [tag-service](services/tag-service/README.md) (Fase 2, paso 1).

## Cómo levantarlo

Requiere Docker Desktop. Copiar `.env.example` a `.env`, cambiar las claves y ejecutar:

```powershell
docker compose up -d --build
```

| Servicio | Desde Windows |
|---|---|
| auth-service | `http://localhost:8081` |
| tag-service | `http://localhost:8082` |
| PostgreSQL + PostGIS | `localhost:5433` |
| Redis | `localhost:6380` |
| MongoDB (replica set `rs0`) | `localhost:27018`, `27019`, `27020` |

Los puertos evitan chocar con un PostgreSQL (5432) o MongoDB (27017) instalados en el equipo, y solo escuchan en `127.0.0.1`. MongoDB no tiene autenticación en esta fase.

### Conectarse a MongoDB

- Desde un contenedor: `mongodb://mongo1:27018,mongo2:27019,mongo3:27020/?replicaSet=rs0`
- Desde Windows a un nodo: `mongodb://localhost:27018/?directConnection=true`
- Desde Windows al replica set completo: añadir `127.0.0.1 mongo1 mongo2 mongo3` al archivo `C:\Windows\System32\drivers\etc\hosts` (como administrador) y usar la misma URI que en un contenedor.

## Hooks de git

Una vez por clon:

```powershell
git config core.hooksPath .githooks
```

`.githooks/commit-msg` quita de los mensajes de commit las líneas de coautoría de Claude y «Generated with Claude». No actúa sobre las descripciones de los PR; de eso se ocupa `.claude/settings.json`.

## Documentación

- [Arquitectura](docs/ARQUITECTURA.md)
- [Documento original (PDF)](<docs/Arquitectura VectorTrack con NoSQL.pdf>)

## Configuración

Las variables de entorno van en un archivo `.env` local, que no se sube al repositorio; `.env.example` las lista todas. El contenedor `postgres-init` crea en cada arranque la base y el usuario que falten; si un usuario ya existe, no cambia su contraseña aunque cambie en `.env`.
