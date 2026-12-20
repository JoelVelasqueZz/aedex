# Datos de demostración (SIMULADOS) en el stack local. Ver docs/DATOS-DEMO.md.
# Requiere el stack levantado (docker compose up -d --build) y la cuenta tecnico.demo.
# No lee .env, no crea cuentas y no imprime contraseñas, tokens ni firmas.
# Ejecutar desde la raíz del proyecto:
#   powershell -ExecutionPolicy Bypass -File scripts/datos-demo.ps1 resembrar
param(
  [Parameter(Mandatory = $true, Position = 0)]
  [ValidateSet('sembrar', 'resembrar', 'estado', 'borrar')]
  [string]$Accion,
  [string]$TecnicoEmail = 'tecnico.demo@vectortrack.local'
)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

# Los nombres llevan tildes y eñes: UTF-8 sin BOM al pasar datos entre contenedores
$OutputEncoding = New-Object Text.UTF8Encoding $false
[Console]::OutputEncoding = $OutputEncoding

$FOTOS = 'datos-demo/fotos'
$EN_CONTENEDOR = '/tmp/fotos-demo'

# Ejecuta la CLI de un servicio y devuelve su línea de resultado (JSON). $Entrada va por stdin.
function Invoke-Cli($Servicio, $Cual, $Entrada) {
  $argumentos = @('compose', 'exec', '-T', '-e', 'DATOS_DEMO=si', $Servicio, 'node', 'dist/demo/cli.js', $Cual)
  if ($null -ne $Entrada) { $salida = $Entrada | & docker @argumentos }
  else { $salida = & docker @argumentos }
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

if ($Accion -eq 'estado') { Show-Estado; return }

if ($Accion -eq 'borrar') {
  Show-Estado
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

# --- sembrar y resembrar: reemplazan el lote entero con fechas de la semana actual ---
Write-Host '1. Sesión del técnico de demostración'
# La contraseña no es un parámetro (quedaría en el historial): variable de la sesión o se pide sin eco
$clave = $env:DEMO_TECNICO_CLAVE
if (-not $clave) {
  $segura = Read-Host -AsSecureString "Contraseña de $TecnicoEmail"
  $clave = (New-Object Net.NetworkCredential('', $segura)).Password
}
if (-not $clave) { throw 'Falta la contraseña de la cuenta de demostración (ver docs/DATOS-DEMO.md)' }
$cuerpo = @{ email = $TecnicoEmail; password = $clave } | ConvertTo-Json -Compress
try {
  # En bytes UTF-8 para que las tildes y eñes lleguen tal cual
  $token = (Invoke-RestMethod -Method Post -Uri 'http://localhost:8081/api/auth/login' -ContentType 'application/json' -Body ([Text.Encoding]::UTF8.GetBytes($cuerpo))).accessToken
} catch {
  throw "No se pudo entrar con la cuenta de demostración. Revisa la contraseña, que el stack esté levantado y que la cuenta exista (scripts/demo-inspeccion.ps1)."
} finally {
  Remove-Variable clave, cuerpo
}

Get-ChildItem $FOTOS -File | Where-Object { $_.Extension -in '.heic', '.heif' } | ForEach-Object {
  Write-Warning "$($_.Name): HEIC no sirve; expórtala como JPEG."
}

Write-Host '2. Fotos'
docker compose exec -T -u root inspection-service rm -rf $EN_CONTENEDOR
docker compose cp "$FOTOS/." "inspection-service:$EN_CONTENEDOR"
if ($LASTEXITCODE -ne 0) { throw 'No se pudieron copiar las fotos al contenedor' }

try {
  Write-Host '3. Zonas, ovitrampas y etiquetas QR (tag-service)'
  $manifiesto = Invoke-Cli 'tag-service' 'sembrar'
  if (-not $manifiesto) { throw 'tag-service no devolvió el manifiesto' }

  Write-Host '4. Inspecciones, reportes y geobase según el pronóstico (inspection-service)'
  $peticion = '{"manifiesto":' + $manifiesto + ',"token":' + ($token | ConvertTo-Json) + '}'
  $r = Invoke-Cli 'inspection-service' 'sembrar' $peticion | ConvertFrom-Json
} finally {
  docker compose exec -T -u root inspection-service rm -rf $EN_CONTENEDOR
}

Write-Host ''
Write-Host 'Pronóstico de El Oro usado (ml-service, sin cambiarlo):'
foreach ($s in $r.semanas) { Write-Host ("  semana {0}: {1} ({2} casos estimados)" -f $s.semana, $s.nivel, [math]::Round($s.casos, 1)) }
Write-Host "Sembrado (SIMULADO): $($r.trampas) ovitrampas, $($r.inspecciones) inspecciones y $($r.reportes) reportes."
foreach ($aviso in $r.avisos) { Write-Warning $aviso }
Write-Host 'Las alertas, los indicadores y el ranking se actualizan solos en unos segundos.'
