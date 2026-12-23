# Propuesta de orden de la estructura del repositorio

Estado: **APLICADO en la rama `ordenar-estructura`** (2026-12-15): niveles 0 y 1, 2.1 y 2.2 (con la salvedad de más abajo). El 2.3 se aplicó en la fase 4b móvil. El nivel 3 se descartó al principio y después se reemplazó por la convención de nombres de la sección 0. Las secciones 1 a 5 conservan el texto de la propuesta original.

Objetivo: que el repositorio sea más fácil de leer **sin cambiar la funcionalidad** ni las decisiones de [ARQUITECTURA.md](ARQUITECTURA.md). Cada cambio se hace con `git mv` (conserva el historial) y se verifica con las pruebas y la compilación de su proyecto.

## 0. Convención de nombres vigente (2026-12-15)

Esta sección **reemplaza** lo que más abajo se decía sobre no renombrar carpetas (sección 3, punto 1, y nivel 3 de la sección 4): el dueño del proyecto decidió aplicar una convención de nombres única. El resto del documento conserva el texto de la auditoría original, por eso menciona `apps/` y `services/`.

**Carpetas de primer nivel (después de los tres commits de renombrado):**

| Carpeta | Contenido |
|---|---|
| `servicios/` | Un microservicio por carpeta, con el patrón `ms{N}-{tema}` |
| `web/` | Panel web (Angular + Leaflet) |
| `movil/` | App de campo (Ionic + Capacitor) |
| `infra/`, `scripts/`, `docs/` | Sin cambios |

**Microservicios** (la carpeta cambia; el nombre del servicio en Compose, el host de la red, la imagen, el artefacto Maven/npm y las variables de entorno **no cambian**):

| Carpeta | Servicio (Compose / host) | Estado |
|---|---|---|
| `servicios/ms0-gateway` | `api-gateway` | hecho |
| `servicios/ms1-auth` | `auth-service` | hecho |
| `servicios/ms2-etiquetas` | `tag-service` | hecho |
| `servicios/ms3-inspecciones` | `inspection-service` | hecho |
| `servicios/ms4-notificaciones` | `notification-service` | hecho |
| `servicios/ms5-epi` | `epi-service` | hecho (Java, como ms1-auth) |
| `servicios/ms6-datos` | `datos-service` | hecho (Go: `cmd/`, `internal/<paquete>/`, `config/`, `datos/`, `extraccion/`) |
| `servicios/ms7-ml` | `ml-service` | hecho (Python / FastAPI) |

**Regla de nombres:**

1. Español para los conceptos del dominio y para las carpetas propias del proyecto (`servicios`, `web`, `movil`, `inspecciones`, `etiquetas`, `notificaciones`...).
2. Se mantienen los nombres que exigen las herramientas: `docker-compose.yml`, `README.md`, `CLAUDE.md`, `.env`, `Dockerfile`, `package.json`, `pom.xml`, `src/`.
3. Se mantienen los términos técnicos estándar: `core`, `ui`, `shell`, `dto`, `service`, `controller`, `testing`.
4. Un servicio nuevo toma el siguiente número libre o uno de los reservados.
5. Un renombrado de carpeta no cambia nombres de servicio de Compose, imágenes, redes, variables de entorno, paquetes Java ni nombres de paquetes npm.

**Aviso a los colaboradores:** renombrar carpetas es el cambio que más conflictos produce. Git detecta los renombrados, pero una rama que ya edite archivos de `services/`, `apps/web` o `apps/mobile` tendrá conflictos al fusionar. Conviene fusionar `ordenar-estructura` primero y crear las ramas nuevas desde el `main` resultante. Además, `.claude/launch.json` no se versiona (está ignorado): cada quien debe cambiar `apps/mobile` por `movil` y `apps/web` por `web` en el suyo.

## 1. Cómo se organizan estos proyectos (investigación)

Resumen de lo que dicen las fuentes y qué se concluye para este repositorio.

