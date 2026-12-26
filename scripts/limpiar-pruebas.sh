#!/usr/bin/env bash
# Quita de producción los restos de pruebas: lo que no es de la siembra (lote datos-demo) ni un dato real.
#   bash scripts/limpiar-pruebas.sh cuentas                          las cuentas que hay, para elegir. Solo lee
#   bash scripts/limpiar-pruebas.sh listar respaldos/<fecha> 1,2     qué se borraría si se conservan las cuentas 1 y 2.
#                                                                    Solo lee; guarda la lista en ese respaldo
#   bash scripts/limpiar-pruebas.sh borrar respaldos/<fecha>         borra lo de esa lista
# `borrar` exige que el respaldo esté probado (probar-respaldo.sh), que la lista siga siendo la misma y escribir SI.
# No toca casos, clima, ENOS, pronóstico, parroquias, zonas canton-*, lo simulado ni las cuentas @example.com. De las
# etiquetas de «Generar etiquetas QR» conserva las 12 primeras, con su código y su QR, y las deja sin instalar.
# shellcheck source=comun.sh
source "$(dirname "$0")/comun.sh"
exigir_env
RESERVA=12
accion="${1:-}"; origen="${2:-}"; origen="${origen%/}"

sql() { dc exec -T postgres psql -v ON_ERROR_STOP=1 -X -At -U "$(valor POSTGRES_USER)" -d "$1" | tr -d '\r'; }
auth() { sql "$(valor AUTH_DB_NAME)"; }
tag() { sql "$(valor TAG_DB_NAME)"; }
# mongosh con la cuenta de administración; $1 es JavaScript con `a` como conexión
mongo() {
  dc run --rm --no-deps -T -e ACCION="${2:-listar}" -e ZONAS="${ZONAS:-}" mongo-init mongosh --nodb --quiet --eval 'const e = process.env;
const a = new Mongo("mongodb://" + e.MONGO_ROOT_USER + ":" + e.MONGO_ROOT_PASSWORD + "@mongo1:27018,mongo2:27019,mongo3:27020/?replicaSet=rs0&authSource=admin").getDB("admin");
'"$1" </dev/null | tr -d '\r'
}

if [ "$accion" = cuentas ]; then
  # Reportes y visitas hechos a mano por cada cuenta (los simulados no cuentan)
  # shellcheck disable=SC2016 # es JavaScript
  hechos="$(mongo 'const d = a.getSiblingDB("inspection_db");
for (const [nombre, campo] of [["reportes_ciudadanos", "usuario_id"], ["inspecciones", "tecnico_id"]])
  d.getCollection(nombre).aggregate([{ $match: { lote: { $ne: "datos-demo" } } }, { $group: { _id: "$" + campo, n: { $sum: 1 } } }]).forEach((x) => print("N|" + nombre + "|" + x._id + "|" + x.n));' | grep '^N|' || true)"
  echo "id | rol | nombre | correo | activa | alta | reportes | visitas"
  printf '%s\n' "select concat_ws(' | ', id, rol, nombre, email, case when activo then 'sí' else 'no' end, creado_en::date) from usuario where email not like '%@example.com' order by id;" | auth |
    while IFS= read -r fila; do
      id="${fila%% *}"
      cuantos() { awk -F '|' -v c="$1" -v i="$id" '$2 == c && $3 == i { n = $4 } END { print n + 0 }' <<<"$hechos"; }
      echo "$fila | $(cuantos reportes_ciudadanos) | $(cuantos inspecciones)"
    done
  printf '%s\n' "select 'Aparte, ' || count(*) || ' cuentas inventadas (@example.com), que siempre se conservan.' from usuario where email like '%@example.com';" | auth
  exit 0
fi

case "$accion" in listar | borrar) ;; *) morir "uso: $0 cuentas | listar respaldos/<fecha> <ids que se conservan, con comas> | borrar respaldos/<fecha>" ;; esac
[ -f "$origen/SHA256SUMS" ] || morir "no es un respaldo: ${origen:-(falta la carpeta)}"
lista="$origen/lista-borrado.txt"
if [ "$accion" = listar ]; then
  conservar="${3:-}"
else
  [ -s "$lista" ] || morir "falta la lista: ejecuta antes listar"
  conservar="$(sed -n '1s/^SE CONSERVAN las cuentas //p' "$lista")"
