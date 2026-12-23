# Marca de AEDEX

`marca.mjs` tiene el dibujo: una loma con sus curvas de nivel, que también es una A, y el agua en dorado. `generar.mjs` escribe con él los iconos del panel (`web/public/`) y de la app (`movil/assets/`, `movil/src/assets/icon/` y `mipmap-*` de Android).

```powershell
node scripts/marca/generar.mjs <carpeta que tenga puppeteer-core> <ruta de chrome.exe>
```

El signo que se ve dentro de las pantallas es `web/src/app/ui/logo.ts` y `movil/src/app/ui/logo.ts`, con los mismos trazos. La pantalla de arranque de Android (`drawable/splash_icono.xml`) también los repite.
