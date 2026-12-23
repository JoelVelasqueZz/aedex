"""API del pronóstico. El JWT es el de auth-service (HS256)."""
from datetime import date

import jwt
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .. import semaforo as reglas
from ..riesgo import ANTIGUEDAD_MAXIMA

router = APIRouter(prefix="/api/ml")
AVISO = "Estimación a partir de casos notificados. No es un diagnóstico clínico."
LECTURA = ("SUPERVISOR", "ADMIN", "SERVICIO")
# El semáforo es lo único que ve cualquier persona con sesión: solo agregados de la provincia
TODOS = ("CIUDADANO", "TECNICO", *LECTURA)
REGLA = ("Compara los casos notificados de la semana más reciente con los de la misma época de años "
         "anteriores en la provincia. Es una regla de este proyecto, no un umbral oficial. "
         "No es el nivel de riesgo del panel, que mira el pronóstico de la próxima semana por habitantes "
         "y frente a todas las provincias.")
portador = HTTPBearer(auto_error=False)


def exigir(*roles):
    def comprobar(request: Request, cred: HTTPAuthorizationCredentials | None = Depends(portador)):
        try:
            datos = jwt.decode(cred.credentials if cred else "", request.app.state.config.jwt_secret,
                               algorithms=["HS256"], options={"require": ["exp"]})
        except jwt.InvalidTokenError:
            raise HTTPException(401, "Token ausente o no válido") from None
        if datos.get("rol") not in roles:
            raise HTTPException(403, "Su rol no tiene acceso")
    return Depends(comprobar)


def _activo(request: Request) -> dict:
    m = request.app.state.almacen.activo()
    if m is None:
        raise HTTPException(503, "Todavía no hay un modelo entrenado")
    return m


def _hoy() -> date:
    return date.today()


def _base(m: dict) -> dict:
    return {"version": m["_id"], "datosHasta": m["datosHasta"], "aviso": AVISO,
            "cortesRiesgo": m.get("cortesRiesgo", [])}


@router.get("/pronostico", dependencies=[exigir(*LECTURA)])
def pronostico(request: Request, provincia: str = Query("EL_ORO", pattern="^[A-Z_]{3,40}$"),
               semanas: int = Query(4, ge=1, le=16)):
    m = _activo(request)
    p = request.app.state.almacen.pronostico(m["_id"], provincia)
    if p is None:
        raise HTTPException(404, "Provincia desconocida")
    p.pop("version", None)
    p = reglas.con_tendencia_vigente(p, _hoy())
    p["pronostico"] = p["pronostico"][:semanas]
    return {**_base(m), **p, "nombre": m["nombres"].get(provincia, provincia), "fuentes": m["fuentes"]}


@router.get("/semaforo", dependencies=[exigir(*TODOS)])
def semaforo(request: Request, provincia: str = Query("EL_ORO", pattern="^[A-Z_]{3,40}$")):
    """Nivel semanal, razones y rango previsto. Nunca datos por persona."""
    m = _activo(request)
    p = request.app.state.almacen.pronostico(m["_id"], provincia)
    if p is None:
        raise HTTPException(404, "Provincia desconocida")
    if p.get("semaforo") is None:
        raise HTTPException(503, "El modelo activo aún no calcula el semáforo")
    s = reglas.al_dia(p, _hoy())
    if s["nivel"] != "SIN_DATOS":
        # Con más de seis semanas sin publicar, la app dice «sin datos recientes» en vez de pintar un color
        desde = date.fromisoformat(s["fechaInicio"])
        s["semanasSinDato"] = max(0, (_hoy() - desde).days // 7)
        s["desactualizado"] = s["semanasSinDato"] > ANTIGUEDAD_MAXIMA
    return {"provincia": provincia, "nombre": m["nombres"].get(provincia, provincia), **s,
            "datosHasta": m["datosHasta"], "version": m["_id"], "aviso": AVISO, "regla": REGLA}


@router.get("/riesgo", dependencies=[exigir(*LECTURA)])
def riesgo(request: Request):
    m = _activo(request)
    hoy = _hoy()
    return {**_base(m), "provincias": [{
        "provincia": p["provincia"], "nombre": m["nombres"].get(p["provincia"], p["provincia"]),
        "disponible": p["disponible"], "motivo": p["motivo"], "nivelRiesgo": p["nivelRiesgo"],
        "proximaSemana": p["pronostico"][0] if p["pronostico"] else None,
        "mejoraLineaBase": p["mejoraLineaBase"], "tendencia": p.get("tendencia"),
    } for p in (reglas.con_tendencia_vigente(x, hoy) for x in request.app.state.almacen.pronosticos(m["_id"]))]}


@router.get("/modelo", dependencies=[exigir(*LECTURA)])
def modelo(request: Request):
    m = _activo(request)
    s = request.app.state.servicio
    campos = ("receta", "nombreReceta", "semilla", "aniosExcluidos", "recetas", "metricas",
              "sensibilidad", "ultimoOni", "aporteOni")
    return {**_base(m), **{c: m.get(c) for c in campos}, "entrenadoEn": m["creado"],
            "entrenando": s.entrenando, "ultimoError": s.ultimo_error,
            "historial": [{**h, "version": h.pop("_id")} for h in request.app.state.almacen.historial()]}


@router.post("/entrenar", status_code=202, dependencies=[exigir("ADMIN")])
def entrenar(request: Request):
    if request.app.state.servicio.entrenando:
        raise HTTPException(409, "Ya hay un entrenamiento en curso")
    request.app.state.servicio.pedir()
    return {"estado": "en curso"}
