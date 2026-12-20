"""python -m unittest test_extraer (dentro del contenedor)."""
import unittest

import extraer as e

NARANJA = next(c for c, a in e.COLORES.items() if a == e.ANIO_ETIQUETADO)
GRIS = next(c for c, a in e.COLORES.items() if a == 2025)


def linea(color, vertices):
    xs, ys = [x for x, _ in vertices], [y for _, y in vertices]
    return {"x0": min(xs), "x1": max(xs), "top": min(ys), "bottom": max(ys) + 0.1,
            "stroke": True, "fill": False, "stroking_color": color, "pts": vertices}


class Pagina:
    def __init__(self, *curvas):
        self.curves = list(curvas)


CAJA = ("X", 0, 0, 500, 200)


class Pruebas(unittest.TestCase):
    def test_un_anio_antiguo_del_mismo_color_no_entra(self):
        pagina = Pagina(
            linea(NARANJA, [(10, 150), (20, 150), (30, 150), (40, 150)]),  # año antiguo
            linea(GRIS, [(10, 100), (20, 100)]),
            linea(NARANJA, [(10, 50), (20, 60)]),  # último año, dibujado al final
            {"x0": 19, "x1": 21, "top": 99, "bottom": 101, "stroke": False, "fill": True,
             "non_stroking_color": GRIS, "pts": []},  # punto de otro año, dibujado después
        )
        puntos, _, origen, choques = e.puntos_de(pagina, CAJA)
        self.assertEqual(sorted(puntos[e.ANIO_ETIQUETADO].values()), [(10, 50), (20, 60)])
        self.assertEqual(origen, 10)
        self.assertEqual(choques, set())

    def test_sin_anios_antiguos_el_ultimo_puede_ir_primero(self):
        pagina = Pagina(linea(NARANJA, [(10, 50), (20, 60)]), linea(GRIS, [(10, 100), (20, 100)]))
        puntos = e.puntos_de(pagina, CAJA)[0]
        self.assertEqual(sorted(puntos[e.ANIO_ETIQUETADO].values()), [(10, 50), (20, 60)])

    def test_dos_valores_en_la_misma_semana_se_marcan(self):
        pagina = Pagina(linea(GRIS, [(10, 100), (20, 100)]), linea(GRIS, [(10, 40), (20, 100)]))
        self.assertEqual(e.puntos_de(pagina, CAJA)[3], {2025})


if __name__ == "__main__":
    unittest.main()
