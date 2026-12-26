"""Lo único del pronóstico que se ve sin sesión: el nivel de El Oro y la fecha de su semana."""
from fastapi import APIRouter, Request, Response

from . import ml

router = APIRouter(prefix="/api/publico")


@router.get("/semaforo")
def semaforo(request: Request, respuesta: Response):
    """El mismo nivel que ve la app. Con el dato viejo no hay nivel: decir el de hace meses engañaría."""
    s = ml.semaforo(request, "EL_ORO")
    respuesta.headers["Cache-Control"] = "public, max-age=300"
    if s["nivel"] == "SIN_DATOS" or s["desactualizado"]:
        return {"nivel": "SIN_DATOS", "fechaInicio": None}
    return {"nivel": s["nivel"], "fechaInicio": s["fechaInicio"]}
