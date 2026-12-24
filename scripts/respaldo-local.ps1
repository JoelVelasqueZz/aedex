# Respaldo del stack LOCAL en respaldos/<fecha> (ignorado por git). Solo lee: no cambia nada.
# Para producción está scripts/respaldo.sh.
#   powershell -ExecutionPolicy Bypass -File scripts/respaldo-local.ps1
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

$BASES_MONGO = 'inspection_db', 'vectortrack_geolab', 'notification_db', 'vectortrack_epi', 'vectortrack_datos', 'vectortrack_ml'
$destino = Join-Path (Get-Location) ('respaldos\' + (Get-Date).ToUniversalTime().ToString('yyyyMMddTHHmmssZ'))
New-Item -ItemType Directory -Force $destino | Out-Null

function Invoke-Docker { & docker @args; if ($LASTEXITCODE -ne 0) { throw "Falló: docker $($args -join ' ')" } }

Write-Host '== MongoDB'
foreach ($db in $BASES_MONGO) {
  Invoke-Docker exec mongo1 mongodump --quiet --host 'rs0/mongo1:27018,mongo2:27019,mongo3:27020' --db $db --archive=/tmp/respaldo.gz --gzip
  Invoke-Docker cp mongo1:/tmp/respaldo.gz "$destino\mongo-$db.archive.gz"
}
Invoke-Docker exec mongo1 rm -f /tmp/respaldo.gz

Write-Host '== PostgreSQL'
# Sin comillas dobles dentro de los argumentos: PowerShell 5.1 se las come
$bases = @("select datname from pg_database where not datistemplate and datname <> 'postgres'" |
    & docker exec -i postgres sh -c 'psql -U $POSTGRES_USER -d postgres -X -At')
if ($LASTEXITCODE -ne 0 -or $bases.Count -eq 0) { throw 'No se encontraron las bases de PostgreSQL' }
foreach ($db in $bases) {
  Invoke-Docker exec -e "DB=$db" postgres sh -c 'pg_dump -U $POSTGRES_USER -Fc -f /tmp/respaldo.dump $DB'
  Invoke-Docker cp postgres:/tmp/respaldo.dump "$destino\postgres-$db.dump"
}
Invoke-Docker exec postgres rm -f /tmp/respaldo.dump

Write-Host '== Redis'
# La contraseña ya está en REDISCLI_AUTH dentro del contenedor
Invoke-Docker exec redis redis-cli --rdb /tmp/respaldo.rdb | Out-Null
Invoke-Docker cp redis:/tmp/respaldo.rdb "$destino\redis.rdb"
Invoke-Docker exec redis rm -f /tmp/respaldo.rdb

Write-Host '== Volúmenes (modelos y caché de descargas)'
foreach ($v in 'ml-modelos', 'datos-cache') {
  Invoke-Docker run --rm -v "vectortrack_${v}:/v:ro" -v "${destino}:/d" redis:7-alpine tar czf "/d/volumen-$v.tgz" -C /v .
}

Write-Host '== Conteos'
# Con archivo y no con --eval: PowerShell 5.1 se come las comillas de los argumentos
$js = @'
for (const n of process.env.BASES.split(' ')) {
  const d = db.getSiblingDB(n);
  d.getCollectionNames().filter((c) => !c.startsWith('system.')).sort()
    .forEach((c) => print('mongo ' + n + '.' + c + ' ' + d.getCollection(c).countDocuments({})));
}
'@
$temporal = Join-Path $destino 'contar.js'
[IO.File]::WriteAllText($temporal, $js)
Invoke-Docker cp $temporal mongo1:/tmp/contar.js
$conteos = @(Invoke-Docker exec -e "BASES=$($BASES_MONGO -join ' ')" mongo1 mongosh --port 27018 --quiet --file /tmp/contar.js)
Remove-Item $temporal
$sql = "select format('select %L, count(*) from %I.%I', 'postgres ' || current_database() || '.' || schemaname || '.' || tablename, schemaname, tablename) from pg_tables where schemaname not in ('pg_catalog', 'information_schema') order by 1 \gexec"
foreach ($db in $bases) {
  $conteos += $sql | & docker exec -i -e "DB=$db" postgres sh -c 'psql -U $POSTGRES_USER -d $DB -X -At'
  if ($LASTEXITCODE -ne 0) { throw "No se pudo contar $db" }
}
$conteos | Set-Content -Encoding ascii "$destino\conteos.txt"

Get-ChildItem $destino -File | ForEach-Object { '{0}  {1}' -f (Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLower(), $_.Name } |
  Set-Content -Encoding ascii "$destino\SHA256SUMS"
$total = (Get-ChildItem $destino -File | Measure-Object Length -Sum).Sum / 1MB
Write-Host ("Respaldo en {0} ({1:N1} MB)" -f $destino, $total)
