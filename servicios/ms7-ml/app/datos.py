"""Las series se leen solo por la API de datos-service; este servicio nunca abre su base."""
import time

import httpx
import jwt


class ClienteDatos:
    def __init__(self, url: str, secreto: str, transporte: httpx.BaseTransport | None = None):
        self.url, self.secreto, self.transporte = url, secreto, transporte

    def _cabeceras(self) -> dict:
        ahora = int(time.time())
        token = jwt.encode({"sub": "ml-service", "rol": "SERVICIO", "iat": ahora, "exp": ahora + 300},
                           self.secreto, algorithm="HS256")
        return {"Authorization": f"Bearer {token}"}

    def descargar(self) -> dict:
        with httpx.Client(base_url=self.url, timeout=60, transport=self.transporte) as c:
            def get(ruta, **parametros):
                r = c.get(ruta, params=parametros, headers=self._cabeceras())
                r.raise_for_status()
                return r.json()

            provincias = get("/api/datos/provincias")
            return {
                "series": {p["codigo"]: get("/api/datos/series", provincia=p["codigo"]) for p in provincias},
                "nombres": {p["codigo"]: p["nombre"] for p in provincias},
                "poblacion": {p["codigo"]: p["poblacion"] for p in provincias},
                "enos": get("/api/datos/enos"),
                "fuentes": get("/api/datos/fuentes"),
            }
