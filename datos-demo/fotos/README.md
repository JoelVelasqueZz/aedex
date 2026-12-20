# Fotos de demostración

Aquí se colocan las fotos que usará `scripts/datos-demo.ps1` (generadas con Gemini o propias). Git ignora todo lo de esta carpeta salvo esta guía y los marcadores, así que tus fotos no se suben al repositorio.

## Nombres

| Archivo | Para qué |
|---|---|
| `inspeccion-ovitrampa-01.jpg` | Foto de una inspección de ovitrampa |
| `inspeccion-criadero-01.jpg` | Segunda foto de las inspecciones con muchos huevos |
| `reporte-llanta-01.jpg` | Reporte ciudadano de tipo llanta |
| `reporte-tanque-01.jpg`, `reporte-recipiente-01.jpg` | Tanque y recipiente |
| `reporte-maceta-o-florero-01.jpg`, `reporte-botella-o-lata-01.jpg` | Maceta o florero, botella o lata |
| `reporte-canaleta-01.jpg`, `reporte-otro-01.jpg` | Canaleta y otro |

Se pueden añadir varias con `-02`, `-03`, …: se reparten por turnos. Si de un tipo no hay ninguna, se usa su marcador (`marcador-*.jpg`, gris y rotulado «IMAGEN DE MUESTRA · SIMULADO»).

## Formato

- JPEG, PNG o WebP, de 5 MB como máximo. Recomendado: 1600 × 1200.
- HEIC (iPhone por defecto) no sirve: expórtala como JPEG.

## Privacidad

Sin personas, rostros, placas, fachadas, números de casa ni direcciones. El sistema vuelve a codificar cada imagen y le quita los metadatos (EXIF, incluido el GPS), pero **no difumina nada de lo que se ve**.

Después de añadir o cambiar fotos, resiembra:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/datos-demo.ps1 resembrar
```
