FROM golang:1.26-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY cmd ./cmd
COPY internal ./internal
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /datos-service ./cmd/datos-service

FROM alpine:3.22
RUN adduser -D -u 10001 app && mkdir /cache && chown app /cache
COPY --from=build /datos-service /usr/local/bin/datos-service
COPY config /app/config
COPY datos /app/datos
USER app
EXPOSE 3000
ENTRYPOINT ["datos-service"]
