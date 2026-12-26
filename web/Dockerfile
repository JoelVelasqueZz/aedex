FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY angular.json tsconfig.json tsconfig.app.json ./
COPY src src
COPY public public
RUN npx ng build

FROM nginxinc/nginx-unprivileged:stable-alpine
# La imagen base tarda en recoger los parches de Alpine (la versión de nginx la fija ella)
USER root
RUN apk upgrade --no-cache
USER 101
# Valores por defecto de la plantilla; se cambian con variables de entorno.
# Stadia Maps sirve sin clave en localhost y 127.0.0.1. Las claves nunca van aquí.
ENV GATEWAY_HOST=api-gateway:3000 \
    APP_URL="" \
    APK_URL="" \
    TILES_URL_CLARO=https://tiles.stadiamaps.com/tiles/alidade_smooth/{z}/{x}/{y}{r}.png \
    TILES_URL_OSCURO=https://tiles.stadiamaps.com/tiles/alidade_smooth_dark/{z}/{x}/{y}{r}.png \
    TILES_ORIGIN="https://tiles.stadiamaps.com https://tile.openstreetmap.org" \
    TILES_ATRIBUCION="&copy; <a href=https://stadiamaps.com/attribution/ target=_blank rel=noopener>Stadia Maps</a> &copy; <a href=https://openmaptiles.org/ target=_blank rel=noopener>OpenMapTiles</a> &copy; <a href=https://www.openstreetmap.org/copyright target=_blank rel=noopener>OpenStreetMap</a>"
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
