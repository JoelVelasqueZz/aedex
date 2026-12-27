#!/usr/bin/env bash
# Comprueba que resembrar los datos simulados no toca nada más. Solo lee.
#   bash scripts/huella-datos.sh > antes.txt
#   bash scripts/huella-datos.sh comparar antes.txt despues.txt
# Una línea por registro: tabla, «simulado» o «propio», id y huella. Sin nombres, correos ni firmas.
# La comparación falla si falta o cambia algo «propio» o cualquier etiqueta (los QR impresos), también las simuladas.
# shellcheck source=comun.sh
source "$(dirname "$0")/comun.sh"

if [ "${1:-}" = comparar ]; then
  antes="${2:-}"; despues="${3:-}"
  if [ ! -s "$antes" ] || [ ! -s "$despues" ]; then morir "uso: $0 comparar antes.txt despues.txt"; fi
  protegido() { awk '$2 == "propio" || $1 ~ /\.etiqueta$/' "$1" | LC_ALL=C sort; }
  perdido="$(LC_ALL=C comm -23 <(protegido "$antes") <(protegido "$despues"))"
  # Con la barra ya puesta: join exige el mismo orden que compara, y «_» va antes que «|»
  resumen() { awk '{n[$1 "|" $2]++} END {for (k in n) print k, n[k]}' "$1" | LC_ALL=C sort -k 1,1; }
  echo "== registros por tabla: antes y después"
  LC_ALL=C join -a 1 -a 2 -e 0 -o 0,1.2,2.2 <(resumen "$antes") <(resumen "$despues") | tr '|' ' ' | column -t
  if [ -n "$perdido" ]; then
    echo "== faltan o cambiaron"
    printf '%s\n' "$perdido" | awk '{n[$1]++} END {for (k in n) print k, n[k]}'
    printf '%s\n' "$perdido" | head -n 20
    morir "hay registros propios o etiquetas que faltan o cambiaron"
  fi
  echo "Conservado: $(protegido "$antes" | wc -l | tr -d ' ') registros propios y etiquetas, sin cambios."
  exit 0
fi

exigir_env
# shellcheck disable=SC2016 # es JavaScript: las comillas simples son a propósito
js='const e = process.env, { createHash } = require("crypto");
const a = new Mongo(`mongodb://${e.MONGO_ROOT_USER}:${e.MONGO_ROOT_PASSWORD}@mongo1:27018,mongo2:27019,mongo3:27020/?replicaSet=rs0&authSource=admin`).getDB("admin");
const demo = (d) => d.lote === "datos-demo" || d.metadata?.lote === "datos-demo";
for (const b of e.BASES.split(" ")) {
  const d = a.getSiblingDB(b);
  for (const c of d.getCollectionInfos({ type: { $in: ["collection", "timeseries"] } }).map((c) => c.name).filter((n) => !n.startsWith("system.")).sort()) {
    // Los trozos de una foto no llevan marca: la tiene su archivo
    const fotos = c.endsWith(".chunks") ? new Set(d.getCollection(c.replace(/chunks$/, "files")).find({ "metadata.lote": "datos-demo" }, { _id: 1 }).toArray().map((f) => String(f._id))) : null;
    let lineas = [];
    d.getCollection(c).find().forEach((x) => {
      // La geobase es simulada entera
      const clase = b === "vectortrack_geolab" || (fotos ? fotos.has(String(x.files_id)) : demo(x)) ? "simulado" : "propio";
      const id = (typeof x._id === "object" && !x._id.toHexString ? JSON.stringify(x._id) : String(x._id)).replace(/\s/g, "_");
      lineas.push(`mongo:${b}.${c} ${clase} ${id} ${createHash("sha256").update(EJSON.stringify(x, { relaxed: false })).digest("hex").slice(0, 32)}`);
      if (lineas.length === 2000) { print(lineas.join("\n")); lineas = []; }
    });
    if (lineas.length) print(lineas.join("\n"));
  }
}'
dc run --rm --no-deps -T -e BASES="$BASES_MONGO" mongo-init mongosh --nodb --quiet --eval "$js" </dev/null | tr -d '\r' | grep '^mongo:'

pg() { dc exec -T postgres psql -v ON_ERROR_STOP=1 -X -At -F ' ' -U "$(valor POSTGRES_USER)" -d "$1" | tr -d '\r'; }
# El id es la primera columna de cada tabla; la huella, la fila entera.
# Las cuentas @example.com son inventadas: resembrar les cambia la fecha de alta
printf '%s\n' "select format('select %L, %s, t.%I::text, md5(t::text) from public.%I t', 'postgres:auth_db.' || c.table_name,
    case c.table_name when 'usuario' then 'case when t.email like ''%@example.com'' then ''simulado'' else ''propio'' end' else '''propio''' end,
    c.column_name, c.table_name)
  from information_schema.columns c join pg_tables p on p.schemaname = 'public' and p.tablename = c.table_name
  where c.table_schema = 'public' and c.ordinal_position = 1 order by c.table_name \\gexec" | pg "$(valor AUTH_DB_NAME)"
pg "$(valor TAG_DB_NAME)" <<'SQL'
select 'postgres:tag_db.zona', case when lote = 'datos-demo' then 'simulado' else 'propio' end, id, md5(t::text) from zona t;
select 'postgres:tag_db.objeto_campo', case when lote = 'datos-demo' then 'simulado' else 'propio' end, id, md5(t::text) from objeto_campo t;
select 'postgres:tag_db.etiqueta', case when o.lote = 'datos-demo' then 'simulado' else 'propio' end, t.id, md5(t::text) from etiqueta t join objeto_campo o on o.id = t.objeto_id;
select 'postgres:tag_db.movimiento_objeto', case when o.lote = 'datos-demo' then 'simulado' else 'propio' end, t.id, md5(t::text) from movimiento_objeto t join objeto_campo o on o.id = t.objeto_id;
select 'postgres:tag_db.lote_qr', 'propio', id, md5(t::text) from lote_qr t;
SQL
