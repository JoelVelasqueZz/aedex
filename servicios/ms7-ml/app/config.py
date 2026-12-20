import os
from dataclasses import dataclass, field


@dataclass(frozen=True)
class Config:
    datos_url: str = "http://datos-service:3000"
    mongo_uri: str = "mongodb://mongo1:27018,mongo2:27019,mongo3:27020/?replicaSet=rs0"
    mongo_db: str = "vectortrack_ml"
    redis_host: str = "redis"
    redis_port: int = 6379
    redis_password: str = ""
    jwt_secret: str = ""
    modelos_dir: str = "/modelos"
    semilla: int = 42
    procesos: int = 4
    # 2021: el MSP publicó totales distintos y no se sabe cuál es el correcto (docs/fase5/FUENTES.md)
    anios_excluidos: tuple[int, ...] = field(default=(2021,))


def cargar() -> Config:
    d = Config()
    excluidos = os.getenv("ML_ANIOS_EXCLUIDOS", "2021")
    config = Config(
        datos_url=os.getenv("DATOS_SERVICE_URL", d.datos_url),
        mongo_uri=os.getenv("ML_MONGO_URI", d.mongo_uri),
        mongo_db=os.getenv("ML_DB_NAME", d.mongo_db),
        redis_host=os.getenv("REDIS_HOST", d.redis_host),
        redis_port=int(os.getenv("REDIS_PORT", d.redis_port)),
        redis_password=os.getenv("REDIS_PASSWORD", ""),
        jwt_secret=os.getenv("JWT_SECRET", ""),
        modelos_dir=os.getenv("ML_MODELOS_DIR", d.modelos_dir),
        semilla=int(os.getenv("ML_SEMILLA", d.semilla)),
        procesos=int(os.getenv("ML_PROCESOS", d.procesos)),
        anios_excluidos=tuple(int(a) for a in excluidos.split(",") if a.strip()),
    )
    if len(config.jwt_secret.encode()) < 32:
        raise RuntimeError("JWT_SECRET debe tener al menos 32 bytes")
    return config
