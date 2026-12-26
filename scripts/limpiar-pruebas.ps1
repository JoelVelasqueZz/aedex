# Quita del stack LOCAL los restos de pruebas: lo que no es de la siembra (lote datos-demo) ni un dato real.
#   powershell -ExecutionPolicy Bypass -File scripts/limpiar-pruebas.ps1 listar -Respaldo respaldos\<fecha>
#   powershell -ExecutionPolicy Bypass -File scripts/limpiar-pruebas.ps1 borrar -Respaldo respaldos\<fecha>
# `listar` solo lee y guarda la lista en <respaldo>\lista-borrado.txt. `borrar` exige que ese respaldo esté probado
# (scripts/probar-respaldo-local.ps1), que la lista siga siendo la misma y que se escriba SI.
# No toca casos, clima, pronóstico, parroquias, zonas canton-*, cuentas @example.com ni ADMIN_EMAIL.
param(
  [Parameter(Mandatory = $true, Position = 0)][ValidateSet('listar', 'borrar')][string]$Accion,
  [Parameter(Mandatory = $true)][string]$Respaldo
)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$OutputEncoding = New-Object Text.UTF8Encoding $false
[Console]::OutputEncoding = $OutputEncoding

$Respaldo = (Resolve-Path $Respaldo).Path
$ARCHIVO = Join-Path $Respaldo 'lista-borrado.txt'
# Las etiquetas OV-0001 a OV-0012: se quedan con su código y su QR, sin instalar
$LOTE_QR = 'ff32b337-138e-464f-95a2-d019dcd3a4a7'
$ZONAS = "'z-demo', 'z-machala-centro'"
$admin = ([IO.File]::ReadAllLines((Resolve-Path '.env').Path) | Where-Object { $_ -match '^\s*ADMIN_EMAIL=' } | Select-Object -Last 1).Split('=', 2)[1].Trim()
if ($admin -notmatch '^[^\s'']+@[^\s'']+$') { throw 'ADMIN_EMAIL de .env no parece un correo' }

$CUENTAS = "FROM usuario WHERE lower(email) <> lower('$admin') AND email NOT LIKE '%@example.com'"
$OBJETOS = "FROM objeto_campo WHERE lote IS NULL AND lote_qr_id IS DISTINCT FROM '$LOTE_QR'"
$RESERVA = "FROM objeto_campo WHERE lote IS NULL AND lote_qr_id = '$LOTE_QR'"

$JS = @'
const LOTE = { lote: { $ne: 'datos-demo' } };
const ARCHIVO = { 'metadata.lote': { $ne: 'datos-demo' } };
const PLAN = [
  ['inspection_db', 'reportes_ciudadanos', LOTE, (d) => `${d.tipo_criadero} de la cuenta ${d.usuario_id}, ${d.creado_en.toISOString()}`],
  ['inspection_db', 'fotos_reportes.files', ARCHIVO, (d) => `foto del reporte ${d.metadata?.reporte_id}`],
  ['inspection_db', 'inspecciones', LOTE, (d) => `visita a ${d.objeto_id} por la cuenta ${d.tecnico_id}, ${d.timestamp.toISOString()}`],
  ['inspection_db', 'fs.files', ARCHIVO, (d) => `foto de la visita ${d.metadata?.inspeccion_id}`],
  ['inspection_db', 'trampas', LOTE, (d) => `copia de ${d.nombre ?? 'sin nombre'}`],
  ['inspection_db', 'auditoria', LOTE, (d) => `${d.accion}, ${d.creado_en.toISOString()}`],
  ['notification_db', 'alertas', LOTE, (d) => `${d.regla} en ${d.zona_id}, ${d.ocurrida_en.toISOString()}`],
  ['notification_db', 'positivas', LOTE, (d) => `lectura con huevos en ${d.zona_id}`],
  ['vectortrack_epi', 'conteos_huevos', LOTE, (d) => `${d.huevos} huevos en ${d.meta?.zona_id}, ${d.timestamp.toISOString()}`],
  ['vectortrack_epi', 'zonas', { _id: { $in: ['z-demo', 'z-machala-centro'] } }, (d) => `copia de la zona ${d.nombre}`],
];
for (const [base, coleccion, filtro, describir] of PLAN) {
  const c = db.getSiblingDB(base).getCollection(coleccion);
  if (process.env.ACCION !== 'borrar') {
    c.find(filtro).toArray().map((d) => `${base}.${coleccion} | ${d._id} | ${describir(d)}`).sort().forEach((l) => print(l));
    continue;
  }
  if (coleccion.endsWith('.files')) {
    const ids = c.find(filtro, { projection: { _id: 1 } }).toArray().map((d) => d._id);
    db.getSiblingDB(base).getCollection(coleccion.replace('.files', '.chunks')).deleteMany({ files_id: { $in: ids } });
  }
  print(`${base}.${coleccion}: ${c.deleteMany(filtro).deletedCount}`);
}
'@