| Tema | Convención encontrada | Fuente |
|---|---|---|
| Monorepo de microservicios | Carpetas de primer nivel por tipo (`apps/`, `services/`, `libs/`, `infra`), una carpeta por servicio y un sufijo fijo (`{nombre}-service`) para que las herramientas se apoyen en el nombre. Nx añade que la carpeta es una frontera de propiedad (CODEOWNERS) y que se elija la estructura que ayude a encontrar cosas, no la que dicte la herramienta. No aparece ninguna convención de prefijos numerados tipo `ms1-`. | [Nx: folder structure](https://nx.dev/docs/kb/folder-structure), [ABP: mono-repo vs multi-repo](https://abp.io/docs/11.0/solution-templates/microservice/mono-repo-vs-multiple-repository-approaches), [Tonal (Go)](https://levelup.gitconnected.com/go-project-structure-5157f458c520), [Render](https://render.com/articles/monorepo-deployment-patterns-one-repo-five-services.md) |
| Java / Spring Boot | La referencia oficial solo pide una cosa: la clase `@SpringBootApplication` en el paquete raíz, por encima del resto, y no usar el paquete por defecto. No impone `controller/service/repository`. La práctica recomendada para aplicaciones que crecen es **paquete por funcionalidad** (cada funcionalidad con sus clases dentro); paquete por capas se considera aceptable en proyectos pequeños; el híbrido (funcionalidad y, dentro, capas) es frecuente. | [Spring Boot: Structuring Your Code](https://docs.spring.io/spring-boot/reference/using/structuring-your-code.html), [DZone: package by layer is obsolete](https://dzone.com/articles/package-by-layer-for-spring-projects-is-obsolete), [DEV: layered vs feature-based](https://dev.to/ayshriv/layered-vs-feature-based-package-structure-in-spring-boot-5659), [Baeldung](https://www.baeldung.com/spring-boot-package-structure) |
| NestJS | La documentación oficial recomienda módulos como forma de organizar (un módulo raíz y módulos por funcionalidad); la carpeta por módulo sale de ahí. Las guías de la comunidad coinciden: una carpeta por dominio con `*.module.ts`, `*.controller.ts`, `*.service.ts` y `dto/`, más una carpeta de código transversal. La documentación oficial no fija un árbol de carpetas. | [NestJS: Modules](https://docs.nestjs.com/v9/modules), [Encore: NestJS project structure](https://encore.dev/articles/nestjs-project-structure-best-practices), [SpaceUY guidelines](https://spaceuy.github.io/nest-js-guidelines/docs/architecture/2_project-structure.html) |
| Angular / Ionic | Principios LIFT de la guía de estilo (encontrar el código rápido, identificar un archivo de un vistazo, estructura lo más plana posible, no repetirse). Árbol habitual: `core/` (singletons globales), `features/` (una carpeta por pantalla o funcionalidad con sus archivos) y `shared`/`ui` (componentes reutilizables sin lógica de negocio). Varios autores advierten que `shared` se convierte en un cajón de sastre. | [Angular style guide v18](https://v18.angular.dev/style-guide), [Telerik](https://www.telerik.com/blogs/angular-basics-tips-structuring-angular-project), [devonfw](https://github.com/devonfw/devon4ng/wiki/guide-file-structure), [ITNEXT](https://itnext.io/choosing-a-highly-scalable-folder-structure-in-angular-d987de65ec7) |
| Python / FastAPI | Paquete `app/` con `main.py`, `dependencies.py` y `routers/` (un módulo por recurso, cada uno con su `APIRouter`). Es una convención, no una obligación. Aún no existe `ml-service`; cuando se cree usará este esquema. | [FastAPI: Bigger Applications](https://fastapi.tiangolo.com/tutorial/bigger-applications/) |

Nota sobre las fuentes: casi todo salvo la referencia de Spring Boot y la guía de FastAPI son artículos de opinión; sirven como consenso de práctica, no como norma.

## 2. Estado actual (auditoría)

### Lo que ya está bien (no se toca)

- Primer nivel: `apps/` (clientes), `services/` (backend), `infra/`, `scripts/`, `docs/`, `docker-compose.yml` en la raíz. Es justo el reparto `apps/` + `services/` + infra que describen las fuentes.
- Nombres de servicios: `auth-service`, `tag-service`, `inspection-service`, `notification-service` siguen el patrón `{nombre}-service`; `api-gateway` es la excepción natural. Es la convención de las fuentes.
- Cada servicio tiene su Dockerfile, `.dockerignore`, README y pruebas junto al código (`*.spec.ts`, `src/test/java`).
- `inspection-service` y `notification-service` ya se organizan por funcionalidad (`inspecciones/`, `geolab/`, `alertas/`); el panel web ya tiene `core/`, `features/`, `ui/`, `shell/`.

### Lo que se puede mejorar

| # | Dónde | Hallazgo |
|---|---|---|
| 1 | `auth-service` | Las 11 clases Java están en un único paquete `ec.vectortrack.auth` (controlador, servicio, entidad, repositorio, seguridad, JWT, errores, semilla y DTO mezclados). |
| 2 | `tag-service` | `zonas.ts`, `etiquetas.ts` y `objetos.ts` juntan DTO, servicio y controlador en un solo archivo (140-190 líneas cada uno) y no hay archivos `*.module.ts` por funcionalidad (todo se registra en `app.module.ts`). Los nombres no dicen qué es cada cosa, a diferencia de `inspection-service` (`*.controller.ts`, `*.service.ts`). |
| 3 | `tag-service`, `inspection-service`, `notification-service` | Archivos sueltos en la raíz de `src/` (`db.ts`, `geo.ts`, `redis.ts`, `mongo.ts`, `health.ts`, `dominio.ts`, `config.ts`) y carpetas `auth/` casi idénticas copiadas en tres servicios. Lo segundo es deliberado (cada servicio es dueño de su código, ver ARQUITECTURA.md) y no se toca. |
| 4 | `apps/web` `features/` | Mezcla carpetas por pantalla (`alertas/`, `inspecciones/`, `mapa/`) con archivos sueltos (`ajustes.ts`, `login.ts`, `resumen.ts`, `resumen-datos.ts`, `usuarios.ts`, `sin-acceso.ts` y sus `.spec.ts`). |
| 5 | `apps/web` `core/` | `pruebas.ts` y `pruebas-sse.ts` son ayudas de prueba dentro de código de producción; `alertas.ts`, `alertas-api.ts`, `flujo-alertas.ts` solo sirven a la pantalla Alertas; `config/` (cantones) está aparte de `core/` aunque `core/canton.ts` trata lo mismo. |
| 6 | `apps/mobile` | Las pantallas (`paginas/*.page.ts`) están separadas de la lógica de su tema (`cola/`, `etiquetas/`, `inspeccion/`, `ruta/`); `core/` mezcla servicios globales con datos de demostración; `src/app/testing.ts` es una ayuda de prueba en la raíz. Distinto criterio que el panel web. |
| 7 | `apps/mobile/android` | Las pruebas de ejemplo de Capacitor están en el paquete `com.getcapacitor.myapp`, y el código real en `ec.vectortrack.campo`. Es resto de la plantilla; el APK no se ha compilado. |
| 8 | `README.md` raíz | Desactualizado: dice que solo existen auth y tag, y la tabla de puertos no incluye inspection, notification, gateway, panel ni app. |
| 9 | `.claude/launch.json` | Está ignorado por git (`.claude/*`): no se versiona. Referencia `apps/mobile` y `apps/web`; hay que mantenerlo a mano si esas rutas cambian. |

## 3. Convención elegida

1. *(Reemplazado por la sección 0.)* **Se conservaban** `apps/`, `services/{nombre}-service`, `infra/`, `scripts/`, `docs/`. No se añaden prefijos numerados.
   *Por qué:* ninguna fuente los usa; el sufijo `-service` ya cumple lo que piden las fuentes (nombre estable y predecible). Un prefijo `ms1-` obligaría a tocar compose, Dockerfiles, comandos de prueba, documentación y todas las ramas de los colaboradores, a cambio de un beneficio solo estético. Si se quiere orden en el explorador de archivos, ya queda alfabético y por tipo (`api-gateway`, `auth-service`, ...).
2. **Java (auth-service):** paquete raíz con la clase `AuthServiceApplication`, y subpaquetes **por funcionalidad** con las capas implícitas por nombre de clase (híbrido ligero; son pocas clases, no hace falta `controller/service/repository`).
3. **NestJS:** carpeta por funcionalidad con archivos `*.controller.ts`, `*.service.ts`, `*.dto.ts` (y `*.module.ts` si hay varios). Lo transversal queda en `src/` sin carpeta extra mientras sean pocos archivos.
4. **Angular / Ionic:** `core/` = servicios globales; `features/` (web) = una carpeta por pantalla con sus archivos y pruebas; `ui/` = componentes reutilizables sin lógica de negocio; ayudas de prueba en `testing/`.
5. **FastAPI (futuro):** `app/main.py`, `app/dependencies.py`, `app/routers/`.

## 4. Cambios propuestos, por riesgo

Todos los proyectos tienen pruebas o al menos compilación que detectan imports rotos. Para el cambio 4A (Java) y el 4C (Nest) la compilación en contenedor es la red de seguridad.

### Nivel 0. Sin riesgo (solo documentación)

- **0.1** Actualizar el `README.md` raíz (estado real, tabla de puertos completa, mapa de carpetas) y enlazar este documento.
- **0.2** Añadir un `README` mínimo del mapa de carpetas dentro de este documento (sección 6) y, cuando se apruebe, una línea en `CLAUDE.md` que remita a él.

### Nivel 1. Seguro: mover archivos dentro de un proyecto, sin renombrar carpetas de servicio

No cambian `docker-compose.yml`, Dockerfiles, `.claude/launch.json` ni los comandos de `CLAUDE.md`.

- **1.1 auth-service, subpaquetes** (con `git mv` y actualización de `package` e `import`; las clases pasan a `public` donde hoy son visibles solo por paquete):

  ```
  ec/vectortrack/auth/
    AuthServiceApplication.java        (se queda en la raíz)
    usuario/        Usuario, Rol, UsuarioRepository
    autenticacion/  AuthController, AuthService, JwtService, Dtos, AdminSeeder
    seguridad/      SecurityConfig
    errores/        ErroresHandler
  ```

  Las pruebas se mueven al mismo paquete que la clase que prueban. Se verifica con `mvn test` (incluye AuthFlowTest con Testcontainers). Spring escanea los subpaquetes del paquete raíz, y JPA/Flyway no dependen del paquete (la migración `V1__usuario.sql` no se toca).
- **1.2 panel web, una carpeta por pantalla en `features/`:** `ajustes/`, `login/`, `resumen/` (con `resumen-datos`), `usuarios/`, `sin-acceso/`, cada una con sus `.spec.ts`; se actualizan imports y `app.routes.ts`. Verificación: `npm test` y `ng build`.
- **1.3 panel web, ayudas de prueba:** `core/pruebas.ts` y `core/pruebas-sse.ts` → `src/app/testing/`. Verificación: `npm test`.
- **1.4 app móvil, ayuda de prueba:** `src/app/testing.ts` → `src/app/testing/testing.ts` (o `src/testing.ts`). Verificación: `npm test` y `ng build`.

### Nivel 2. Medio: más archivos y algo de reparto de código

Se recomiendan, pero se pueden aprobar uno por uno.

- **2.1 tag-service, separar `zonas.ts`, `etiquetas.ts`, `objetos.ts`** en `*.dto.ts`, `*.service.ts`, `*.controller.ts` (mismo contenido, solo cortar y mover; sin cambiar rutas, decoradores ni lógica). Verificación: `npm test` en contenedor, `docker compose build tag-service` y una prueba de humo del gateway (listar zonas con el demo). Hay pocas pruebas de integración de esta parte, por eso la prueba de humo es obligatoria.
- **2.2 panel web:** mover `core/alertas.ts`, `alertas-api.ts`, `flujo-alertas.ts` (y sus specs) a `features/alertas/`, y `config/cantones.ts` + `config/geobase-portada.ts` junto a `core/canton.ts`. Comprobar antes qué otros módulos los importan (por ejemplo el shell muestra el contador de alertas): si los usa el shell, se quedan en `core/` y solo se mueve lo exclusivo de la pantalla.
- **2.3 app móvil, agrupar por tema** (`inspeccion/` con su `inspeccion.page.*`, `cola/` con `pendientes.page.ts`, `etiquetas/` con `escanear.page.*`, `ruta/` con `ruta.page.*`, y el resto de páginas en `paginas/` o `cuenta/`), y mover los datos de demostración (`demo*.ts`) a `core/demo/`. Alcanza a muchos imports y a `app.routes.ts`; se verifica con `npm test` y `ng build`.

### Nivel 3. Riesgoso o no vale la pena (**no se recomienda hacerlo**)

| Cambio | Por qué no |
|---|---|
| *(Reemplazado por la sección 0.)* Renombrar servicios con prefijo numérico (`ms1-auth`, `ms2-tag`...) o quitar `-service` | Toca `docker-compose.yml` (6 `build:`), los comandos de prueba de `CLAUDE.md`, `.claude/launch.json`, README, `docs/`, `scripts/demo-inspeccion.ps1` y rompe cualquier rama de los colaboradores. Beneficio: solo orden visual. |
| *(Reemplazado por la sección 0.)* Mover `apps/` y `services/` a otra jerarquía (`backend/`, `frontend/`) | Mismo coste que arriba, sin que las fuentes lo exijan. |
| Compartir la carpeta `auth/` de los tres servicios Nest en una librería común (`libs/`) | Cambia una decisión de diseño (cada servicio es dueño de su código) y los Dockerfiles (el contexto de build sería la raíz). |
| Reubicar los archivos sueltos de la raíz de `src/` en cada servicio Nest (`db.ts`, `geo.ts`, `redis.ts`...) | Muchos imports en cada servicio para un beneficio pequeño: son 1-3 archivos por servicio. |
| Mover las pruebas de ejemplo de `android/` de `com.getcapacitor.myapp` a `ec.vectortrack.campo` | No se puede compilar ni probar aquí (no hay JDK ni APK compilado); riesgo de dejar el proyecto Android sin compilar. Se anota como pendiente para cuando se compile el APK. |
| Dividir `Dtos.java` en un archivo por record | Cambia las referencias `Dtos.Login` en controlador y pruebas sin ganancia clara. |

## 5. Aviso sobre los colaboradores (invitados el 15/12/2026)

- Los cambios de nivel 1 y 2 son **solo movimientos de archivos**; Git detecta bien los renombrados al fusionar cuando el archivo se movió sin editarlo mucho, pero una rama que edite un archivo movido puede dar conflicto.
- Recomendación: hacer esto **ahora, antes de que los colaboradores abran sus ramas**, fusionar la rama `ordenar-estructura` en `main` en una sola vez y avisarles de que creen sus ramas desde el `main` resultante. Así el riesgo de conflictos es mínimo. Si ya hay ramas abiertas, conviene dejar fuera 2.1-2.3 (los que tocan más archivos).
- El nivel 3 es justo lo que más conflictos causaría; por eso no se propone.

## 6. Mapa del repositorio (después de aplicar los niveles 0 y 1; con los nombres anteriores, ver sección 0 para los vigentes)

```
VectorTrack El Oro/
  apps/
    web/        Panel web (Angular + Leaflet). core/ features/<pantalla>/ ui/ shell/ testing/
    mobile/     App de campo (Ionic + Capacitor). core/ cola/ etiquetas/ inspeccion/ ruta/ paginas/ componentes/
  services/
    api-gateway/           Entrada única (JWT, rutas, límites)
    auth-service/          Java 21 + Spring. ec.vectortrack.auth.{usuario,autenticacion,seguridad,errores}
    tag-service/           NestJS. zonas/ objetos/ etiquetas/ eventos/ auth/
    inspection-service/    NestJS. inspecciones/ trampas/ geolab/ eventos/ mongo/
    notification-service/  NestJS. alertas/
  infra/        Inicialización de MongoDB (rs0) y PostgreSQL
  scripts/      Recorrido de demostración
  docs/         ARQUITECTURA, PROGRESO, DISENO, MAPA, evidencias/
  docker-compose.yml, .env.example, CLAUDE.md, README.md
```

Carpetas que añadió o cambió el rediseño v2 (diciembre de 2026), con los nombres vigentes:

| Carpeta | Contenido |
|---|---|
| `web/src/app/relieve/` | Relieve 3D de la entrada, Resumen y Mapa; `three` solo se descarga donde se usa |
| `web/src/app/features/` | Una carpeta por pantalla; se añaden `ovitrampas/`, `pronostico/`, `privacidad/` y `eliminar-cuenta/` |
| `movil/src/app/ui/` | Piezas visuales de la app: botones, campos, filas, avisos en línea, gráfico de tendencia y tanque |
| `movil/src/app/componentes/` | Piezas con lógica: aviso flotante único, envío y conexión, «Cómo llegar» |
| `movil/src/app/` | Pantallas por tema: `ciudadano/`, `cola/`, `cuenta/`, `etiquetas/`, `historial/`, `inspeccion/`, `instalacion/`, `revision/` y `ruta/` |

## 7. Qué se hizo realmente

| Paso | Resultado |
|---|---|
| 0.1 | README raíz actualizado y este documento. |
| 1.1 | `auth-service` en subpaquetes `usuario`, `autenticacion`, `seguridad`, `errores`. `AdminSeeder` quedó en `autenticacion` (usa `AuthService`), no en `usuario`. Tres métodos `@Bean` de `SecurityConfig` y `AuthService.normalizar` pasaron a `public` por el cambio de paquete. |
| 1.2 | `features/` del panel: `ajustes/`, `login/`, `resumen/`, `usuarios/`, `sin-acceso/`. Se corrigió además una ruta fija en `test/tema-inicial.test.mjs`. |
| 1.3 | `core/pruebas*.ts` → `src/app/testing/`. |
| 1.4 | `src/app/testing.ts` → `src/app/testing/testing.ts` en la app móvil. |
| 2.1 | `tag-service`: `zonas`, `objetos` y `etiquetas` partidos en `.dto.ts`, `.service.ts` y `.controller.ts` (el servicio conserva el historial del archivo original). Sin cambios de lógica ni de rutas. |
| 2.2 | **Ajuste respecto a la propuesta:** `core/alertas*.ts` y `core/flujo-alertas.ts` **no se movieron**, porque al revisar los imports no son exclusivos de la pantalla Alertas: los usan el shell (contador), Resumen, Inspecciones y Ajustes. (La portada con la geobase ya no existe: desde el rediseño v2 la entrada usa el relieve de `src/app/relieve/`.) Sí se movió `config/` (cantones, portada) a `core/`, junto a `core/canton.ts`. |
| 2.3 | Aplicado en la fase 4b móvil: `inspeccion/`, `cola/`, `etiquetas/` y `ruta/` tienen su pantalla; `cuenta/` reúne login, perfil, ajustes, privacidad y sin acceso; `paginas/` queda solo con las pestañas; la demostración está en `core/demo/`. |
| Renombrado (sección 0) | Tres commits con `git mv`: `services/` → `servicios/` con `ms0-gateway`…`ms4-notificaciones`; `apps/web` → `web/`; `apps/mobile` → `movil/` (desaparece `apps/`). Solo cambian carpetas y las rutas que las citan. |

## 8. Plan original de aplicación

Rama `ordenar-estructura`; un commit local por paso (sin commit hasta que lo confirmes). Después de cada paso: pruebas del proyecto tocado y actualización de referencias (documentación, imports). Al final: `docker compose config`, `docker compose up -d --build`, salud de los servicios y puertos 8080, 4200/8088 y 8100.

Orden: 0.1 → 1.1 → 1.2 → 1.3 → 1.4 → (2.1 → 2.2 → 2.3 si se aprueban) → verificación completa.

## 9. Decisiones que se pidieron (respondidas)

1. ¿Apruebas los niveles 0 y 1? (recomendado)
2. ¿Qué cambios del nivel 2 quieres: 2.1, 2.2, 2.3, todos o ninguno?
3. ¿Confirmas que no se renombran las carpetas de servicio (nivel 3)? *(Respuesta inicial: sí. Reemplazada después por la sección 0.)*
