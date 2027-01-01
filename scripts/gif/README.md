# GIF del README

Graba el recorrido de `docs/img/demo.gif` en la instalación **local** con datos de demostración y monta también `docs/img/vista-previa.png`, la imagen que se ve al compartir el repositorio. Las pantallas son las de la app y el panel; solo se emulan el GPS, la cámara y la falta de señal. Al montar, las capturas se recortan y se escalan, nada más.

| Archivo | Qué hace |
|---|---|
| `comprobar.mjs` | Compara cada contenedor con la imagen compilada desde esta rama. |
| `capturar.mjs` | Recorre las pantallas y guarda las capturas en `salida/` (git la ignora). |
| `componer.mjs` | Monta el GIF y la vista previa. Falla si el GIF pasa de 25 s o de 5 MB, o si un título dura menos de 2,5 s. |
| `limpiar.mjs` | Enseña los registros que creó la grabación y los borra si se le pasa `SI`. |
| `datos.mjs` | Consultas a las bases que usan los otros. |

## Qué hace falta

- El sistema levantado, con los datos de [docs/DATOS-DEMO.md](../../docs/DATOS-DEMO.md), sus cuentas y sus fotos.
- Node 22, Chrome y `ffmpeg`.
- Una carpeta **fuera del repositorio** con las herramientas. El `package.json` tiene que existir antes: sin él, npm instala en la primera carpeta superior que tenga uno.

  ```powershell
  New-Item -ItemType Directory -Force "$env:TEMP\aedex-gif"; Set-Content "$env:TEMP\aedex-gif\package.json" '{"private":true}'
  ```

  ```powershell
  npm install --prefix "$env:TEMP\aedex-gif" puppeteer-core@24 @fontsource-variable/geologica@5 @fontsource-variable/instrument-sans@5
  ```

## Pasos

Desde la raíz del repositorio.

1. Compilar las imágenes de esta rama, para comprobar que los contenedores corren este código:

   ```powershell
   $s = [ordered]@{ 'api-gateway'='servicios/ms0-gateway'; 'auth-service'='servicios/ms1-auth'; 'tag-service'='servicios/ms2-etiquetas'; 'inspection-service'='servicios/ms3-inspecciones'; 'notification-service'='servicios/ms4-notificaciones'; 'epi-service'='servicios/ms5-epi'; 'datos-service'='servicios/ms6-datos'; 'ml-service'='servicios/ms7-ml'; 'panel-web'='web'; 'app-web'='movil' }; foreach ($n in $s.Keys) { docker build -t "aedex-main-$n" $s[$n] }
   ```

   ```powershell
   node scripts/gif/comprobar.mjs
   ```

   Si alguno sale `DISTINTO`, se recrea con `docker compose up -d --build --no-deps <servicio>`.

2. Ensayar. No envía reportes ni visitas, pero abrir la foto de un reporte deja un registro de auditoría:

   ```powershell
   node scripts/gif/capturar.mjs "$env:TEMP\aedex-gif" --ensayo
   ```

3. Grabar. **Añade** a la base local un reporte, una visita, sus fotos y lo que se deriva de ellos:

   ```powershell
   node scripts/gif/capturar.mjs "$env:TEMP\aedex-gif"
   ```

   Si se corta después de enviar el reporte, `--seguir` lo retoma sin crear otro. `--vista` repite solo el pronóstico y el mapa provincial.

4. Montar las imágenes y mirarlas antes de publicarlas:

   ```powershell
   node scripts/gif/componer.mjs "$env:TEMP\aedex-gif"
   ```

5. Ver lo que se creó. Para borrarlo, el mismo comando con `SI` al final:

   ```powershell
   node scripts/gif/limpiar.mjs
   ```

La ovitrampa del recorrido es `SIM-MACHALA-EL-BOSQUE-04`. Para que se note el cambio en el mapa no debe tener lecturas de los últimos 7 días; con otra (variable `OVITRAMPA`) hay que cambiar también su nombre en `capturar.mjs`. Otras variables: `ENV_FILE`, `FOTOS` y `CHROME`, con las rutas del `.env`, de las fotos y del navegador.

## Qué no debe salir

`capturar.mjs` se niega a abrir direcciones que no sean locales y falla si en una captura se ve un correo, unas coordenadas o el dominio de producción. El QR se captura a medio entrar en el visor: entero llevaría la firma de la etiqueta.

La vista previa se sube a mano en GitHub: **Settings → General → Social preview**.