function Invoke-Mongo($Cual) {
  $temporal = [IO.Path]::GetTempFileName()
  [IO.File]::WriteAllText($temporal, $JS, $OutputEncoding)
  try {
    & docker cp $temporal mongo1:/tmp/limpiar.js | Out-Null
    $r = & docker exec -e "ACCION=$Cual" mongo1 mongosh 'mongodb://mongo1:27018,mongo2:27019,mongo3:27020/?replicaSet=rs0' --quiet --file /tmp/limpiar.js
    if ($LASTEXITCODE -ne 0) { throw "MongoDB no pudo $Cual (el motivo está arriba)" }
  } finally { Remove-Item $temporal; & docker exec -u root mongo1 rm -f /tmp/limpiar.js }
  @($r)
}
function Invoke-Sql($Base, $Sql) {
  $r = $Sql | & docker exec -i -e "DB=$Base" postgres sh -c 'psql -U $POSTGRES_USER -d $DB -X -At -v ON_ERROR_STOP=1'
  if ($LASTEXITCODE -ne 0) { throw "PostgreSQL no aceptó la consulta en $Base (el motivo está arriba)" }
  @($r)
}

function Get-Lista {
  Invoke-Sql 'auth_db' "SELECT 'auth_db.usuario | ' || id || ' | ' || rol || ' ' || nombre || ' <' || email || '>' $CUENTAS ORDER BY id;"
  Invoke-Sql 'tag_db' @"
SELECT 'tag_db.objeto_campo | ' || id || ' | ' || nombre || ', ' || estado $OBJETOS ORDER BY nombre;
SELECT 'tag_db.etiqueta | ' || e.id || ' | ' || e.canal || ' de ' || o.nombre FROM etiqueta e JOIN (SELECT id, nombre $OBJETOS) o ON o.id = e.objeto_id ORDER BY o.nombre, e.id;
SELECT 'tag_db.movimiento_objeto | ' || m.id || ' | ' || m.tipo || ' de ' || o.nombre FROM movimiento_objeto m JOIN objeto_campo o ON o.id = m.objeto_id WHERE o.lote IS NULL ORDER BY o.nombre, m.registrado_en, m.id;
SELECT 'tag_db.lote_qr | ' || id || ' | ' || cantidad || ' etiquetas, ' || coalesce(nota, 'sin nota') FROM lote_qr WHERE id <> '$LOTE_QR' ORDER BY creado_en, id;
SELECT 'tag_db.zona | ' || id || ' | ' || nombre FROM zona WHERE id IN ($ZONAS) ORDER BY id;
SELECT 'SE CONSERVA sin instalar | ' || id || ' | ' || nombre || ', ahora ' || estado $RESERVA ORDER BY nombre;
"@
  Invoke-Mongo 'listar'
}

function Show-Resumen($Lineas) {
  $Lineas | Group-Object { $_.Split('|')[0].Trim() } | ForEach-Object { Write-Host ("  {0,5}  {1}" -f $_.Count, $_.Name) }
}

$lista = @(Get-Lista)
if ($Accion -eq 'listar') {
  [IO.File]::WriteAllLines($ARCHIVO, $lista, $OutputEncoding)
  Show-Resumen $lista
  Write-Host "Lista completa en $ARCHIVO. No se cambió nada."
  return
}

if (-not (Test-Path (Join-Path $Respaldo 'restauracion.txt'))) { throw 'Ese respaldo no está probado: scripts/probar-respaldo-local.ps1' }
foreach ($l in Get-Content (Join-Path $Respaldo 'SHA256SUMS')) {
  $suma, $nombre = $l -split '  ', 2
  if ((Get-FileHash (Join-Path $Respaldo $nombre) -Algorithm SHA256).Hash.ToLower() -ne $suma) { throw "El respaldo está dañado: $nombre" }
}
if (-not (Test-Path $ARCHIVO)) { throw 'Falta la lista: ejecuta antes listar' }
if (($lista -join "`n") -cne ([IO.File]::ReadAllLines($ARCHIVO) -join "`n")) { throw 'Los datos cambiaron desde la lista: haz otro respaldo y vuelve a listar' }
Write-Host 'SE VA A BORRAR (lo de la lista):'
Show-Resumen $lista
if ((Read-Host 'Escribe SI para borrar') -cne 'SI') { Write-Host 'Cancelado: no se cambió nada.'; return }

Invoke-Mongo 'borrar'
Invoke-Sql 'tag_db' @"
BEGIN;
DELETE FROM movimiento_objeto WHERE objeto_id IN (SELECT id FROM objeto_campo WHERE lote IS NULL);
DELETE FROM etiqueta WHERE objeto_id IN (SELECT id $OBJETOS);
DELETE $OBJETOS;
UPDATE objeto_campo SET estado = 'SIN_INSTALAR', ubicacion = NULL, zona_id = NULL, instalado_en = NULL, actualizado_en = now()
 WHERE lote IS NULL AND lote_qr_id = '$LOTE_QR';
DELETE FROM lote_qr WHERE id <> '$LOTE_QR';
UPDATE lote_qr SET nota = 'Etiquetas de reserva' WHERE id = '$LOTE_QR';
DELETE FROM zona WHERE id IN ($ZONAS);
COMMIT;
"@
Invoke-Sql 'auth_db' "BEGIN; DELETE $CUENTAS; COMMIT;"
Write-Host 'Hecho. Ahora: scripts/datos-demo.ps1 resembrar'
