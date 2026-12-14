# Recorrido de punta a punta contra el stack local (docker compose up -d --build).
# Datos de DEMOSTRACION: tecnico, zona, ovitrampa e inspeccion simulados.
# Usa ADMIN_EMAIL / ADMIN_PASSWORD de .env. Ejecutar desde la raiz del proyecto:
#   powershell -ExecutionPolicy Bypass -File scripts/demo-inspeccion.ps1
param(
  [string]$TecnicoEmail = 'tecnico.demo@vectortrack.local',
  [string]$TecnicoClave = 'tecnico-demo-123',
  # Cuenta de demostracion para entrar al panel web
  [string]$SupervisorEmail = 'supervisor.demo@vectortrack.local',
  [string]$SupervisorClave = 'supervisor-demo-123'
)
$ErrorActionPreference = 'Stop'

$entorno = @{}
Get-Content .env | Where-Object { $_ -match '^\s*[A-Z_]+=' } | ForEach-Object {
  $k, $v = $_.Split('=', 2); $entorno[$k.Trim()] = $v.Trim()
}

$AUTH = 'http://localhost:8081/api/auth'
$TAG = 'http://localhost:8082/api'
$INSP = 'http://localhost:8083/api'

function Send-Json($Metodo, $Url, $Cuerpo, $Token) {
  $p = @{ Method = $Metodo; Uri = $Url; ContentType = 'application/json' }
  if ($Cuerpo) { $p.Body = ($Cuerpo | ConvertTo-Json -Depth 8 -Compress) }
  if ($Token) { $p.Headers = @{ Authorization = "Bearer $Token" } }
  Invoke-RestMethod @p
}
function Send-SiNoExiste($Url, $Cuerpo, $Token) {
  try { $null = Send-Json Post $Url $Cuerpo $Token }
  catch { if ($_.Exception.Response.StatusCode.value__ -ne 409) { throw } }
}

Write-Host '1. Sesion de administrador y tecnico'
$admin = (Send-Json Post "$AUTH/login" @{ email = $entorno.ADMIN_EMAIL; password = $entorno.ADMIN_PASSWORD }).accessToken
Send-SiNoExiste "$AUTH/users" @{ nombre = 'Tecnico Demo'; email = $TecnicoEmail; password = $TecnicoClave; rol = 'TECNICO' } $admin
Send-SiNoExiste "$AUTH/users" @{ nombre = 'Supervisor Demo'; email = $SupervisorEmail; password = $SupervisorClave; rol = 'SUPERVISOR' } $admin
$tecnico = (Send-Json Post "$AUTH/login" @{ email = $TecnicoEmail; password = $TecnicoClave }).accessToken

Write-Host '2. Zona, ovitrampa y etiqueta QR en tag-service'
$anillo = @(@(-79.97, -3.27), @(-79.94, -3.27), @(-79.94, -3.24), @(-79.97, -3.24), @(-79.97, -3.27))
Send-SiNoExiste "$TAG/zonas" @{ id = 'z-demo'; nombre = 'Zona demo'; parroquia = 'Machala'; geom = @{ type = 'Polygon'; coordinates = @(, $anillo) } } $admin
$objetos = Send-Json Get "$TAG/objetos?zona_id=z-demo&estado=ACTIVO" $null $admin
$trampa = @($objetos) | Where-Object { $_.nombre -eq 'OV-DEMO' } | Select-Object -First 1
if (-not $trampa) {
  $trampa = Send-Json Post "$TAG/objetos" @{ tipo = 'OVITRAMPA'; nombre = 'OV-DEMO'; zona_id = 'z-demo'; ubicacion = @{ type = 'Point'; coordinates = @(-79.9554, -3.2581) } } $admin
}
$etiqueta = Send-Json Post "$TAG/objetos/$($trampa.id)/etiquetas" @{ canal = 'QR' } $admin
$qr = Join-Path $env:TEMP 'vectortrack-qr-demo.png'
[IO.File]::WriteAllBytes($qr, [Convert]::FromBase64String($etiqueta.qr_png_base64))
Write-Host "   URL de la etiqueta: $($etiqueta.url)"
Write-Host "   QR: $qr"
Write-Host '   Ubicacion de la trampa: lat -3.2581, lng -79.9554'

Write-Host '3. Esperando la copia de lectura en inspection-service'
$listo = $false
foreach ($i in 1..20) {
  $lista = Send-Json Get "$INSP/trampas?zona_id=z-demo" $null $tecnico
  if (@($lista) | Where-Object { $_.objeto_id -eq $trampa.id }) { $listo = $true; break }
  Start-Sleep -Milliseconds 500
}
if (-not $listo) { throw 'La trampa no llego a inspection-service' }

Write-Host '4. Inspeccion con foto (enviada dos veces: la segunda no duplica)'
$id = [guid]::NewGuid().ToString()
$datos = Join-Path $env:TEMP 'vectortrack-datos.json'
$foto = Join-Path $env:TEMP 'vectortrack-foto.png'
$json = @{
  id = $id; objeto_id = $trampa.id; firma = $etiqueta.firma; canal = 'QR'
  timestamp = (Get-Date).ToUniversalTime().ToString('o'); gps = @{ lat = -3.2581; lng = -79.9554; precision = 8 }
  formulario = @{ estado = 'CON_AGUA'; huevos = 12; observaciones = 'Inspeccion de demostracion (simulada)' }
} | ConvertTo-Json -Depth 5 -Compress
[IO.File]::WriteAllText($datos, $json)
# Imagen PNG minima (1x1)
[IO.File]::WriteAllBytes($foto, [Convert]::FromBase64String('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='))
foreach ($intento in 1, 2) {
  $codigo = curl.exe -s -o NUL -w '%{http_code}' -H "Authorization: Bearer $tecnico" -F "datos=<$datos" -F "foto=@$foto;type=image/png" "$INSP/inspecciones"
  Write-Host "   envio $intento -> HTTP $codigo"
}

Write-Host '5. MongoDB (inspecciones, fotos, auditoria)'
$js = "const d = db.getSiblingDB('inspection_db'); printjson(d.inspecciones.findOne({_id:'$id'})); print('fotos en GridFS: ' + d.fs.files.countDocuments({'metadata.inspeccion_id':'$id'})); printjson(d.auditoria.find({inspeccion_id:'$id'},{_id:0}).toArray())"
docker compose exec -T mongo1 mongosh "mongodb://mongo1:27018,mongo2:27019,mongo3:27020/?replicaSet=rs0" --quiet --eval $js

Write-Host '6. Redis: ultimo evento de eventos:inspecciones'
docker compose exec -T redis redis-cli XREVRANGE eventos:inspecciones + - COUNT 1
