"""Semanas epidemiológicas (domingo a sábado; la 1 contiene el 4 de enero), igual que ms6."""
from datetime import date, timedelta


def _inicio_de_anio(anio: int) -> date:
    ene4 = date(anio, 1, 4)
    return ene4 - timedelta(days=(ene4.weekday() + 1) % 7)


def de_fecha(d: date) -> tuple[int, int]:
    anio = d.year + 1
    while d < _inicio_de_anio(anio):
        anio -= 1
    return anio, (d - _inicio_de_anio(anio)).days // 7 + 1
