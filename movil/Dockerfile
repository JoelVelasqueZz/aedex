# La app de campo publicada en el navegador (la APK se compila aparte, ver README.md)
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY angular.json tsconfig.json tsconfig.app.json ngsw-config.json ./
COPY src src
COPY pwa pwa
RUN npx ng build --configuration production,web

FROM nginxinc/nginx-unprivileged:stable-alpine
# La imagen base tarda en recoger los parches de Alpine (la versión de nginx la fija ella)
USER root
RUN apk upgrade --no-cache
USER 101
ENV GATEWAY_HOST=api-gateway:3000
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist/web /usr/share/nginx/html
EXPOSE 8080
