# Datos de demostración (SIMULADOS) en el stack local. Ver docs/DATOS-DEMO.md.
# Requiere el stack levantado (docker compose up -d --build), las 22 fotos de datos-demo/fotos y las claves
# DEMO_CLAVE_* en .env. Crea las 50 cuentas inventadas y no imprime contraseñas, tokens ni firmas.
# Ejecutar desde la raíz del proyecto:
#   powershell -ExecutionPolicy Bypass -File scripts/datos-demo.ps1 resembrar
#   ... resembrar -FechaFin 2027-01-15    los datos terminan ese día (hoy o antes)
#   ... simular -FechaFin 2027-01-15      enseña qué saldría, sin escribir; admite fechas futuras
#   ... verificar                         comprueba que los números coinciden en todas las pantallas
param(
  [Parameter(Mandatory = $true, Position = 0)]
  [ValidateSet('sembrar', 'resembrar', 'simular', 'verificar', 'estado', 'borrar')]
  [string]$Accion,
  [ValidatePattern('^(\d{4}-\d{2}-\d{2})?$')]
  [string]$FechaFin = '',
  # Vuelve a pedir el pronóstico y la lluvia aunque ya estén guardados para esa fecha
  [switch]$ActualizarEntradas,
  [string]$UrlAuth = 'http://localhost:8081'
)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

# Los nombres llevan tildes y eñes: UTF-8 sin BOM al pasar datos entre contenedores
$OutputEncoding = New-Object Text.UTF8Encoding $false
[Console]::OutputEncoding = $OutputEncoding

$FOTOS = 'datos-demo/fotos'
$EN_CONTENEDOR = '/tmp/fotos-demo'
$ENTRADAS = 'datos-demo/entradas'
# SEMANAS_DEMO de inspection-service
$SEMANAS = 17

# Ejecuta la CLI de un servicio y devuelve su línea de resultado (JSON). $Entrada va por stdin.
function Invoke-Cli($Servicio, $Cual, $Entrada) {
  $argumentos = @('compose', 'exec', '-T', '-e', 'DATOS_DEMO=si', $Servicio, 'node', 'dist/demo/cli.js', $Cual)
  # Siempre con entrada propia: si no, docker se queda con lo que se teclee para la confirmación
  $salida = "$Entrada" | & docker @argumentos
  if ($LASTEXITCODE -ne 0) { throw "$Servicio no pudo '$Cual' (el motivo está arriba)" }
  @($salida) | Where-Object { $_ -like '{*' } | Select-Object -Last 1
}

function Show-Estado {
  $campo = Invoke-Cli 'tag-service' 'estado' | ConvertFrom-Json
  $inspeccion = Invoke-Cli 'inspection-service' 'estado' | ConvertFrom-Json
  Write-Host "Lote datos-demo: $($campo.zonas) zonas y $($campo.objetos) ovitrampas en tag-service;"
  Write-Host "  $($inspeccion.trampas) ovitrampas, $($inspeccion.inspecciones) inspecciones y $($inspeccion.reportes) reportes en inspection-service."
  if ($inspeccion.ajenas -gt 0) {
    Write-Warning "$($inspeccion.ajenas) inspecciones hechas a mano sobre ovitrampas de demostración: no llevan la marca y no se borran."
  }
}

# Pronóstico y lluvia de esas semanas: se guardan para que repetir la fecha dé los mismos datos.
# Los de una fecha futura no: ese día habrá pronóstico y lluvia más recientes.
function Get-Entradas($Fecha) {
  $archivo = Join-Path $ENTRADAS "$Fecha.json"
  if ((Test-Path $archivo) -and -not $ActualizarEntradas) {
    $guardadas = [IO.File]::ReadAllText((Resolve-Path $archivo).Path)
    if (@(($guardadas | ConvertFrom-Json).semanas).Count -eq $SEMANAS) {
      Write-Host "  Pronóstico y lluvia guardados en $archivo (con -ActualizarEntradas se vuelven a pedir)."
      return $guardadas
    }
    Write-Host "  $archivo es de una historia de otra duración: se vuelven a pedir."
  }
  $json = Invoke-Cli 'inspection-service' 'entradas' ('{"fecha_fin":"' + $Fecha + '"}')
  if (-not $json) { throw 'No se obtuvieron el pronóstico y la lluvia' }
  if ($Fecha -gt $hoy) { return $json }
  New-Item -ItemType Directory -Force $ENTRADAS | Out-Null
  [IO.File]::WriteAllText((Join-Path (Resolve-Path $ENTRADAS).Path "$Fecha.json"), $json, $OutputEncoding)
  Write-Host "  Pronóstico y lluvia guardados en $archivo."
  $json
}

