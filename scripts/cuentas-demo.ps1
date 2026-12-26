# Cuentas de las personas inventadas (scripts/personas-demo.json) en el stack LOCAL.
# Lo llama datos-demo.ps1: crea las que falten, les pone su fecha de alta y devuelve el id de cada clave.
# Lee ADMIN_* y DEMO_CLAVE_* de .env; no imprime contraseñas ni tokens. Nunca toca una cuenta que no sea @example.com.
param(
  # Fecha de alta de cada clave: lo que devuelve `calendario` de inspection-service
  [Parameter(Mandatory = $true)] $Altas,
  # Solo comprueba que las claves de .env sirven
  [switch]$Comprobar,
  [string]$UrlAuth = 'http://localhost:8081'
)
$ErrorActionPreference = 'Stop'
$UTF8 = New-Object Text.UTF8Encoding $false
$OutputEncoding = $UTF8
[Console]::OutputEncoding = $UTF8
$raiz = Split-Path $PSScriptRoot -Parent

$entorno = @{}
[IO.File]::ReadAllLines("$raiz\.env") | Where-Object { $_ -match '^\s*[A-Z_0-9]+=' } | ForEach-Object {
  $k, $v = $_.Split('=', 2); $entorno[$k.Trim()] = $v.Trim().Trim('"', "'")
}
$VARIABLE = @{ SUPERVISOR = 'DEMO_CLAVE_SUPERVISORES'; TECNICO = 'DEMO_CLAVE_TECNICOS'; CIUDADANO = 'DEMO_CLAVE_CIUDADANOS' }
$malas = @($VARIABLE.Values | Where-Object { $n = $UTF8.GetByteCount([string]$entorno[$_]); $n -lt 8 -or $n -gt 72 } | Sort-Object)
if ($malas.Count) { throw "Escribe en .env una clave de 8 a 72 caracteres en: $($malas -join ', ')" }
if ($Comprobar) { return }

function Send-Json($Metodo, $Ruta, $Cuerpo, $Token) {
  $p = @{ Method = $Metodo; Uri = "$UrlAuth/api/auth/$Ruta"; ContentType = 'application/json; charset=utf-8' }
  if ($Cuerpo) { $p.Body = $UTF8.GetBytes(($Cuerpo | ConvertTo-Json -Compress)) }
  if ($Token) { $p.Headers = @{ Authorization = "Bearer $Token" } }
  Invoke-RestMethod @p
}
function Invoke-Sql($Sql) {
  $r = $Sql | & docker exec -i postgres sh -c 'psql -U $POSTGRES_USER -d auth_db -X -At -v ON_ERROR_STOP=1'
  if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL no aceptó la consulta (el motivo está arriba)' }
  @($r)
}
function Get-Cuentas {
  $mapa = @{}
  foreach ($f in (Invoke-Sql "SELECT email || '|' || id || '|' || rol FROM usuario WHERE email LIKE '%@example.com';")) {
    $email, $id, $rol = $f.Split('|'); $mapa[$email] = @{ id = [long]$id; rol = $rol }
  }
  $mapa
}

$personas = [IO.File]::ReadAllText("$raiz\scripts\personas-demo.json", $UTF8) | ConvertFrom-Json
$hay = Get-Cuentas
$faltan = @($personas | Where-Object { -not $hay.ContainsKey($_.correo) })
if ($faltan.Count) {
  try { $admin = (Send-Json Post 'login' @{ email = $entorno.ADMIN_EMAIL; password = $entorno.ADMIN_PASSWORD }).accessToken } catch { $admin = $null }
  if (-not $admin) { throw 'No se pudo entrar con ADMIN_EMAIL y ADMIN_PASSWORD de .env (o esa cuenta pide el segundo paso)' }
  foreach ($p in $faltan) {
    $null = Send-Json Post 'users' @{ nombre = $p.nombre; email = $p.correo; password = $entorno[$VARIABLE[$p.rol]]; rol = $p.rol } $admin
  }
  $hay = Get-Cuentas
}

$ids = @{}
$sql = 'BEGIN;'
foreach ($p in $personas) {
  $cuenta = $hay[$p.correo]
  if (-not $cuenta -or $cuenta.rol -ne $p.rol) { throw "La cuenta de $($p.clave) no existe o tiene otro rol" }
  $alta = [string]$Altas.($p.clave)
  if ($alta -notmatch '^\d{4}-\d\d-\d\dT[\d:.]+Z$') { throw "Falta la fecha de alta de $($p.clave)" }
  $ids[$p.clave] = $cuenta.id
  $sql += "`nUPDATE usuario SET creado_en = '$alta' WHERE id = $($cuenta.id) AND email LIKE '%@example.com';"
}
$null = Invoke-Sql "$sql`nCOMMIT;"
Write-Host "  $($personas.Count) cuentas ($($faltan.Count) nuevas): 2 de supervisión, 8 técnicos y 40 de ciudadanía."
$ids
