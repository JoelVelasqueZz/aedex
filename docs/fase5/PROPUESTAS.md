# Propuestas de la fase 5 (sin construir)

## 1. Vista pública sin inicio de sesión

Solo lectura, solo agregados provinciales y nacionales ya publicados. No toca el rol `CIUDADANO`
ni ninguna ruta actual.

| Ruta del gateway (solo GET) | Qué devuelve |
|---|---|
| `/api/publico/dengue/situacion` | Casos nacionales semanales, variación anual, ONI, fuente, fecha y «preliminar» |
| `/api/publico/dengue/provincias` | Provincia, nivel de riesgo, tendencia o el motivo de datos insuficientes |
| `/api/publico/dengue/pronostico?provincia=EL_ORO` | Línea de tiempo: confirmados, preliminares, pronóstico con intervalo, lluvia, ONI, error y fuentes |

- **Lista cerrada:** tres rutas y un parámetro, validado contra las 24 provincias. Lo demás, 404.
- **Sin credenciales del visitante:** el gateway descarta `Authorization` y cookies y llama a
  `datos-service` y `ml-service` con un token `SERVICIO` propio de vida corta. Copia solo los campos
  de la tabla (lista blanca), así un campo interno nuevo no se publica solo.
- **Límite:** 30 peticiones por minuto e IP en `ratelimit:publico:{ip}`, aparte del general. A
  diferencia del resto del gateway, si Redis cae estas rutas responden 503 (no quedan sin límite).
- **Caché:** `cache:publico:{ruta}:{provincia}` en Redis durante 1 hora, borrada al llegar
  `datos.updated` o `forecast.updated`; `Cache-Control: public, max-age=900` y `ETag`.
- **Panel:** ruta `/publico` fuera de `conSesion`, con los componentes de
  `web/src/app/features/pronostico/vista/` (no usan sesión ni servicios). Lleva los mismos avisos:
  no es un diagnóstico, datos preliminares, El Niño como contexto y atribución de fuentes.
- **Antes de abrirla a internet:** dominio con HTTPS, confiar en la IP real del proxy (hoy varios
  clientes pueden compartir cupo) y revisar los términos de cada fuente.

## 2. Mapa de zonas de atención (datos SIMULADOS)

Para orientar recorridos, no para señalar casas.

- **Dueño:** `inspection-service`, que ya tiene reportes e inspecciones. Un pipeline agrupa por
  cuadrícula de 0,005° (unos 550 m) las últimas 4 semanas.
- **Mínimo:** una celda aparece solo con 5 reportes o más de al menos 3 cuentas distintas; cada
  cuenta cuenta una vez por celda y semana. Con menos, no se dibuja.
- **Qué se muestra:** la celda y un nivel de atención. Nunca puntos, fotos, textos, cuentas ni
  cifras exactas. Las inspecciones positivas se indican aparte de los reportes.
- **Etiquetas fijas:** «Reportes ciudadanos sin verificar» y «SIMULADO» mientras los datos lo sean.
- **Fuera de alcance:** no entra al modelo de pronóstico ni a la vista pública.