# Qué falta en la carpeta de fotos. inspection-service lo vuelve a comprobar antes de borrar nada.
function Get-FotosQueFaltan {
  $nombres = @(Get-ChildItem $FOTOS -File | Where-Object { $_.Extension -in '.jpg', '.jpeg', '.png', '.webp' } | ForEach-Object { $_.BaseName })
  $debidas = @('llanta', 'tanque', 'recipiente', 'maceta', 'botella', 'canaleta' | ForEach-Object { "$_-1"; "$_-2"; "$_-3" }) + @(1..4 | ForEach-Object { "ovitrampa-$_" })
  @($debidas | Where-Object { $_ -notin $nombres })
}

function Show-Semanas($Semanas) {
  foreach ($s in $Semanas) {
    $lluvia = if ($null -eq $s.lluvia_mm) { 'sin dato de lluvia' } else { "$($s.lluvia_mm) mm de lluvia 2 y 3 semanas antes" }
    $cuenta = if ($null -ne $s.lecturas) { ": $($s.lecturas) lecturas, $($s.con_huevos) con huevos" } else { '' }
    Write-Host ("  semana {0}: riesgo {1}, {2}{3}" -f $(if ($s.semana) { $s.semana } else { $s.id }), $s.nivel, $lluvia, $cuenta)
  }
}

# Lo que se va a borrar, base por base, y la pregunta. Solo sigue si la respuesta es SI.
function Confirm-Borrado($Aviso) {
  $p = Invoke-Cli 'inspection-service' 'previa' | ConvertFrom-Json
  $i = $p.inspection_db; $n = $p.notification_db; $g = $p.vectortrack_geolab; $c = $p.se_conserva
  Write-Host ''
  Write-Host 'SE VA A BORRAR (solo lo simulado, lote datos-demo):'
  Write-Host "  inspection_db       $($i.inspecciones) inspecciones, $($i.reportes) reportes, $($i.fotos) fotos y $($i.auditoria) registros de auditoría"
  Write-Host "  notification_db     $($n.alertas) alertas y $($n.positivas) lecturas positivas"
  Write-Host "  vectortrack_epi     $($p.vectortrack_epi.conteos) conteos de huevos"
  Write-Host "  vectortrack_geolab  $($g.barrios) barrios, $($g.ovitrampas) ovitrampas, $($g.focos) focos, $($g.viviendas) viviendas y $($g.intervenciones) intervenciones"
  Write-Host "  $Aviso"
  Write-Host "SE CONSERVA: datos reales, modelo, cuentas y lo hecho a mano ($($c.ovitrampas) ovitrampas, $($c.inspecciones) inspecciones, $($c.reportes) reportes y $($c.alertas) alertas)."
  Write-Host ''
  if ((Read-Host 'Escribe SI para borrar y seguir') -cne 'SI') {
    Write-Host 'Cancelado: no se cambió nada.'
    return $false
  }
  $true
}

# Las alertas y los indicadores llegan por eventos: el servicio espera a que estén al día
function Test-Numeros {
  $v = Invoke-Cli 'inspection-service' 'verificar' | ConvertFrom-Json
  foreach ($c in $v.controles) { Write-Host ("  [{0}] {1}: {2}" -f $(if ($c.ok) { 'bien' } else { 'MAL' }), $c.nombre, $c.detalle) }
  Write-Host "  Aparte, hecho a mano: $($v.aparte.ovitrampas) ovitrampas, $($v.aparte.inspecciones) inspecciones y $($v.aparte.alertas) alertas."
  if (-not $v.ok) { throw 'Los números no coinciden (ver arriba). Si el panel estaba abierto al sembrar, espera 5 minutos y repite con verificar.' }
}