fi
[[ "$conservar" =~ ^[0-9]+(,[0-9]+)*$ ]] || morir "indica los id de las cuentas que se conservan, separados por comas (míralos con: $0 cuentas)"
n="$(tr ',' '\n' <<<"$conservar" | sort -u | wc -l | tr -d ' ')"
[ "$(printf '%s\n' "select count(*) from usuario where id in ($conservar);" | auth)" = "$n" ] || morir "alguna de esas cuentas no existe"
[ "$(printf '%s\n' "select count(*) from usuario where id in ($conservar) and rol = 'ADMIN' and activo;" | auth)" -ge 1 ] ||
  morir "entre las cuentas que se conservan tiene que haber al menos una ADMIN activa"

CUENTAS="from usuario where id not in ($conservar) and email not like '%@example.com'"
GUARDAR="(select id from objeto_campo where lote is null and lote_qr_id is not null order by nombre limit $RESERVA)"
OBJETOS="from objeto_campo where lote is null and id not in $GUARDAR"
# Sin objetos o solo con los que se van; las cantonales y las simuladas no entran
VACIAS="from zona z where z.lote is null and z.id not like 'canton-%' and not exists (select 1 from objeto_campo o where o.zona_id = z.id and o.lote is not null)"
LOTES="from lote_qr l where not exists (select 1 from objeto_campo o where o.lote_qr_id = l.id and o.id in $GUARDAR)"
ZONAS="$(printf '%s\n' "select coalesce(json_agg(z.id), '[]') $VACIAS;" | tag)"

# shellcheck disable=SC2016 # es JavaScript
JS='const LOTE = { lote: { $ne: "datos-demo" } }, ARCHIVO = { "metadata.lote": { $ne: "datos-demo" } };
const PLAN = [
  ["inspection_db", "reportes_ciudadanos", LOTE, (d) => `${d.tipo_criadero} de la cuenta ${d.usuario_id}, ${d.creado_en.toISOString()}`],
  ["inspection_db", "fotos_reportes.files", ARCHIVO, (d) => `foto del reporte ${d.metadata?.reporte_id}`],
  ["inspection_db", "inspecciones", LOTE, (d) => `visita a ${d.objeto_id} por la cuenta ${d.tecnico_id}, ${d.timestamp.toISOString()}`],
  ["inspection_db", "fs.files", ARCHIVO, (d) => `foto de la visita ${d.metadata?.inspeccion_id}`],
  ["inspection_db", "trampas", LOTE, (d) => `copia de ${d.nombre ?? "sin nombre"}`],
  ["inspection_db", "auditoria", LOTE, (d) => `${d.accion}, ${d.creado_en.toISOString()}`],
  ["notification_db", "alertas", LOTE, (d) => `${d.regla} en ${d.zona_id}, ${d.ocurrida_en.toISOString()}`],
  ["notification_db", "positivas", LOTE, (d) => `lectura con huevos en ${d.zona_id}`],
  ["vectortrack_epi", "conteos_huevos", LOTE, (d) => `${d.huevos} huevos en ${d.meta?.zona_id}, ${d.timestamp.toISOString()}`],
  ["vectortrack_epi", "zonas", { _id: { $in: JSON.parse(e.ZONAS) } }, (d) => `copia de la zona ${d.nombre}`],
];
for (const [base, nombre, filtro, describir] of PLAN) {
  const d = a.getSiblingDB(base), c = d.getCollection(nombre);
  if (e.ACCION !== "borrar") {
    c.find(filtro).toArray().map((x) => `${base}.${nombre} | ${x._id} | ${describir(x)}`).sort().forEach((l) => print(l));
    continue;
  }
  if (nombre.endsWith(".files")) {
    const ids = c.find(filtro, { _id: 1 }).toArray().map((x) => x._id);
    d.getCollection(nombre.replace(".files", ".chunks")).deleteMany({ files_id: { $in: ids } });
  }
  print(`${base}.${nombre}: ${c.deleteMany(filtro).deletedCount}`);
}
print("FIN");'

