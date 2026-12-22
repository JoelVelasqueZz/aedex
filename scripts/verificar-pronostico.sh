#!/usr/bin/env bash
# Comprueba que el modelo ACTIVO de ml-service pronostica El Oro. Sale con error si no.
# shellcheck source=comun.sh
source "$(dirname "$0")/comun.sh"
exigir_env
# shellcheck disable=SC2016 # JavaScript
js='const e = process.env;
const d = new Mongo(`mongodb://ms7:${e.MONGO_MS7_PASSWORD}@mongo1:27018,mongo2:27019,mongo3:27020/?replicaSet=rs0&authSource=admin`).getDB("vectortrack_ml");
const m = d.modelos.findOne({ activo: true });
const p = m && d.predicciones.findOne({ version: m._id, provincia: /EL.ORO/i });
if (!p || !p.disponible) { print(`NO: ${m ? "modelo " + m._id + " sin pronóstico de El Oro: " + (p?.motivo ?? "sin predicción") : "todavía no hay modelo activo"}`); quit(1); }
print(`SÍ: modelo ${m._id}, datos hasta ${m.datosHasta.anio}-${m.datosHasta.semana}, riesgo ${p.nivelRiesgo}, ${p.pronostico.length} semanas`);'
dc run --rm --no-deps -T mongo-init mongosh --nodb --quiet --eval "$js"
