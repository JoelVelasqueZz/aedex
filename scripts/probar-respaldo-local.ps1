# Prueba un respaldo de scripts/respaldo-local.ps1: comprueba las sumas, lo restaura en contenedores aparte y
# compara los conteos. No toca el stack ni sus volúmenes. Si todo cuadra, deja restauracion.txt en el respaldo.
#   powershell -ExecutionPolicy Bypass -File scripts/probar-respaldo-local.ps1 respaldos\<fecha>
param([Parameter(Mandatory = $true, Position = 0)][string]$Respaldo)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$Respaldo = (Resolve-Path $Respaldo).Path
$MONGO = 'aedex-prueba-mongo'; $PG = 'aedex-prueba-pg'
function Invoke-Docker { & docker @args; if ($LASTEXITCODE -ne 0) { throw "Falló: docker $($args -join ' ')" } }

foreach ($l in Get-Content (Join-Path $Respaldo 'SHA256SUMS')) {
  $suma, $nombre = $l -split '  ', 2
  if ((Get-FileHash (Join-Path $Respaldo $nombre) -Algorithm SHA256).Hash.ToLower() -ne $suma) { throw "Suma distinta: $nombre" }
}
Write-Host 'Sumas SHA-256: bien'

# La misma imagen que usa cada base en el stack
$imagenMongo = Invoke-Docker inspect -f '{{.Config.Image}}' mongo1
$imagenPg = Invoke-Docker inspect -f '{{.Config.Image}}' postgres
try {
  $null = Invoke-Docker run -d --rm --name $MONGO -v "${Respaldo}:/r:ro" $imagenMongo mongod --bind_ip_all
  # Clave de un contenedor desechable, sin puertos publicados
  $null = Invoke-Docker run -d --rm --name $PG -v "${Respaldo}:/r:ro" -e POSTGRES_PASSWORD=desechable $imagenPg
  foreach ($i in 1..60) {
    & docker exec $MONGO mongosh --quiet --eval 'db.version()' | Out-Null; $m = $LASTEXITCODE
    # Por TCP: durante el arranque inicial PostgreSQL solo escucha en el socket
    & docker exec $PG pg_isready -q -h 127.0.0.1; $p = $LASTEXITCODE
    if ($m -eq 0 -and $p -eq 0) { break }
    Start-Sleep 1
  }
  $conteos = @()
  foreach ($f in Get-ChildItem $Respaldo -Filter 'mongo-*.archive.gz') { Invoke-Docker exec $MONGO mongorestore --quiet --gzip "--archive=/r/$($f.Name)" }
  $bases = (Get-ChildItem $Respaldo -Filter 'mongo-*.archive.gz' | ForEach-Object { $_.Name -replace '^mongo-|\.archive\.gz$' }) -join ' '
  $js = @'
for (const n of process.env.BASES.split(' ')) {
  const d = db.getSiblingDB(n);
  d.getCollectionNames().filter((c) => !c.startsWith('system.')).forEach((c) => print('mongo ' + n + '.' + c + ' ' + d.getCollection(c).countDocuments({})));
}
'@
  $conteos += $js | & docker exec -i -e "BASES=$bases" $MONGO sh -c 'cat > /tmp/c.js && mongosh --quiet --file /tmp/c.js'
  foreach ($f in Get-ChildItem $Respaldo -Filter 'postgres-*.dump') {
    $db = $f.Name -replace '^postgres-|\.dump$'
    Invoke-Docker exec $PG createdb -U postgres $db
    Invoke-Docker exec $PG pg_restore -U postgres --no-owner --no-acl --exit-on-error -d $db "/r/$($f.Name)"
    $sql = "select format('select %L, count(*) from %I.%I', 'postgres ' || current_database() || '.' || schemaname || '.' || tablename, schemaname, tablename) from pg_tables where schemaname not in ('pg_catalog', 'information_schema') order by 1 \gexec"
    $conteos += $sql | & docker exec -i $PG psql -U postgres -d $db -X -At
  }
} finally { & docker rm -f $MONGO $PG | Out-Null }

$dif = @(Compare-Object (Get-Content (Join-Path $Respaldo 'conteos.txt') | Sort-Object) ($conteos | Sort-Object))
if ($dif.Count) { $dif | ForEach-Object { Write-Host "$($_.SideIndicator) $($_.InputObject)" }; throw 'Lo restaurado no coincide con los conteos del respaldo' }
"Restaurado y comparado el $((Get-Date).ToString('s')): $($conteos.Count) tablas y colecciones iguales" | Set-Content -Encoding ascii (Join-Path $Respaldo 'restauracion.txt')
Write-Host "Restauración de prueba: $($conteos.Count) tablas y colecciones con los mismos conteos."
