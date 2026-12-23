"""Orquesta un entrenamiento: descarga, entrena, decide si reemplaza al modelo activo y avisa."""
import logging
import threading
from datetime import date, datetime, timezone

from . import entrenamiento

log = logging.getLogger("ml")
FLUJO = "eventos:pronosticos"


class Servicio:
    def __init__(self, config, datos, almacen, redis=None, entrenar=entrenamiento.entrenar):
        self.config, self.datos, self.almacen, self.redis = config, datos, almacen, redis
        self._entrenar = entrenar
        self._candado = threading.Lock()
        self._pendiente = threading.Event()
        self.ultimo_error: str | None = None

    @property
    def entrenando(self) -> bool:
        return self._candado.locked()

    def entrenar(self) -> dict:
        descarga = self.datos.descargar()
        resultado = self._entrenar(descarga, self.config, date.today())
        resultado["nombres"], resultado["fuentes"] = descarga["nombres"], descarga["fuentes"]
        anterior = self.almacen.activo()
        previo = self.almacen.backtest_de(anterior["_id"]) if anterior else None
        obligatoria = (self.almacen.pronostico(anterior["_id"], entrenamiento.PROVINCIA_OBLIGATORIA)
                       if anterior else None)
        activar, motivo = entrenamiento.decidir(resultado, anterior, previo, obligatoria)
        version = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%f")
        self.almacen.guardar(version, resultado, activar)
        if activar and self.redis is not None:
            self.redis.xadd(FLUJO, {"tipo": "forecast.updated", "version": version,
                                    "hasta": "{anio}-{semana:02d}".format(**resultado["datosHasta"])},
                            maxlen=1000, approximate=True)
        log.info("modelo %s (%s) %s: %s", version, resultado["nombreReceta"],
                 "activado" if activar else "guardado sin activar", motivo)
        return {"version": version, "activado": activar}

    def pedir(self) -> bool:
        """Lanza el entrenamiento en segundo plano. Si ya hay uno, quedará otro pendiente."""
        self._pendiente.set()
        if self.entrenando:
            return False
        threading.Thread(target=self._vaciar, daemon=True).start()
        return True

    def _vaciar(self) -> None:
        while self._pendiente.is_set():
            if not self._candado.acquire(blocking=False):
                return
            try:
                self._pendiente.clear()
                self.entrenar()
                self.ultimo_error = None
            except Exception as e:  # el servicio sigue sirviendo el modelo activo
                log.exception("falló el entrenamiento")
                self.ultimo_error = type(e).__name__
            finally:
                self._candado.release()
