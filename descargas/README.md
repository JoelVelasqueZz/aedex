# Descargas

La APK firmada que ofrece `https://aedex.app` («Descargar para Android»). Caddy publica **solo** los `.apk` de esta carpeta, en `/descargas/<archivo>`; en Git únicamente va esta guía.

En la VM: copiar aquí el archivo, poner `APK_URL=/descargas/aedex-<versión>.apk` en `.env` y `docker compose up -d panel-web`. Pasos completos en [DESPLIEGUE.md](../docs/DESPLIEGUE.md#publicar-la-apk). Con `APK_URL` vacía el enlace no sale.
