"""Consume datos.updated (grupo ml-service) y pide un reentrenamiento."""
import logging
import threading
import time

from redis.exceptions import RedisError, ResponseError

log = logging.getLogger("ml")
FLUJO, GRUPO = "eventos:datos", "ml-service"


def crear_grupo(redis) -> None:
    try:
        redis.xgroup_create(FLUJO, GRUPO, id="$", mkstream=True)
    except ResponseError as e:
        if "BUSYGROUP" not in str(e):
            raise


def atender(redis, servicio, pendientes: bool = False, bloqueo_ms: int = 5000) -> int:
    """Lee un lote. Varios eventos seguidos producen un solo entrenamiento."""
    respuesta = redis.xreadgroup(GRUPO, "ml-1", {FLUJO: "0" if pendientes else ">"},
                                 count=100, block=bloqueo_ms)
    mensajes = [m for _, lista in respuesta or [] for m in lista]
    if not mensajes:
        return 0
    if any(campos.get("tipo") == "datos.updated" for _, campos in mensajes if campos):
        servicio.pedir()
    redis.xack(FLUJO, GRUPO, *[i for i, _ in mensajes])
    return len(mensajes)


def escuchar(redis, servicio, parar: threading.Event) -> None:
    pendientes = True
    while not parar.is_set():
        try:
            crear_grupo(redis)
            atender(redis, servicio, pendientes)
            pendientes = False
        except RedisError:
            log.warning("sin Redis; se reintenta")
            time.sleep(5)