if ($Accion -eq 'estado') { Show-Estado; return }
if ($Accion -eq 'verificar') { Test-Numeros; return }

$hoy = [DateTime]::UtcNow.AddHours(-5).ToString('yyyy-MM-dd')
$fecha = if ($FechaFin) { $FechaFin } else { $hoy }

if ($Accion -eq 'simular') {
  $manifiesto = Invoke-Cli 'tag-service' 'manifiesto'
  $entradas = Get-Entradas $fecha
  $r = Invoke-Cli 'inspection-service' 'simular' ('{"manifiesto":' + $manifiesto + ',"fecha_fin":"' + $fecha + '","entradas":' + $entradas + '}') | ConvertFrom-Json
  Write-Host "SIMULACIÓN hasta el $fecha (no se escribió nada en las bases). Huella: $($r.huella)"
  Show-Semanas $r.semanas
  foreach ($c in $r.cantones) { Write-Host ("  {0}: {1} lecturas, {2} con huevos, {3} huevos" -f $c.canton, $c.lecturas, $c.con_huevos, $c.huevos) }
  foreach ($t in $r.tecnicos) { Write-Host ("  {0}: {1} ovitrampas, {2} visitas" -f $t.tecnico, $t.ovitrampas, $t.lecturas) }
  Write-Host "  $($r.reportes) reportes ($($r.reportes_con_foto) con foto), $($r.lecturas_con_foto) visitas con foto y $(@($r.intervenciones).Count) intervenciones."
  foreach ($aviso in $r.avisos) { Write-Warning $aviso }
  return
}

if ($Accion -eq 'borrar') {
  Show-Estado
  if (-not (Confirm-Borrado 'También las zonas y ovitrampas simuladas, con sus QR (tag_db). Volver a sembrar crea los mismos códigos.')) { return }
  Write-Host 'Borrando solo lo marcado con el lote datos-demo...'
  $inspeccion = Invoke-Cli 'inspection-service' 'borrar' | ConvertFrom-Json
  $campo = Invoke-Cli 'tag-service' 'borrar' | ConvertFrom-Json
  Write-Host "Borrado: $($inspeccion.inspecciones) inspecciones, $($inspeccion.reportes) reportes, $($inspeccion.fotos) fotos, $($campo.zonas) zonas y $($campo.objetos) ovitrampas."
  if (@($campo.conservadas).Count -gt 0) {
    Write-Warning "Zonas que se conservan porque tienen objetos sin la marca: $(@($campo.conservadas) -join ', ')"
  }
  Write-Host 'La geobase vuelve a ser la de Machala.'
  return
}

