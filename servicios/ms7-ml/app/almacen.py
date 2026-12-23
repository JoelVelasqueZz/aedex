"""Base propia: versiones de modelo, sus pronósticos y los errores del backtest.
Los archivos joblib los escribe solo este servicio, en un volumen que nadie más monta."""
from datetime import datetime, timezone
from pathlib import Path

import joblib
import pandas as pd
from pymongo import DESCENDING, MongoClient


class Almacen:
    def __init__(self, uri: str, base: str, modelos_dir: str):
        self.cliente = MongoClient(uri, serverSelectionTimeoutMS=10_000, tz_aware=True)
        self.db = self.cliente[base]
        self.modelos_dir = Path(modelos_dir)

    def preparar(self) -> None:
        self.db.predicciones.create_index([("version", 1), ("provincia", 1)], unique=True)
        self.db.modelos.create_index([("creado", DESCENDING)])

    def ping(self) -> None:
        self.cliente.admin.command("ping")

    def activo(self) -> dict | None:
        return self.db.modelos.find_one({"activo": True}, sort=[("creado", DESCENDING)])

    def backtest_de(self, version: str) -> pd.DataFrame | None:
        filas = list(self.db.backtests.find({"version": version}, {"_id": 0, "version": 0}))
        if not filas:
            return None
        t = pd.DataFrame(filas)
        # MongoDB devuelve las fechas en UTC con zona; las series del servicio no la llevan
        t["fecha_objetivo"] = pd.to_datetime(t["fecha_objetivo"], utc=True).dt.tz_localize(None)
        return t

    def guardar(self, version: str, resultado: dict, activar: bool) -> None:
        r = dict(resultado)
        modelos, backtest, pronosticos = r.pop("_modelos"), r.pop("_backtest"), r.pop("pronosticos")
        self.modelos_dir.mkdir(parents=True, exist_ok=True)
        joblib.dump(modelos, self.modelos_dir / f"{version}.joblib")
        filas = backtest.to_dict("records")
        for f in filas:
            f["version"] = version
        self.db.backtests.insert_many(filas)
        self.db.predicciones.insert_many([{**p, "version": version} for p in pronosticos.values()])
        # Primero entero y sin activar: si algo falla antes, el modelo activo no cambia
        self.db.modelos.insert_one({**r, "_id": version, "creado": datetime.now(timezone.utc), "activo": False})
        if activar:
            self.activar(version)

    def activar(self, version: str) -> None:
        actual = self.activo()
        if actual and actual["_id"] != version:
            self.modelos_dir.mkdir(parents=True, exist_ok=True)
            (self.modelos_dir / "anterior").write_text(actual["_id"], encoding="utf-8")
        # Primero se enciende el nuevo y después se apaga el resto: nunca hay un instante sin modelo
        self.db.modelos.update_one({"_id": version}, {"$set": {"activo": True}})
        self.db.modelos.update_many({"_id": {"$ne": version}}, {"$set": {"activo": False}})

    def anterior_activo(self) -> str | None:
        archivo = self.modelos_dir / "anterior"
        return archivo.read_text(encoding="utf-8").strip() if archivo.exists() else None

    def pronostico(self, version: str, provincia: str) -> dict | None:
        return self.db.predicciones.find_one({"version": version, "provincia": provincia}, {"_id": 0})

    def pronosticos(self, version: str) -> list[dict]:
        return list(self.db.predicciones.find({"version": version}, {"_id": 0}).sort("provincia", 1))

    def historial(self, n: int = 10) -> list[dict]:
        campos = {"nombreReceta": 1, "creado": 1, "activo": 1, "datosHasta": 1}
        return list(self.db.modelos.find({}, campos).sort("creado", DESCENDING).limit(n))
