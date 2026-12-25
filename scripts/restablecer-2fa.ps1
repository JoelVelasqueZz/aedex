# Emergencia en el stack LOCAL: quita la verificacion en dos pasos de una cuenta cuando nadie puede
# restablecerla desde el panel (telefono y codigos perdidos, o SEGUNDO_FACTOR_CLAVE perdida).
# Muestra id y rol, solo sigue si escribes SI, lo anota y cierra las sesiones de esa cuenta.
# Para produccion: scripts/restablecer-2fa.sh
#   powershell -ExecutionPolicy Bypass -File scripts/restablecer-2fa.ps1
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

$archivo = if ($env:ENV_FILE) { $env:ENV_FILE } else { '.env' }
if (-not (Test-Path $archivo)) { throw "No existe $archivo" }
function Read-EnvValue($nombre) {
  $linea = Get-Content $archivo | Where-Object { $_ -match "^$nombre=" } | Select-Object -Last 1
  if ($linea) { $linea.Split('=', 2)[1].Trim() } else { '' }
}

$db = Read-EnvValue 'AUTH_DB_NAME'
if ($db -notmatch '^\w+$') { throw "Falta AUTH_DB_NAME en $archivo" }

$correo = (Read-Host 'Correo de la cuenta').Trim()
# Sin espacios ni comodines: el correo pasa como variable de psql dentro del contenedor
if ($correo -notmatch '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+$') { throw 'El correo no es valido' }

function Invoke-Psql($sql, $valor) {
  $r = $sql | & docker compose exec -T -e "DB=$db" -e "VALOR=$valor" postgres sh -c 'psql -U $POSTGRES_USER -d $DB -X -At -v ON_ERROR_STOP=1 -v valor=$VALOR'
  if ($LASTEXITCODE -ne 0) { throw 'No se pudo consultar PostgreSQL (esta el stack levantado?)' }
  $r
}
function Invoke-Redis {
  $r = & docker compose exec -T redis redis-cli @args
  if ($LASTEXITCODE -ne 0) { throw 'No se pudo llegar a Redis' }
  $r
}

# Sin comillas dobles en el SQL: PowerShell 5.1 se las come
$fila = Invoke-Psql "select id, rol, exists(select 1 from segundo_factor s where s.usuario_id = u.id) from usuario u where lower(email) = lower(:'valor');" $correo
if (-not $fila) { throw 'No hay ninguna cuenta con ese correo' }
$id, $rol, $activa = "$fila".Trim().Split('|')
if ($id -notmatch '^\d+$') { throw 'Respuesta inesperada de PostgreSQL' }
$estado = if ($activa -eq 't') { 'activada' } else { 'no activada' }
Write-Host "Cuenta $id, rol $rol, verificacion en dos pasos $estado."
if ((Read-Host 'Escribe SI para quitarla y cerrar sus sesiones') -cne 'SI') { Write-Host 'No se cambio nada.'; return }

# Una sola sentencia: borra (los codigos caen en cascada) y anota solo si habia algo que borrar
$null = Invoke-Psql 'with b as (delete from segundo_factor where usuario_id = :valor returning usuario_id) insert into segundo_factor_registro (usuario_id, actor_id, evento) select usuario_id, null, ''RESTABLECIDO'' from b;' $id

# La hora del mismo reloj que usa auth-service, no la de Windows
$segundos, $micros = Invoke-Redis TIME
$corte = [long]"$segundos".Trim() * 1000 + [long][math]::Floor([long]"$micros".Trim() / 1000)
$minutos = Read-EnvValue 'JWT_EXPIRATION_MINUTES'
if ($minutos -notmatch '^\d+$') { $minutos = 60 }
$null = Invoke-Redis SET "auth:corte:$id" "$corte" EX "$(([int]$minutos + 5) * 60)"
$null = Invoke-Redis DEL "auth:2fa:fallos:$id" "auth:2fa:alta:$id" "auth:2fa:diario:$id"
Write-Host "Listo: la cuenta $id entra sin codigo (si su rol lo exige, lo activara al entrar) y sus sesiones quedaron cerradas."
