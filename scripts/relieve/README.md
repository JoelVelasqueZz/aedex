# Relieve de El Oro

`recortar.py` prepara los dos archivos que usa el panel en 3D (`web/public/relieve/`). Solo hay que repetirlo para cambiar el recorte; las descargas no van al repositorio.

| Archivo que se descarga | Origen | Licencia |
|---|---|---|
| `dem_W081.tif`, `dem_W080.tif` | Copernicus DEM GLO-90, teselas `Copernicus_DSM_COG_30_S04_00_W081_00_DEM` y `…_W080_00_DEM` del depósito público `copernicus-dem-90m` en AWS | Gratuita, con la atribución que lleva `cantones.json` |
| `cantones.geojson` | geoBoundaries, `gbOpen/ECU/ADM2` simplificado (INEC y OCHA, 2019) | CC BY 3.0 IGO |

```powershell
sh scripts/relieve/recortar.sh C:/ruta/a/las/descargas
```

- `alturas.bin`: 864 × 706 alturas en pasos de 0,5 m, como diferencia con el vecino de la izquierda, bytes bajos y altos por separado, comprimido con gzip.
- `cantones.json`: medidas del recorte, atribución y los 14 cantones simplificados.

## Sombreado de la silueta

`sombra.py` lee el recorte ya hecho y escribe `web/public/relieve/sombra.webp`, el relieve plano que se ve sobre los cantones del Resumen:

```powershell
docker run --rm -v "${PWD}:/app" -w /app python:3.12-slim sh -c "pip install -q numpy pillow && python scripts/relieve/sombra.py web/public/relieve"
```

## Curvas de la app móvil

`curvas.mjs` lee el mismo recorte y escribe `movil/src/app/ui/curvas-trazos.ts`: las curvas de nivel tenues de la bienvenida y la entrada. Usa solo Node:

```powershell
node scripts/relieve/curvas.mjs
```