# --- sembrar y resembrar: reemplazan el lote entero; las lecturas terminan en la fecha elegida ---
if ($fecha -gt $hoy) { throw "El $fecha aún no llega y el panel usa el reloj real. Usa 'simular' para ver qué saldría y 'resembrar' ese día." }
$faltan = @(Get-FotosQueFaltan)
if ($faltan.Count) { throw "Faltan fotos en ${FOTOS}: $($faltan -join ', '). No se borró ni se cambió nada." }
& "$PSScriptRoot\cuentas-demo.ps1" -Altas @{} -Comprobar
$diaSemana = [DateTime]::ParseExact($fecha, 'yyyy-MM-dd', $null).DayOfWeek
if ($diaSemana -in 'Sunday', 'Monday') { Write-Warning 'En domingo o lunes la semana en curso aún no tiene visitas: conviene una fecha de miércoles a sábado.' }
if (-not (Confirm-Borrado 'Se vuelven a crear con las fechas nuevas. Las ovitrampas simuladas conservan su id y su QR.')) { return }
Write-Host '1. Personas inventadas y sesión de un técnico'
$sinFirmas = Invoke-Cli 'tag-service' 'manifiesto'
$calendario = Invoke-Cli 'inspection-service' 'calendario' ('{"manifiesto":' + $sinFirmas + ',"fecha_fin":"' + $fecha + '"}') | ConvertFrom-Json
$personas = & "$PSScriptRoot\cuentas-demo.ps1" -Altas $calendario.altas -UrlAuth $UrlAuth
# Quién instaló cada ovitrampa: tag-service guarda el id de la cuenta
$instalaciones = @($calendario.instalaciones | ForEach-Object {
  @{ objeto_id = $_.objeto_id; usuario_id = $personas[$_.tecnico]; en = $_.en; precision = $_.precision }
})
# Entre paréntesis: PowerShell 5.1 pasa la lista entera como un solo objeto
$tecnico = (([IO.File]::ReadAllText("$PSScriptRoot\personas-demo.json") | ConvertFrom-Json) | Where-Object { $_.clave -eq 'sim-tecnico-1' }).correo
$clave = ([IO.File]::ReadAllLines((Resolve-Path '.env').Path) | Where-Object { $_ -match '^\s*DEMO_CLAVE_TECNICOS=' } | Select-Object -Last 1).Split('=', 2)[1].Trim().Trim('"', "'")
$cuerpo = @{ email = $tecnico; password = $clave } | ConvertTo-Json -Compress
try {
  # En bytes UTF-8 para que las tildes y eñes lleguen tal cual
  $token = (Invoke-RestMethod -Method Post -Uri "$UrlAuth/api/auth/login" -ContentType 'application/json' -Body ([Text.Encoding]::UTF8.GetBytes($cuerpo))).accessToken
} catch {
  throw 'No se pudo entrar con el primer técnico. Si cambiaste DEMO_CLAVE_TECNICOS después de crear las cuentas, vuelve a la anterior.'
} finally {
  Remove-Variable clave, cuerpo
}

Get-ChildItem $FOTOS -File | Where-Object { $_.Extension -in '.heic', '.heif' } | ForEach-Object {
  Write-Warning "$($_.Name): HEIC no sirve; expórtala como JPEG."
}

Write-Host "2. Fotos y datos de partida hasta el $fecha"
$entradas = Get-Entradas $fecha
docker compose exec -T -u root inspection-service rm -rf $EN_CONTENEDOR
docker compose cp "$FOTOS/." "inspection-service:$EN_CONTENEDOR"
if ($LASTEXITCODE -ne 0) { throw 'No se pudieron copiar las fotos al contenedor' }

try {
  Write-Host '3. Zonas, ovitrampas y etiquetas QR (tag-service)'
  $manifiesto = Invoke-Cli 'tag-service' 'sembrar' (@{ instalaciones = $instalaciones } | ConvertTo-Json -Depth 4 -Compress)
  if (-not $manifiesto) { throw 'tag-service no devolvió el manifiesto' }

  Write-Host '4. Inspecciones, reportes y geobase según el pronóstico (inspection-service)'
  $peticion = '{"manifiesto":' + $manifiesto + ',"token":' + ($token | ConvertTo-Json) + ',"fecha_fin":"' + $fecha + '","entradas":' + $entradas + ',"personas":' + ($personas | ConvertTo-Json -Compress) + '}'
  $r = Invoke-Cli 'inspection-service' 'sembrar' $peticion | ConvertFrom-Json
} finally {
  docker compose exec -T -u root inspection-service rm -rf $EN_CONTENEDOR
}

Write-Host ''
Write-Host 'Pronóstico y lluvia reales usados (sin cambiarlos):'
Show-Semanas ($entradas | ConvertFrom-Json).semanas
Write-Host "Sembrado (SIMULADO): $($r.trampas) ovitrampas, $($r.inspecciones) inspecciones, $($r.reportes) reportes y $($r.intervenciones) intervenciones. Huella: $($r.huella)"
foreach ($aviso in $r.avisos) { Write-Warning $aviso }
Write-Host 'Comprobando que los números coinciden en todas las pantallas...'
Test-Numeros