# La lista exacta. Sin «FIN», MongoDB no terminó y la lista estaría a medias
hacer_lista() {
  local m
  echo "SE CONSERVAN las cuentas $conservar"
  printf '%s\n' "select 'auth_db.usuario | ' || id || ' | ' || rol || ' ' || nombre || ' <' || email || '>' $CUENTAS order by id;" | auth
  tag <<SQL
select 'tag_db.objeto_campo | ' || id || ' | ' || nombre || ', ' || estado $OBJETOS order by nombre;
select 'tag_db.etiqueta | ' || e.id || ' | ' || e.canal || ' de ' || o.nombre from etiqueta e join (select id, nombre $OBJETOS) o on o.id = e.objeto_id order by o.nombre, e.id;
select 'tag_db.movimiento_objeto | ' || m.id || ' | ' || m.tipo || ' de ' || o.nombre from movimiento_objeto m join objeto_campo o on o.id = m.objeto_id where o.lote is null order by o.nombre, m.registrado_en, m.id;
select 'tag_db.lote_qr | ' || l.id || ' | ' || l.cantidad || ' etiquetas, ' || coalesce(l.nota, 'sin nota') $LOTES order by l.creado_en, l.id;
select 'tag_db.zona | ' || z.id || ' | ' || z.nombre $VACIAS order by z.id;
select 'SE CONSERVA sin instalar | ' || id || ' | ' || nombre || ', ahora ' || estado from objeto_campo where id in $GUARDAR order by nombre;
SQL
  m="$(mongo "$JS")"
  [ "$(tail -n 1 <<<"$m")" = FIN ] || morir "MongoDB no terminó la lista"
  sed '$d' <<<"$m"
}
resumen() { tail -n +2 "$1" | awk -F ' [|] ' '{ n[$1]++ } END { for (k in n) printf "  %5d  %s\n", n[k], k }' | LC_ALL=C sort -k 2; }

actual="$(mktemp)"; trap 'rm -f "$actual"' EXIT
hacer_lista > "$actual"
if [ "$accion" = listar ]; then
  (umask 077; cat "$actual" > "$lista")
  echo "Cuentas que se conservan: $conservar"
  resumen "$lista"
  echo "Lista completa en $lista. No se cambió nada."
  exit 0
fi

[ -s "$origen/restauracion.txt" ] || morir "ese respaldo no está probado: bash scripts/probar-respaldo.sh $origen"
(cd "$origen" && sha256sum -c --quiet SHA256SUMS) || morir "la copia está dañada"
cmp -s "$actual" "$lista" || morir "los datos cambiaron desde la lista: haz otro respaldo, pruébalo y vuelve a listar"
echo "SE VA A BORRAR (lo de la lista; se conservan las cuentas $conservar):"
resumen "$lista"
printf 'Escribe SI para borrar: ' >&2; read -r respuesta || respuesta=""
if [ "${respuesta%$'\r'}" != SI ]; then echo "Cancelado: no se cambió nada."; exit 0; fi

fuera="$(printf '%s\n' "select id $CUENTAS;" | auth)"
tag >/dev/null <<SQL
begin;
create temp table guardar on commit drop as select id from objeto_campo where id in $GUARDAR;
delete from movimiento_objeto where objeto_id in (select id from objeto_campo where lote is null);
delete from etiqueta where objeto_id in (select id $OBJETOS);
delete $OBJETOS;
update objeto_campo set estado = 'SIN_INSTALAR', ubicacion = null, zona_id = null, instalado_en = null, actualizado_en = now() where id in (select id from guardar);
delete $LOTES;
delete $VACIAS;
commit;
SQL
borrado="$(mongo "$JS" borrar)"
[ "$(tail -n 1 <<<"$borrado")" = FIN ] || morir "MongoDB no terminó: vuelve a listar para ver qué queda"
sed '$d' <<<"$borrado"
printf '%s\n' "begin; delete $CUENTAS; commit;" | auth >/dev/null
# Cierra las sesiones de las cuentas borradas: su token seguiría valiendo hasta una hora
redis() { dc exec -T redis redis-cli "$@" </dev/null | tr -d '\r'; }
ahora="$(redis TIME | head -n 1)"
for id in $fuera; do redis SET "auth:corte:$id" "$((ahora * 1000))" EX 3900 >/dev/null; done
echo "Hecho. Ahora: bash scripts/datos-demo.sh resembrar"
