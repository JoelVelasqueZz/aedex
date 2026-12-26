# Fotos de demostración

Aquí se colocan las fotos que usará `scripts/datos-demo.ps1` (generadas con Gemini o propias). Git ignora todo lo de esta carpeta salvo esta guía y los marcadores, así que tus fotos no se suben al repositorio.

## Nombres

| Archivo | Para qué |
|---|---|
| `llanta-1.jpeg` a `llanta-3.jpeg` | Reporte ciudadano de tipo llanta |
| `tanque-1` a `-3`, `recipiente-1` a `-3` | Tanque y recipiente |
| `maceta-1` a `-3`, `botella-1` a `-3` | Maceta o florero, botella o lata |
| `canaleta-1` a `-3` | Canaleta |
| `ovitrampa-1` a `ovitrampa-4` | Visitas a ovitrampas; 1 y 2 con huevos a la vista, 3 y 4 sin ellos |

Hacen falta las 22: si falta una, `resembrar` se detiene sin borrar nada y dice cuál. Los reportes de tipo «Otro» van sin foto. Los `marcador-*.jpg` solo los usa la siembra de producción, que no lleva cuentas.

## Formato

- JPEG, PNG o WebP, de 20 MB como máximo. Se guarda una copia reducida a 1600 píxeles; el original no se toca.
- HEIC (iPhone por defecto) no sirve: expórtala como JPEG.

## Privacidad

Sin personas, rostros, placas, fachadas, números de casa ni direcciones. El sistema vuelve a codificar cada imagen y le quita los metadatos (EXIF, incluido el GPS), pero **no difumina nada de lo que se ve**.

Después de añadir o cambiar fotos, resiembra:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/datos-demo.ps1 resembrar
```
