import logging
import threading
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from redis import Redis

from . import config as configuracion
from . import eventos
from .almacen import Almacen
from .datos import ClienteDatos
from .routers import ml, publico
from .servicio import Servicio

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logging.getLogger("httpx").setLevel(logging.WARNING)


def crear_app(config, almacen, servicio, lifespan=None) -> FastAPI:
    app = FastAPI(title="ml-service", lifespan=lifespan)
    app.state.config, app.state.almacen, app.state.servicio = config, almacen, servicio
    app.include_router(ml.router)
    app.include_router(publico.router)

    @app.get("/salud")
    @app.get("/health")
    def salud():
        try:
            app.state.almacen.ping()
        except Exception:
            return JSONResponse({"estado": "sin base de datos"}, 503)
        return {"estado": "ok"}

    return app


@asynccontextmanager
async def _arranque(app: FastAPI):
    config = configuracion.cargar()
    almacen = Almacen(config.mongo_uri, config.mongo_db, config.modelos_dir)
    almacen.preparar()
    redis = Redis(host=config.redis_host, port=config.redis_port, password=config.redis_password or None,
                  decode_responses=True)
    servicio = Servicio(config, ClienteDatos(config.datos_url, config.jwt_secret), almacen, redis)
    app.state.config, app.state.almacen, app.state.servicio = config, almacen, servicio
    parar = threading.Event()
    threading.Thread(target=eventos.escuchar, args=(redis, servicio, parar), daemon=True).start()
    activo = almacen.activo()
    # Un modelo anterior al semáforo no lo trae: se reentrena una vez con los mismos datos
    if activo is None or not activo.get("conSemaforo"):
        servicio.pedir()
    yield
    parar.set()


app = crear_app(None, None, None, lifespan=_arranque)
