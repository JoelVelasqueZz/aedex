# Despliegue en una máquina virtual de Azure (https://aedex.app)

Los 15 contenedores de `docker-compose.yml`, más Caddy, en una sola VM Linux. Solo Caddy publica puertos (80 y 443): `/api/*` va al gateway y el resto al panel; `app.aedex.app` sirve la app de campo.

**Lo más buscado:** [montar tu propia instancia](#montar-tu-propia-instancia) · [desplegar una versión nueva](#desplegar-una-versión-nueva) · [firmar y publicar la APK](#publicar-la-apk) · [volver atrás](#plan-para-volver-atrás).

Cada paso termina con una **comprobación**. No pasar al siguiente hasta que salga bien.

> **Cobro:** para dejar de pagar el cómputo hay que **apagar la VM desde el portal de Azure** (botón *Stop*, estado *Stopped (deallocated)*). Con `sudo shutdown` dentro de la VM **se sigue cobrando**.

**Qué está probado y qué no.** En diciembre de 2026 la guía se ensayó primero en una máquina simulada (un contenedor Ubuntu 24.04 con 2 procesadores y 8 GiB, con `localhost` en lugar de `aedex.app`) y después se siguió en Azure hasta el paso 10: VM en West US 3, NSG, swap y `ufw`, DNS en Name.com, clave de GitHub, `https://aedex.app` con certificado de Let's Encrypt, datos reales cargados, cuentas y datos de demostración, y un respaldo real subido a Azure Blob. Detener e iniciar la VM desde el portal también se probó. El 26/12/2026 se desplegó en la VM real una versión nueva (`desplegar.sh`), se recargaron los datos reales, se renovaron los simulados y se hicieron las comprobaciones del paso 11, salvo los permisos por rol, el límite de peticiones y el puerto 22 desde otra red. La restauración de un respaldo de la VM y la vuelta atrás se probaron ese día **en la PC**, no en la VM. **Siguen sin ejecutarse en la VM** los parches mensuales, la restauración y la vuelta atrás, y en ningún sitio traer una copia desde Blob. Los nombres de los botones pueden variar un poco.

**Dónde se escribe cada comando:** los bloques `powershell` se ejecutan en tu PC; los `bash`, dentro de la VM por SSH.

| Paso | Qué se hace |
|---|---|
| [0](#0-antes-de-empezar) | Antes de empezar |
| [1](#1-crear-la-vm) | Crear la VM |
| [2](#2-cortafuegos) | Cortafuegos |
| [3](#3-preparar-el-sistema) | Swap, actualizaciones y Docker |
| [4](#4-clonar-el-repositorio) | Clonar el repositorio |
| [5](#5-dns-en-namecom) | DNS |
| [6](#6-crear-el-env-y-guardarlo) | `.env` y 1Password |
| [7](#7-primer-arranque) | Primer arranque |
| [8](#8-primera-carga-de-datos) | Datos reales y pronóstico |
| [9](#9-cuentas-y-datos-de-demostración) | Cuentas y demostración |
| [10](#10-respaldos-en-azure-blob) | Respaldos |
| [11](#11-comprobaciones-desde-fuera) | Comprobaciones desde fuera |
| [12](#12-la-app-del-teléfono) | La app del teléfono |

Después: [Uso diario](#uso-diario), [Si algo falla](#si-algo-falla) y el [Plan para volver atrás](#plan-para-volver-atrás).

## Montar tu propia instancia

El resto de la guía describe la de `aedex.app`. Para montar otra, sigue los mismos pasos cambiando lo de esta lista. Ningún valor secreto está en el repositorio: se generan o los pones tú.

**Cuentas que necesitas**

| Para qué | Servicio | Obligatorio |
|---|---|---|
| El servidor | Una VM Linux con 2 vCPU y 8 GiB, IP fija y puertos 80 y 443. La guía usa Azure; los pasos 3 a 9 sirven en cualquier Ubuntu 24.04 | Sí |
| HTTPS | Un dominio con su DNS. El certificado lo pide Caddy solo a Let's Encrypt | Sí |
| El código | Un fork en GitHub (o una copia), y en él la clave de despliegue del [paso 4](#4-clonar-el-repositorio) | Sí |
| Guardar el `.env` y la llave de la APK | Un gestor de contraseñas | Sí |
| Mapas | [Stadia Maps](https://stadiamaps.com/): crear la cuenta y autorizar `tudominio` y `app.tudominio`. Sin esto, el mapa usa OpenStreetMap de respaldo ([MAPA.md](MAPA.md)) | No |
| Entrar con Google | Google Cloud, sin tarjeta ([Entrar con Google](#entrar-con-google), con tus dominios, tu correo y la SHA-1 de tu llave) | No |
| Respaldos fuera de la VM | Azure Blob ([paso 10](#10-respaldos-en-azure-blob)) | No |

**Valores escritos en el código** (cambiarlos en tu fork antes de compilar)

| Qué | Dónde |
|---|---|
| Dirección del servidor de la app Android | `movil/src/environments/environment.prod.ts` (`gateway`) |
| Correo de contacto del aviso de privacidad | `CONTACTO` en `web/src/app/features/privacidad/privacidad.textos.ts` y en `movil/src/app/cuenta/privacidad.textos.ts`. Revisar también el texto y su fecha: describe esta instalación ([PRIVACIDAD.md](PRIVACIDAD.md)) |
| Identificador de la app Android, si vas a distribuirla aparte | `applicationId` en `movil/android/app/build.gradle` y `appId` en `movil/capacitor.config.ts` |

**El `.env`** lo crea `bash scripts/generar-env.sh tudominio` ([paso 6](#6-crear-el-env-y-guardarlo)): genera contraseñas y claves nuevas y pone `DOMINIO` y `DOMINIO_APP=app.tudominio`. A mano quedan:

| Variable | Qué poner |
|---|---|
| `CONTACTO_APP` | Correo de la Ayuda de la app, o vacío |
| `GOOGLE_CLIENT_ID` | ID del cliente web de Google, o vacío |
| `APK_URL` | Vacío hasta [publicar tu APK](#publicar-la-apk) |
| `AZURE_BLOB_URL` | Dirección del contenedor de respaldos, o vacío |
| `SEGUNDO_FACTOR_OBLIGATORIO` | Roles obligados a la verificación en dos pasos, o vacío |
| `DEMO_CLAVE_SUPERVISORES`, `DEMO_CLAVE_TECNICOS`, `DEMO_CLAVE_CIUDADANOS` | Solo para los datos de demostración ([paso 9](#9-cuentas-y-datos-de-demostración)) |
| `TAG_BASE_URL` | Solo si tu dominio tiene **más de 9 caracteres** (ver abajo) |

El resto ya trae un valor que funciona; qué hace cada uno está en [`.env.prod.example`](../.env.prod.example) y [`.env.example`](../.env.example).

**Dominios largos.** La dirección que va dentro de cada QR admite 100 caracteres, así que su base (`https://` más el dominio) no puede pasar de 17. Con un dominio más largo, `tag-service` no arranca. Añade al `.env`, **antes de generar el primer QR**:

```
TAG_BASE_URL=https://e.invalid
```

La app solo lee el identificador y la firma, no el dominio. Con esa base, la cámara del teléfono no abrirá nada al leer el QR: hay que escanearlo desde AEDEX.

**La APK publicada en GitHub Releases solo sirve para `aedex.app`.** Para tu servidor hay que [compilar y firmar la tuya](#publicar-la-apk), con una llave nueva. La app web (`app.tudominio`) no necesita nada de esto: usa el servidor que la sirve.

**Datos.** El [paso 8](#8-primera-carga-de-datos) descarga fuentes públicas; sus condiciones están en [ATRIBUCIONES.md](ATRIBUCIONES.md). Las 22 fotos de demostración no están en git: sin ellas, salta los datos de demostración.

## 0. Antes de empezar

- El trabajo de las ramas está unido a `main` y subido a GitHub. La VM clona `main`: si no está ahí, no existe.
- Tienes: la suscripción *Azure for Students*, acceso a Name.com y a GitHub, y 1Password.
- En tu PC hay `ssh`, `scp` y `nslookup` (vienen con Windows 11).

Coste (West US 3, pago por uso, precios del portal en diciembre de 2026): una `Standard_D2s_v4` cuesta 0,096 USD por hora, **unos 70 USD al mes encendida siempre**, y unos 83 USD con el disco y la IP. Apagada, el disco y la IP siguen costando unos 13 USD al mes. Los 100 USD de crédito dan para unas 5 semanas sin apagarla.

**Comprobación:**

```powershell
git log origin/main --oneline -3
```

Deben aparecer los commits del despliegue.

## 1. Crear la VM

### 1.1 Llave SSH

La llave privada se queda en tu PC. Pon una frase de contraseña cuando la pida.

```powershell
ssh-keygen -t ed25519 -f "$env:USERPROFILE\.ssh\aedex_vm"
```

```powershell
Get-Content "$env:USERPROFILE\.ssh\aedex_vm.pub"
```

Copia esa única línea (es la parte pública).

### 1.2 Región y tamaño

*Azure for Students* limita las regiones y los tamaños. En el portal, buscar **Policy → Authoring → Assignments → Allowed resource deployment regions** y mirar qué regiones permite. Elegir una de esas.

La VM de producción está en **West US 3** con **`Standard_D2s_v4`** (2 vCPU y 8 GiB). En esta suscripción las regiones permitidas eran `westus2`, `westus3`, `chilecentral`, `belgiumcentral` y `denmarkeast`, y en West US 3 los tamaños de la serie B no se podían elegir.

Para otra VM, con 2 vCPU y 8 GiB: `Standard_D2s_v4`, o un tamaño equivalente que la suscripción permita.

No sirven los de 1 o 4 GiB (`B2ts`, `B2ats`, `B2ls`, `B2als`). No elegir tamaños Arm (llevan una «p», como `B2ps`): no se ha probado. Si todos salen en gris («not available for subscription»), probar otra región permitida; a las cuentas de estudiante no se les amplía la cuota.

### 1.3 Crear

**Virtual machines → Create → Azure virtual machine.**

| Campo | Valor |
|---|---|
| Resource group | nuevo, `aedex` |
| Virtual machine name | `aedex-vm` |
| Region | una permitida |
| Image | **Ubuntu Server 24.04 LTS** x64 |
| Size | ver 1.2 |
| Authentication type | SSH public key |
| Username | `azureuser` |
| SSH public key source | Use existing public key (pegar la línea de 1.1) |
| Public inbound ports | SSH (22) |

En **Disks**: *OS disk size* 64 GiB, tipo Premium SSD (o Standard SSD para gastar menos).

En **Networking**: en *Public IP*, **Create new** con *Assignment* = **Static** y SKU Standard. Si la IP fuera dinámica, cambiaría al apagar la VM y el dominio dejaría de apuntar a ella.

**Review + create → Create.** Anotar la IP pública.

**Comprobación:**

```powershell
ssh -i "$env:USERPROFILE\.ssh\aedex_vm" azureuser@<IP>
```

La primera vez pregunta si confías en el equipo: responder `yes`. Dentro:

```bash
nproc; free -h; df -h /
```

Deben salir 2 procesadores, unos 7,7 GiB de memoria y un disco de unos 60 GB.

### 1.4 Apagado y alerta de gasto

- **Apagar cuando no se use:** botón **Stop** del portal. El estado debe quedar en **Stopped (deallocated)**: así no se cobra el cómputo (el disco y la IP sí). **`sudo shutdown` dentro de la VM no sirve**: queda en «Stopped» y se sigue cobrando. Opcional: **VM → Operations → Auto-shutdown** para apagarla cada noche.
- **Presupuesto:** intentar **Cost Management → Budgets → Add** (por ejemplo 100 USD, avisos al 50 % y 80 %). La documentación de Microsoft indica que *Azure for Students* **no es compatible** con Cost Management, así que puede que no deje.
- **Saldo:** revisarlo a mano cada semana en el portal de *Azure sponsorships* (`https://www.microsoftazuresponsorships.com/Balance`) o en **Education** dentro del portal. Poner un recordatorio en el calendario.

**Comprobación:** sabes cuánto crédito queda y dónde mirarlo.

## 2. Cortafuegos

En la VM → **Networking → Network settings** → reglas de entrada del *Network security group* (NSG). Deben quedar solo estas tres:

| Puerto | Origen | Protocolo |
|---|---|---|
| 22 | **My IP address** | TCP |
| 80 | Any | TCP |
| 443 | Any | TCP |

Editar la regla SSH que creó el asistente para cambiar su origen, y añadir las de 80 y 443.

**Si cambia tu IP** (pasa con muchas conexiones de casa), el SSH dejará de entrar: volver a esa regla y elegir *My IP address* otra vez. Si aun así no entras, **VM → Operations → Run command → RunShellScript** ejecuta comandos sin SSH.

**Comprobación:** el SSH del paso 1 sigue funcionando, y la lista no tiene ninguna regla con el puerto 22 abierto a *Any*.

## 3. Preparar el sistema

### 3.1 Swap de 4 GB

```bash
sudo fallocate -l 4G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

**Comprobación:** `free -h` muestra `Swap: 4.0Gi`.

### 3.2 Actualizaciones automáticas y cortafuegos del sistema

```bash
sudo apt-get update && sudo apt-get upgrade -y
cat /etc/apt/apt.conf.d/20auto-upgrades
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```

`ufw allow OpenSSH` va **antes** de `ufw enable`, o te quedas fuera. Docker publica sus puertos saltándose `ufw`: la protección real es el NSG y que solo Caddy publique.

**Comprobación:** `20auto-upgrades` tiene `Unattended-Upgrade "1"`; `sudo ufw status` muestra `active` con los tres puertos; puedes abrir **otra** sesión SSH antes de cerrar la actual.

### 3.3 Docker

```bash
sudo apt-get install -y ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
sudo tee /etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}")
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker $USER
exit
```

Volver a entrar por SSH (para que el grupo `docker` tenga efecto; quien esté en ese grupo equivale a administrador).

**Comprobación:**

```bash
docker run --rm hello-world && docker compose version
```

Sale «Hello from Docker!» y Compose 2.24 o posterior.

## 4. Clonar el repositorio

Una **clave de despliegue** permite a la VM leer este repositorio y nada más.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/aedex_deploy -N "" -C aedex-vm
cat ~/.ssh/aedex_deploy.pub
```

En GitHub: repositorio → **Settings → Deploy keys → Add deploy key**, pegar la línea y **dejar sin marcar** *Allow write access*.

```bash
printf 'Host github.com\n  IdentityFile ~/.ssh/aedex_deploy\n  IdentitiesOnly yes\n' >> ~/.ssh/config
chmod 600 ~/.ssh/config
ssh -T git@github.com
```

La primera vez muestra la huella de GitHub. Aceptar **solo** si es `SHA256:+DiY3wvvV6TuJJhbpZisF/zLDA0zPMSvHdkr4UvCOqU` (ED25519). Después:

```bash
git clone git@github.com:JoelVelasqueZz/aedex.git aedex
cd aedex
```

**Comprobación:** `git log --oneline -1` muestra el último commit de `main` y `ls scripts/desplegar.sh docker-compose.prod.yml` los encuentra.

## 5. DNS en Name.com

**Antes de arrancar Caddy.** Si el dominio no apunta a la VM, no habrá certificado, y Let's Encrypt limita los intentos fallidos.

**My Domains → aedex.app → Manage DNS Records.** El dominio debe usar los servidores de nombres de Name.com.

1. Borrar los registros que ya existan con el *Host* vacío (A, ANAME o redirección de estacionamiento).
2. Añadir: **Type** `A`, **Host** vacío, **Answer** la IP de la VM, **TTL** `300`.
3. No añadir registro `AAAA`.

Para la app en el navegador, añadir otro registro igual con **Host** `app` (`app.aedex.app`). Sin él, Caddy no obtiene su certificado; si no la quieres, deja `DOMINIO_APP=` vacío en el paso 6.

**Comprobación** (repetir hasta que las dos respondan solo con la IP de la VM; puede tardar):

```powershell
nslookup aedex.app 1.1.1.1
```

```powershell
nslookup aedex.app 8.8.8.8
```

## 6. Crear el `.env` y guardarlo

En la VM, dentro de `aedex`:

```bash
bash scripts/generar-env.sh aedex.app
nano .env
```

En `nano`, revisar `CONTACTO_APP` (correo que aparece en la Ayuda de la app; puede quedar vacío). Guardar con `Ctrl+O`, salir con `Ctrl+X`. **No tocar las contraseñas.**

**El `.env` no entra en los respaldos.** Sin él no se puede restaurar y los QR impresos dejan de valer. Traer una copia a tu PC:

```powershell
scp -i "$env:USERPROFILE\.ssh\aedex_vm" azureuser@<IP>:aedex/.env "$env:TEMP\aedex.env"
```

En 1Password, crear un elemento «AEDEX .env producción» y adjuntar ese archivo. Después borrar la copia:

```powershell
Remove-Item "$env:TEMP\aedex.env"
```

**Comprobación (obligatoria).** En la VM:

```bash
sha256sum .env
```

En tu PC, **descargar de 1Password** el adjunto a `$env:TEMP\copia.env`, comparar y borrar:

```powershell
Get-FileHash -Algorithm SHA256 "$env:TEMP\copia.env"; Remove-Item "$env:TEMP\copia.env"
```

Las dos sumas deben ser iguales (mayúsculas o minúsculas no importan). Si cambias el `.env` más adelante, repetir. **El despliegue no está terminado sin esto.**

**Nunca volver a generar el `.env` con datos ya creados:** MongoDB y PostgreSQL conservan las contraseñas del primer arranque.

## 7. Primer arranque

La compilación tarda: en el ensayo, con 2 procesadores, unos 16 minutos (una VM de la serie B sin créditos de CPU puede tardar bastante más). Usar `tmux` para que un corte del SSH no la interrumpa: si se corta, volver a entrar y `tmux attach -t aedex`.

```bash
tmux new -s aedex
cd ~/aedex
bash scripts/desplegar.sh --primera-vez
```

Comprueba el `.env` y que solo Caddy publique puertos, compila de uno en uno, levanta todo y prueba la API y el panel por HTTPS. Deja **`ml-service` detenido** a propósito. Alcanza a arrancar unos segundos antes de detenerse, así que en sus registros queda un error `max() iterable argument is empty`: es que todavía no hay datos.

**Comprobación:** termina con `Desplegado: https://aedex.app`, y `docker compose ps` muestra todo `healthy` (Caddy solo `Up`).

## 8. Primera carga de datos

**Respetar el orden.**

1. `ml-service` detenido (ya lo está; si no, `docker compose stop ml-service`).
2. Cargar los datos reales (unos 10 minutos). Las 6 fuentes deben terminar con `resultado=OK` o `SIN_CAMBIOS` (ya estaba al día); si alguna falla, repetir el comando: no duplica nada.
   ```bash
   docker compose exec datos-service datos-service ingest todas
   ```
3. Arrancar `ml-service` y esperar a que entrene (unos 5 minutos).
   ```bash
   docker compose start ml-service
   docker compose logs -f --since 1m ml-service    # hasta ver «modelo … activado»; salir con Ctrl+C
   ```
   `--since` deja fuera el error del primer arranque del paso 7.

**Comprobación:**

```bash
bash scripts/verificar-pronostico.sh
```

Debe responder `SÍ: modelo …, riesgo …`. Con `NO:`, esperar a que termine el entrenamiento en curso y repetir. No seguir hasta que responda `SÍ`.

**Por qué este orden.** Si `ml-service` entrena mientras se cargan las fuentes, puede activar un modelo hecho sin las gacetas, en el que El Oro queda «sin datos» hasta el siguiente entrenamiento. Al **actualizar los datos** más adelante, seguir el mismo orden.

## 9. Cuentas y datos de demostración

```bash
bash scripts/crear-admin.sh
```

Pide correo y contraseña (entre 12 y 72 caracteres) sin mostrarla. No queda en el historial, en `.env`, en los registros ni en la configuración de Docker. Guardarla en 1Password.

Entrar en `https://aedex.app` con esa cuenta y, en **Usuarios**, crear las de las personas reales. No usar `demo-inspeccion.ps1`: sus contraseñas están en el repositorio.

Los datos de demostración necesitan dos cosas en la VM:

- **Las claves de las 50 cuentas inventadas**, en `.env`: `DEMO_CLAVE_SUPERVISORES`, `DEMO_CLAVE_TECNICOS` y `DEMO_CLAVE_CIUDADANOS`. De 12 a 72 letras, números, puntos o guiones, distintas entre sí y de las locales: el sitio es público.
- **Las 22 fotos**, que no están en git. Desde la raíz del proyecto en el PC:

  ```powershell
  scp -i "$env:USERPROFILE\.ssh\aedex_vm" -r datos-demo\fotos azureuser@<IP>:aedex/datos-demo/
  ```

```bash
bash scripts/datos-demo.sh sembrar     # enseña qué borraría y pide SI; necesita el paso 8
bash scripts/datos-demo.sh estado
```

La primera vez pide además la cuenta ADMIN, para crear las 50 cuentas; después ya no.

**Comprobación:** `sembrar` termina con los números comprobados y sin errores, `estado` muestra 185 ovitrampas y unas 2.500 inspecciones, y el Resumen del panel tiene cifras en los 14 cantones. Los datos de demostración van marcados como **SIMULADOS**.

También existen `resembrar [AAAA-MM-DD]` (los datos terminan ese día, hoy si no se indica; una fecha futura se rechaza) y `borrar` (solo el lote de demostración). Las dos enseñan lo que se va a borrar y no hacen nada sin un `SI`.

### 9.1 QR de las ovitrampas

Los QR se generan **en el servidor**: los de desarrollo no valen aquí, porque la firma sale del `.env`.

1. Cargar las 14 zonas cantonales de respaldo (una vez; se puede repetir). Sin ellas, instalar fuera de las zonas pequeñas responde que la ubicación no cae en ninguna zona:
   ```bash
   docker compose exec tag-service node dist/cantones/cli.js
   ```
2. En el panel, con una cuenta de supervisión o administración: **Ovitrampas → Generar etiquetas QR**, descargar el PDF e imprimirlo al 100 % (sin «ajustar a la página»), en papel adhesivo impermeable o plastificado.
3. Colocar la ovitrampa, escanear su QR con la app de técnico y tocar **Instalar aquí** junto a ella. Ese es su lugar oficial.

**Comprobación:** la ovitrampa pasa a «Instalada» en el panel, sale en el mapa de la app y un segundo escaneo abre la inspección.

**El servidor rechaza una inspección a más de 30 m de la ovitrampa** y no instala con una precisión del GPS peor que `INSTALACION_PRECISION_MAX_M` (15 m).

`bash scripts/generar-qr.sh` sigue sirviendo para registrar una ovitrampa con coordenadas escritas a mano (demostraciones) o para sacar el PNG de una que ya existe.

## 10. Respaldos en Azure Blob

### 10.1 Cuenta y contenedor

Portal → **Storage accounts → Create**: resource group `aedex`, nombre único en minúsculas (por ejemplo `aedexresp` más unos números), la misma región, *Performance* Standard, *Redundancy* LRS. En **Advanced**, dejar **desactivado** *Allow enabling anonymous access on individual containers*. En **Data protection**, activar el borrado temporal (*soft delete*) de blobs.

Después, dentro de la cuenta: **Data storage → Containers → + Container**, nombre `respaldos`, acceso **Private**.

### 10.2 Identidad de la VM con el rol mínimo

1. **VM → Security → Identity → System assigned → On → Save.**
2. Abrir el contenedor `respaldos` → **Access control (IAM) → Add → Add role assignment**.
3. Rol propio **AEDEX respaldos sin borrar**; en *Members*, *Managed identity* → la VM `aedex-vm`.

El rol se crea una sola vez, antes de asignarlo: grupo `aedex` → **Access control (IAM) → Add → Add custom role → Start from JSON**, con este contenido (poner el id de la suscripción):

```json
{
  "properties": {
    "roleName": "AEDEX respaldos sin borrar",
    "description": "Sube y lee respaldos en Blob. No puede borrar.",
    "assignableScopes": ["/subscriptions/<id-de-suscripcion>/resourceGroups/aedex"],
    "permissions": [
      {
        "actions": ["Microsoft.Storage/storageAccounts/blobServices/containers/read"],
        "notActions": [],
        "dataActions": [
          "Microsoft.Storage/storageAccounts/blobServices/containers/blobs/read",
          "Microsoft.Storage/storageAccounts/blobServices/containers/blobs/write",
          "Microsoft.Storage/storageAccounts/blobServices/containers/blobs/add/action"
        ],
        "notDataActions": []
      }
    ]
  }
}
```

No se usa *Storage Blob Data Contributor* porque también permite borrar: con el rol propio, quien entre en la VM no puede borrar las copias (sí podría sobrescribirlas; para eso está el borrado temporal del paso 10.1). Las antiguas las borra la regla de retención (10.4).

Asignarlo **en el contenedor**, no en la cuenta ni en la suscripción: la VM solo puede tocar ese contenedor. El rol puede tardar unos minutos en aplicarse. Si la suscripción no te deja asignar roles, saltar a «Sin Azure Blob».

### 10.3 Instalar azcopy y probar la subida

```bash
curl -sSL -O https://packages.microsoft.com/config/ubuntu/24.04/packages-microsoft-prod.deb
sudo dpkg -i packages-microsoft-prod.deb
rm packages-microsoft-prod.deb
sudo apt-get update && sudo apt-get install -y azcopy
```

Probar con un archivo sin importancia (cambiar `<cuenta>`):

```bash
export AZCOPY_AUTO_LOGIN_TYPE=MSI
URL="https://<cuenta>.blob.core.windows.net/respaldos"
echo "prueba $(date -u)" > /tmp/prueba.txt
azcopy copy /tmp/prueba.txt "$URL/prueba.txt"
azcopy copy "$URL/prueba.txt" /tmp/prueba.bajada.txt
cmp /tmp/prueba.txt /tmp/prueba.bajada.txt && echo "SUBIDA Y BAJADA OK"
```

**Comprobación:** sale `SUBIDA Y BAJADA OK` y el archivo se ve en el contenedor en el portal. Un error `403` suele ser el rol sin aplicar (esperar 10 minutos) o puesto en otro sitio.

### 10.4 Primer respaldo real

Rellenar la línea `AZURE_BLOB_URL=` del `.env` del servidor (`generar-env.sh` la crea vacía; si falta, añadirla). Es solo la dirección del contenedor: sin claves ni SAS, porque la VM entra con su identidad.

```bash
nano .env    # AZURE_BLOB_URL=https://<cuenta>.blob.core.windows.net/respaldos
bash scripts/respaldo.sh
azcopy list "$URL"
```

**Al cambiar el `.env`, la copia de 1Password queda vieja:** volver a subirlo y comparar el SHA-256 como en el [paso 6](#6-crear-el-env-y-guardarlo).

**Comprobación:** el script termina con `Subido a Azure Blob.` y `azcopy list` muestra los 13 archivos de la carpeta con fecha.

**Retención:** en la cuenta → **Data management → Lifecycle management → Add a rule**: borrar los blobs modificados hace más de 14 días, con el filtro de prefijo `respaldos/`. En la VM se conservan 7 copias.

**Coste (estimado, todavía sin factura):** la primera copia, del 22/12/2026, ocupa 122 572 492 bytes (13 archivos; casi el 90 % es la caché de datos descargados). A 0,0184 USD por GiB al mes (precio público en West US 3 ese día), con un respaldo diario, 14 días de retención y 7 de borrado temporal son unos 0,05 USD al mes, sin contar las operaciones. Sube si crecen los datos. No hay respaldo programado: se ejecuta a mano o desde `desplegar.sh`.

**Sin Azure Blob:** dejar `AZURE_BLOB_URL` vacío y bajar las copias a tu PC después de cada respaldo:

```powershell
scp -r -i "$env:USERPROFILE\.ssh\aedex_vm" azureuser@<IP>:aedex/respaldos "$env:USERPROFILE\aedex-respaldos"
```

Las copias llevan datos de usuarios: tratarlas como privadas.

## 11. Comprobaciones desde fuera

Desde tu PC, no desde la VM.

**HTTPS y candado:** abrir `https://aedex.app` en el navegador. Candado sin avisos y certificado emitido por Let's Encrypt.

**Cabeceras y redirección:**

```powershell
curl.exe -sI https://aedex.app
```

Tiene `strict-transport-security`, `x-content-type-options`, `referrer-policy`, `content-security-policy` y `x-robots-tag: noindex, nofollow` (la aplicación no debe salir en buscadores; `https://aedex.app/robots.txt` responde `Disallow: /`), y **no** tiene `server`.

```powershell
curl.exe -sI http://aedex.app
```

Responde `308` hacia `https://`.

```powershell
curl.exe -s -w " %{http_code}" https://aedex.app/api/zonas
```

Responde `401` (sin sesión no se entrega nada).

**Puertos:**

```powershell
foreach ($p in 22,80,443,3000,5432,6379,8080,8081,27017,27018,27019,27020) { "{0}: {1}" -f $p, (Test-NetConnection aedex.app -Port $p -WarningAction SilentlyContinue).TcpTestSucceeded }
```

Solo `22`, `80` y `443` deben dar `True`. Repetirlo desde otra red (los datos del teléfono compartidos): el `22` debe dar `False`. Si tienes `nmap`, contra **tu propia** IP: `nmap -Pn -p- <IP>`.

**Permisos por rol** (con la cuenta de técnico; la contraseña se escribe en la ventana que aparece):

```powershell
$c = Get-Credential -Message "Cuenta de tecnico"
$cuerpo = [Text.Encoding]::UTF8.GetBytes((@{ email = $c.UserName; password = $c.GetNetworkCredential().Password } | ConvertTo-Json))
$t = (Invoke-RestMethod -Method Post https://aedex.app/api/auth/login -ContentType 'application/json' -Body $cuerpo).accessToken
try { Invoke-WebRequest https://aedex.app/api/inspecciones/revision -Headers @{ Authorization = "Bearer $t" } -UseBasicParsing | Out-Null; 'FALLO: no dio 403' } catch { [int]$_.Exception.Response.StatusCode }
Remove-Variable c, cuerpo, t
```

Debe escribir `403`.

**Límite de peticiones** (deja tu IP sin poder entrar durante un minuto):

```powershell
1..12 | ForEach-Object { curl.exe -s -o NUL -w "%{http_code} " -X POST https://aedex.app/api/auth/login -H "content-type: application/json" -d '{}' }
```

Las primeras responden `400` y las últimas `429`.

**Teléfono:** con datos móviles, abrir `https://aedex.app`, entrar y ver el Resumen.

**Privacidad:** `https://aedex.app/privacidad` responde sin sesión y muestra «Vigente desde el» y el correo de contacto. De dónde sale cada afirmación: [PRIVACIDAD.md](PRIVACIDAD.md).

## 12. La app del teléfono

Desde tu PC, después de que `https://aedex.app` responda. `npm run build` ya apunta a `https://aedex.app`.

Si la última compilación fue para el cable (`build:usb` y `-PaedexUsb`), el proyecto Android conserva esa web: repetir **los tres pasos** de abajo (`npm run build`, `cap sync` y `gradlew` sin la opción).

**Si el teléfono tiene la app de desarrollo (por cable):** comparte identificador con esta. Antes de instalar, enviar o descartar lo pendiente y **desinstalarla**; si no, su cola se enviaría a producción.

```powershell
cd movil; npm install; npm run build
```

Copiar la web al proyecto Android (Capacitor pide Node 24, por eso con Docker):

```powershell
docker run --rm -v "${PWD}:/app" -v vectortrack-mobile-node-modules:/app/node_modules -w /app node:24-alpine sh -c "npm ci && npx cap sync android"
```

`npm ci` reinstala ese volumen: si tienes el servidor `vectortrack-movil` encendido, reinícialo después.

Compilar, con las variables solo en esta sesión:

```powershell
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"; $env:ANDROID_HOME = "C:\Android\Sdk"; $env:ANDROID_SDK_ROOT = "C:\Android\Sdk"
```

```powershell
cd android; .\gradlew.bat assembleDebug
```

**Sin** `-PaedexUsb`: el APK no admite tráfico sin cifrar. Instalar:

```powershell
& "$env:ANDROID_HOME\platform-tools\adb.exe" install -r --no-streaming app\build\outputs\apk\debug\app-debug.apk
```

Si Gradle falla con `Unable to establish loopback connection`, usar una carpeta temporal corta en esa sesión y repetir:

```powershell
New-Item -ItemType Directory -Force C:\Users\Public\gtmp | Out-Null; $env:TEMP = $env:TMP = "C:\Users\Public\gtmp"; $env:JAVA_TOOL_OPTIONS = "-Djdk.net.unixdomain.tmpdir=C:/Users/Public/gtmp"
```

**Comprobación** (con datos móviles, sin cable): entrar con la cuenta de técnico; escanear un QR **generado en el servidor** (9.1); tomar una foto; registrar una inspección con GPS y verla en el panel. NFC no: es de la Fase B. Los mapas y la ubicación piden permiso la primera vez.

### Publicar la APK

La APK que descarga cualquiera va **firmada con una llave propia**, no con la de depuración: `aedex-release.jks`, en tu carpeta de usuario y fuera del repositorio (git ignora `*.jks` y `*.apk`).

> **La llave no se puede recuperar.** Sin el archivo o sin su contraseña no se puede publicar una versión que se instale encima de la anterior: todos tendrían que desinstalar la app. Guardar los dos en 1Password. La contraseña solo se escribe cuando la pide el programa, nunca en un comando, en `.env` ni en el repositorio.

**Solo la primera vez: crear la llave.** Ya está hecha (alias `aedex`); **no repetirlo**, porque una llave nueva no sirve para actualizar la app instalada.

```powershell
& "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" -genkeypair -v -keystore "$env:USERPROFILE\aedex-release.jks" -alias aedex -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=AEDEX, O=AEDEX, C=EC"
```

Su huella SHA-1, que no es secreta, va en Google Cloud en un cliente OAuth de tipo Android (`AEDEX Android release`, paquete `ec.vectortrack.campo`). Sin él no funciona entrar con Google. Para verla:

```powershell
& "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" -list -v -keystore "$env:USERPROFILE\aedex-release.jks" -alias aedex
```

**En cada versión:**

1. Subir `versionCode` (siempre mayor que el anterior) y `versionName` en `movil/android/app/build.gradle`, y la versión de `movil/package.json`.
2. Los tres pasos de arriba (`npm run build`, `cap sync android` y Gradle), con `assembleRelease` en lugar de `assembleDebug`.
3. Alinear y firmar, desde `movil\android`. Cambiar `1.1.0` por la versión. El segundo comando pide la contraseña:

   ```powershell
   & "$env:ANDROID_HOME\build-tools\36.0.0\zipalign.exe" -f -p 4 app\build\outputs\apk\release\app-release-unsigned.apk ..\..\descargas\aedex-alineada.apk
   ```

   ```powershell
   & "$env:JAVA_HOME\bin\java.exe" -jar "$env:ANDROID_HOME\build-tools\36.0.0\lib\apksigner.jar" sign --ks "$env:USERPROFILE\aedex-release.jks" --ks-key-alias aedex --v4-signing-enabled false --out ..\..\descargas\aedex-1.1.0.apk ..\..\descargas\aedex-alineada.apk
   ```

   Se usa el Java de Android Studio (el `JAVA_HOME` de arriba): con un Java 8 en el PATH, `apksigner.bat` responde «Invalid keystore format».

4. Comprobar la firma y apuntar el SHA-256 del archivo. Debe decir `Verifies`, y la SHA-1 del certificado debe ser la registrada en Google:

   ```powershell
   & "$env:JAVA_HOME\bin\java.exe" -jar "$env:ANDROID_HOME\build-tools\36.0.0\lib\apksigner.jar" verify --verbose --print-certs ..\..\descargas\aedex-1.1.0.apk
   ```

   ```powershell
   Get-FileHash ..\..\descargas\aedex-1.1.0.apk
   ```

5. Subirla a la VM. Todavía no aparece en la web, pero ya se puede bajar con su dirección directa:

   ```powershell
   scp -i "$env:USERPROFILE\.ssh\aedex_vm" ..\..\descargas\aedex-1.1.0.apk azureuser@<IP>:aedex/descargas/
   ```

6. Probarla en un teléfono desde `https://aedex.app/descargas/aedex-1.1.0.apk`: entrar con correo y con Google. Si tenía la app firmada con otra llave, vaciar antes la **Cola** y desinstalarla.
7. Mostrar el enlace. En la VM, en `~/aedex/.env`, dejar `APK_URL=/descargas/aedex-1.1.0.apk` y aplicarlo (`restart` no sirve: no vuelve a leer `.env`):

   ```bash
   docker compose up -d --no-deps panel-web
   ```

**Comprobación:** `https://aedex.app` muestra «Descargar para Android», y el archivo que se baja tiene el mismo SHA-256 que el firmado.

Para dejar de ofrecerla: `APK_URL=` vacía y el mismo `docker compose up -d panel-web`.

## Actualizar a la instalación por QR

Para una instalación que ya estaba en marcha. **El servidor va antes que la app:** la APK nueva contra el servidor viejo deja las instalaciones reintentándose sin fin.

1. Unir `feature/instalacion-qr` a `main`.
2. Encender la VM desde el portal y comprobar `docker compose ps`.
3. `cd ~/aedex && bash scripts/desplegar.sh`. Respalda, compila y levanta. La migración de `tag_db` y el validador de `trampas` se aplican solos al arrancar. El `.env` no hay que tocarlo: `INSTALACION_PRECISION_MAX_M` vale 15 si no está.
4. Cargar las zonas cantonales y generar los QR (paso 9.1).
5. Instalar la APK de producción (paso 12).

**Comprobación:** `docker compose ps` todo `healthy`; el panel muestra «Ovitrampas» con las de demostración como instaladas; una etiqueta nueva se instala desde el teléfono con datos móviles.

**Vuelta atrás.** Es el caso A del [plan](#plan-para-volver-atrás) (no hace falta deshacer la migración), con un aviso **no probado**: la versión anterior vuelve a poner un validador que no admite `instalada_en`, así que las trampas instaladas con la nueva no se podrían actualizar. Antes de volver atrás, quitar ese campo en la base de inspecciones (`db.trampas.updateMany({}, {$unset: {instalada_en: ''}})`) o restaurar la copia previa (caso B), que pierde lo registrado después.

## Actualizar a la gestión de usuarios

Sin migraciones ni variables nuevas: `REDIS_PASSWORD` ya está en `.env`. El servidor y la APK son compatibles en cualquier orden; mejor primero el servidor, con `bash scripts/desplegar.sh`.

**Comprobar que auth-service alcanza Redis.** En la VM (`redis-cli` ya tiene la clave dentro del contenedor; no hay que escribirla):

```bash
docker compose logs auth-service | grep -i "redis"
```

Debe decir `Redis disponible para el corte de sesiones`. Después, en el panel, desactivar una **cuenta de prueba** (no debe salir el aviso de «hasta 60 minutos») y mirar:

```bash
docker compose exec redis redis-cli --scan --pattern 'auth:corte:*'
```

Sale `auth:corte:<id>`. Con ese id:

```bash
docker compose exec redis redis-cli TTL auth:corte:<id>
```

Da hasta 3900 segundos. Al terminar, reactivar la cuenta.

**Si dice `Redis no responde`:** el resto funciona, pero un desactivado conserva su acceso hasta 60 minutos. Mirar `docker compose ps redis` y que `docker compose exec auth-service printenv REDIS_HOST` diga `redis` (no imprimir `REDIS_PASSWORD`).

**Vuelta atrás.** Caso A del [plan](#plan-para-volver-atrás), sin restaurar datos. Los desactivados siguen sin poder entrar y los roles se mantienen; los cortes caducan solos. Se pierde la pantalla para reactivar: a mano, `UPDATE usuario SET activo = true WHERE email = '…';` en `auth_db`.

## Actualizar a las parroquias y los datos de los 14 cantones

> **Desplegado el 26/12/2026**, junto con Google, la verificación en dos pasos y la app en el navegador. Los datos simulados se renovaron el mismo día, tras ensayarlo sobre una copia de producción.

1. Unir `feature/parroquias-datos-demo` a `main`.
2. En la VM, `df -h /`: deben quedar al menos 10 GB libres antes de construir.
3. `cd ~/aedex && bash scripts/desplegar.sh`. Respalda, descarga, compila y levanta. Las colecciones nuevas, sus índices y la parroquia de cada ovitrampa se crean solos al arrancar.
4. **Parroquias urbanas:** van incluidas, citando a la Prefectura de El Oro y la LOTAIP 2023 ([FUENTES.md](fase5/FUENTES.md#límites-cantonales-y-parroquiales)). Si hubiera que retirarlas, poner `PARROQUIAS_URBANAS=no` en `.env` y:
   ```bash
   docker compose up -d inspection-service       # quedan las 64 oficiales, con los mismos totales
   ```
5. Zonas de respaldo de la instalación por QR, con los límites oficiales. No cambia ninguna ovitrampa existente:
   ```bash
   docker compose exec tag-service node dist/cantones/cli.js
   ```
6. Datos de demostración. Enseña los conteos por base; escribir `SI` solo si coinciden con lo esperado:
   ```bash
   bash scripts/datos-demo.sh resembrar
   bash scripts/datos-demo.sh verificar
   ```

**Comprobación:** en el panel, el selector de parroquia ofrece las 64 oficiales y, dentro de su cabecera, las 26 urbanas; el mapa cita por separado a CONALI y a la Prefectura de El Oro (LOTAIP 2023). Los QR impresos siguen abriendo su ovitrampa.

**Vuelta atrás.** Caso A del [plan](#plan-para-volver-atrás). No hace falta deshacer nada en la base: la versión anterior ignora las colecciones y los campos nuevos. Para volver también a los datos de demostración anteriores, restaurar la copia que hizo el paso 3 (caso B), que pierde lo registrado después.

## Actualizar a la privacidad definitiva y Google

> **Desplegado el 26/12/2026.** La app de Google está *In production*: entra cualquier cuenta.

**El servidor va antes que la app.** El APK anterior sigue funcionando con el servidor nuevo.

1. En `~/aedex/.env`: `CONTACTO_APP=velajoel2005@gmail.com` y `GOOGLE_CLIENT_ID=` con el ID del cliente **web** (o vacío, para desplegar sin Google). Subir la copia nueva a 1Password ([paso 6](#6-crear-el-env-y-guardarlo)).
2. `bash scripts/desplegar.sh`. Respalda, compila y levanta; la migración de `auth_db` se aplica sola al arrancar.
3. Compilar e instalar el APK ([paso 12](#12-la-app-del-teléfono)).
4. En Google Cloud, completar **Branding** y publicar (abajo).

### Entrar con Google

Gratis y sin tarjeta. No se usa ningún secreto: si Google muestra un «client secret», no copiarlo.

1. `https://console.cloud.google.com` → **New project** → `AEDEX`.
2. **Google Auth Platform → Get started**: nombre `AEDEX`, correo de soporte y contacto `velajoel2005@gmail.com`, audiencia **External**.
3. **Data Access**: solo `openid`, `.../auth/userinfo.email` y `.../auth/userinfo.profile`.
4. **Clients → Create client → Web application**, `AEDEX web`. *Authorized JavaScript origins* (sin barra final; *redirect URIs* vacío):

   ```
   http://localhost
   http://localhost:4200
   http://localhost:8088
   http://localhost:8100
   http://127.0.0.1:4200
   http://127.0.0.1:8088
   https://aedex.app
   ```

   Su **Client ID** es el valor de `GOOGLE_CLIENT_ID`.
5. **Clients → Create client → Android**, `AEDEX Android`: paquete `ec.vectortrack.campo` y la huella SHA-1 de la llave que firma el APK. Su ID no se copia a ningún sitio. La huella:

   ```powershell
   & "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" -list -v -keystore "$env:USERPROFILE\.android\debug.keystore" -alias androiddebugkey -storepass android
   ```
6. Con `https://aedex.app/privacidad` ya publicada: **Branding** → Home page `https://aedex.app`, Privacy policy `https://aedex.app/privacidad`, Authorized domain `aedex.app`, sin logotipo. Después **Audience → Publish app**.

Los cambios de Google pueden tardar desde minutos hasta unas horas. Google borra los clientes que pasan 6 meses sin uso y avisa 30 días antes.

**Aplicar un cambio de la variable** (no basta `restart`):

```bash
docker compose up -d auth-service
```

**Comprobación:**

```bash
curl -s -X POST https://aedex.app/api/auth/google/inicio | grep -o '"activo":[a-z]*'
```

Sale `"activo":true` con la variable puesta y `"activo":false` sin ella. Después, entrar de verdad en el panel y en la app ([PRUEBA-MOVIL.md](PRUEBA-MOVIL.md#entrar-con-google)).

**Apagar solo Google:** dejar `GOOGLE_CLIENT_ID=` vacío y aplicar. El botón desaparece. Quien no tiene contraseña no puede entrar mientras tanto; sus datos siguen ahí.

**Vuelta atrás a la versión anterior.** Caso A del [plan](#plan-para-volver-atrás). La versión anterior ignora la columna nueva, y las cuentas sin contraseña no podrían entrar ni eliminarse. Es preferible apagar solo Google.

## Actualizar a la verificación en dos pasos

Supervisión y administración pueden pedir además un código de una app autenticadora. La migración `V3__segundo_factor.sql` de `auth_db` solo añade tres tablas.

**1. Respaldar** (`scripts/respaldo.sh` en la VM; `scripts/respaldo-local.ps1` en la PC).

**2. La clave.** Una VM nueva ya la recibe de `generar-env.sh`. En un `.env` que ya existe, sin mostrarla:

En la VM:

```bash
grep -q '^SEGUNDO_FACTOR_CLAVE=.' .env || { sed -i '/^SEGUNDO_FACTOR_CLAVE=/d' .env; printf '\nSEGUNDO_FACTOR_CLAVE=%s\n' "$(openssl rand -hex 32)" >> .env; }
```

En la PC (PowerShell, desde la raíz del proyecto):

```powershell
& {
  $ruta = (Resolve-Path '.\.env' -ErrorAction Stop).Path
  $latin1 = [Text.Encoding]::GetEncoding(28591)
  $texto = $latin1.GetString([IO.File]::ReadAllBytes($ruta))
  if ($texto -match '(?m)^SEGUNDO_FACTOR_CLAVE=[^\r\n]*\S') { return 'Ya tenía valor: no se cambió nada.' }
  $texto = [regex]::Replace($texto, '(?m)^SEGUNDO_FACTOR_CLAVE=[^\r\n]*\r?\n?', '')
  if ($texto.Length -gt 0 -and -not $texto.EndsWith("`n")) { $texto += "`r`n" }
  $bytes = New-Object byte[] 32
  $azar = [Security.Cryptography.RandomNumberGenerator]::Create()
  $azar.GetBytes($bytes); $azar.Dispose()
  $clave = [BitConverter]::ToString($bytes).Replace('-', '').ToLower()
  $texto += "SEGUNDO_FACTOR_CLAVE=$clave`r`n"
  [IO.File]::WriteAllBytes($ruta, $latin1.GetBytes($texto))
  'Listo: clave guardada en .env (no se muestra).'
}
```

Guárdala en el gestor de contraseñas: **no va en los respaldos**, y si se pierde o cambia, ninguna verificación vuelve a validar (se restablecen una a una con `scripts/restablecer-2fa`). Sin la variable, la función no se ofrece.

**3. Actualizar** como en «Uso diario» y repartir el APK nuevo a supervisión. Un APK anterior no puede entrar con una cuenta que la active: muestra «Actualiza la app».

**Obligatoria por rol (opcional):** `SEGUNDO_FACTOR_OBLIGATORIO=SUPERVISOR,ADMIN` y `docker compose up -d`. Quien no la tenga la activa al entrar.

**Antes de activarla, ten un segundo ADMIN**: solo otro ADMIN puede restablecerla desde el panel. Si nadie puede entrar:

```bash
bash scripts/restablecer-2fa.sh
```

En la PC: `powershell -ExecutionPolicy Bypass -File scripts/restablecer-2fa.ps1`. Pide el correo, muestra id y rol, exige escribir `SI`, lo anota y cierra las sesiones de esa cuenta.

**Volver atrás:** la versión anterior arranca con las tablas nuevas presentes, pero **deja de pedir el código a todos**.

**Restaurar `auth_db` en la PC** (se pierde lo escrito después del respaldo; `CARPETA` es la del respaldo en `respaldos/`):

```powershell
docker compose stop auth-service
docker exec postgres sh -c 'dropdb -U "$POSTGRES_USER" --force auth_db'
docker compose run --rm postgres-init
docker cp respaldos/CARPETA/auth_db.dump postgres:/tmp/auth_db.dump
docker exec postgres sh -c 'pg_restore -U "$POSTGRES_USER" --exit-on-error -d auth_db /tmp/auth_db.dump'
docker compose up -d auth-service
```

Con el código nuevo, el último paso vuelve a migrar. Para quedarse sin la migración, pasa antes a la rama anterior y arranca con `docker compose up -d --build auth-service`.

## Actualizar a la app en el navegador (app.aedex.app)

> **Desplegado el 26/12/2026.**

La app de campo se publica también en `https://app.aedex.app`, para quien no puede instalar el APK (iPhone). Usa el mismo servidor, cuentas y datos. El panel sigue en `https://aedex.app`.

**1. DNS.** En Name.com → **aedex.app → Manage DNS Records**, añadir: **Type** `A`, **Host** `app`, **Answer** la misma IP que el registro sin *Host*, **TTL** `300`. Sin `AAAA`. Antes de desplegar, comprobar que responde:

```powershell
nslookup app.aedex.app 1.1.1.1
```

**2. `.env` de la VM.** Añadir la línea (sin ella, el panel sigue igual y la app no se publica) y subir la copia nueva a 1Password ([paso 6](#6-crear-el-env-y-guardarlo)):

```bash
grep -q '^DOMINIO_APP=' .env || printf '\nDOMINIO_APP=app.aedex.app\n' >> .env
```

**3. Google Cloud**, cliente web `AEDEX web` (si hay `GOOGLE_CLIENT_ID`):

- *Authorized JavaScript origins*: añadir `https://app.aedex.app` (y `http://localhost:8089` para probar en la PC).
- *Authorized redirect URIs*: añadir `https://app.aedex.app/google` (y `http://localhost:8089/google`). La usa solo la app añadida a la pantalla de inicio del iPhone.

**4. Desplegar** como en «Uso diario». El script comprueba las dos direcciones; el certificado de la nueva puede tardar un minuto. En la vista pública aparece «Abrir la app».

**5. Probar** en un iPhone con la lista de [PRUEBA-MOVIL.md](PRUEBA-MOVIL.md#app-en-el-navegador-iphone).

**Si Google falla en la app instalada del iPhone:** poner `REDIRECCION_PERMITIDA = false` en `movil/src/app/core/google-redireccion.ts` y volver a desplegar; en su lugar sale la explicación. El correo y Safari siguen funcionando.

**Quitar la app web:** borrar la línea `DOMINIO_APP` del `.env` y `bash scripts/desplegar.sh`. Quien la tenga instalada conserva la copia guardada en su teléfono, pero ya no podrá entrar ni enviar.

## Actualizar a los datos realistas

> **Desplegado el 26/12/2026**, con la limpieza y la carga, tras ensayarlo sobre una copia de producción.

Sin migraciones. Trae las 50 personas inventadas, 17 semanas de historia y el nivel de dengue en la portada.

1. En `~/aedex/.env`, las tres `DEMO_CLAVE_*`, y las 22 fotos en la VM ([paso 9](#9-cuentas-y-datos-de-demostración)).
2. Si `git status --short` enseña algo en `datos-demo/entradas/`, moverlo a `respaldos/entradas-previas/`: `git pull` se detendría. Desde esta versión el servidor guarda las suyas en `datos-demo/entradas/servidor/`.
3. `RESPALDO_DIR=respaldos/carga bash scripts/desplegar.sh`. La carpeta aparte evita que `respaldo.sh` borre las copias antiguas: conserva 7 por carpeta.
4. Quitar los restos de pruebas y cargar los datos (abajo).

### Quitar los restos de pruebas del servidor

Los `.ps1` equivalentes son solo para el stack local. Cada paso depende del anterior:

```bash
export RESPALDO_DIR=respaldos/carga
bash scripts/respaldo.sh
bash scripts/probar-respaldo.sh respaldos/carga/<fecha>
bash scripts/limpiar-pruebas.sh cuentas
bash scripts/limpiar-pruebas.sh listar respaldos/carga/<fecha> 1,2     # los id de las cuentas que se conservan
bash scripts/limpiar-pruebas.sh borrar respaldos/carga/<fecha>
```

- `probar-respaldo.sh` restaura la copia en contenedores aparte, sin red, y compara los conteos.
- `listar` solo lee y deja la lista exacta, registro por registro, en `lista-borrado.txt` dentro del respaldo. Lleva nombres y correos: no publicarla.
- `borrar` exige esa copia probada, que la lista no haya cambiado y escribir `SI`. Se niega si no quedaría ninguna cuenta ADMIN activa.
- **Se conservan** las cuentas elegidas y las inventadas, los datos reales, el pronóstico, las zonas cantonales, las 185 ovitrampas simuladas con su QR y las 12 primeras etiquetas generadas en el panel, que quedan **sin instalar** con su código y su QR.
- **Se borran** también los reportes y visitas hechos a mano por las cuentas que se conservan.

Después, `bash scripts/datos-demo.sh resembrar`.

### Repetir la carga el día antes de la defensa

Unos 20 minutos, sin el panel abierto ante nadie:

```bash
cd ~/aedex && export RESPALDO_DIR=respaldos/carga
bash scripts/respaldo.sh
bash scripts/huella-datos.sh > ~/antes.txt
bash scripts/datos-demo.sh resembrar
bash scripts/huella-datos.sh > ~/despues.txt
bash scripts/huella-datos.sh comparar ~/antes.txt ~/despues.txt
```

**Comprobación:** la última línea dice `Conservado: … sin cambios`.

- **El nivel de dengue tiene fecha de caducidad.** La portada lo oculta cuando el último dato del Ministerio tiene más de 6 semanas. Con la semana 49 de 2026 se ve hasta el **23 de enero de 2027 a las 19:00**; después hay que cargar una gaceta más reciente y reentrenar.
- La semana cambia el domingo: una defensa en domingo, lunes o martes enseña la semana en curso sin visitas, y en el panel conviene elegir la anterior.

## Actualizar a las fotos, los técnicos y los roles

> **Desplegado** en producción el 26/12/2026 (PR 22, `07aee2a`), con la asignación aplicada y la APK 1.3.0 publicada.

Lleva una migración (`V4`, se aplica sola y no cambia ninguna cuenta) y una colección nueva. No hay variables nuevas ni hace falta volver a cargar datos.

1. Desplegar como [siempre](#desplegar-una-versión-nueva), con la instantánea del disco.
2. Ver la asignación inicial, que todavía no guarda nada:

   ```bash
   docker compose exec inspection-service node dist/asignaciones/inicial.js
   ```

3. Si coincide con la tabla de [DATOS-DEMO.md](DATOS-DEMO.md#quién-visita-qué), guardarla. Repetirlo no cambia a quien ya tenga una:

   ```bash
   docker compose exec inspection-service node dist/asignaciones/inicial.js --aplicar
   ```

4. Mirar si la verificación en dos pasos es obligatoria para supervisión:

   ```bash
   grep '^SEGUNDO_FACTOR_OBLIGATORIO=' .env
   ```

   Si dice `SUPERVISOR`, quien pase a supervisión necesita una app autenticadora instalada antes de entrar.
5. [Publicar la APK](#publicar-la-apk) 1.3.0 cuando esté probada. La 1.2.0 sigue sirviendo, también para cambiar de rol.

**Comprobación:** en el panel, «Técnicos» enseña las parroquias de los 8; en Inspecciones, «Solo con foto» y abrir una enseña la miniatura.

**Volver a la versión anterior:** antes, en Usuarios, devolver a ciudadanía a quien haya pasado al equipo entrando solo con Google, porque la versión anterior no contempla personal sin contraseña. La colección nueva no estorba.

## Uso diario

### Desplegar una versión nueva

Se despliega lo que haya en `main`: antes, unir los cambios con sus pruebas pasando. Si la versión trae pasos propios, tienen su sección «Actualizar a…».

1. **Si cambia la base de datos,** con la VM apagada, crear una instantánea del disco en el portal (**Disks** → disco del sistema → **Create snapshot**, sin acceso desde la red). Se cobra: borrarla después.
2. **Encender la VM** en el portal (**Start**) y entrar por SSH. Si no conecta, revisar la [regla del puerto 22](#2-cortafuegos).
3. **Ver de dónde se parte.** Apuntar el commit, que es al que se volvería. No debe haber archivos modificados (los `??` no estorban), todo tiene que estar `healthy` y hacen falta unos 10 GB libres:

   ```bash
   cd ~/aedex && git log -1 --oneline && git status --short && docker compose ps && df -h /
   ```

4. **Variables nuevas.** Lista las que están en la plantilla y no en el `.env` de la VM, solo con el nombre. Las opcionales pueden faltar; las demás se añaden con `nano .env`, y la copia nueva se guarda en 1Password ([paso 6](#6-crear-el-env-y-guardarlo)):

   ```bash
   git fetch -q; comm -13 <(grep -oE '^[A-Z0-9_]+=' .env | sort -u) <(git show origin/main:.env.prod.example | grep -oE '^[A-Z0-9_]+=' | sort -u)
   ```

5. **Guardar las imágenes actuales,** por si hubiera que volver y no compilara:

   ```bash
   for i in $(docker images --format '{{.Repository}}' --filter 'reference=aedex-*:latest'); do docker tag "$i:latest" "$i:previa"; done
   ```

6. **Desplegar** dentro de `tmux`, para que un corte de conexión no lo interrumpa (para volver a verlo: `tmux attach -t despliegue`):

   ```bash
   tmux new -s despliegue
   ```

   ```bash
   bash scripts/desplegar.sh
   ```

   Respalda y sube la copia a Azure, trae `main`, compila las imágenes de una en una, levanta los servicios, recarga Caddy y comprueba las dos direcciones. Tarda unos 10 minutos y la web solo se corta al final, mientras se reinician los servicios. Las migraciones se aplican solas al arrancar. Si la subida a Azure falla, se detiene antes de actualizar.

7. **Si hay datos reales nuevos,** cargarlos en el orden del [paso 8](#8-primera-carga-de-datos). Para renovar los simulados, [DATOS-DEMO.md](DATOS-DEMO.md).
8. **Comprobar** desde fuera ([paso 11](#11-comprobaciones-desde-fuera)) y entrar con una cuenta.
9. **Si cambió la app,** [publicar la APK](#publicar-la-apk) **después** del servidor. La app web (`app.aedex.app`) se actualiza con el propio despliegue.
10. **Al terminar,** apagar la VM desde el portal (**Stop**), hasta ver *Stopped (deallocated)*.

**Comprobación:** `desplegar.sh` termina con `Desplegado: https://aedex.app` y `App en el navegador: https://app.aedex.app`. Si algo va mal, [Plan para volver atrás](#plan-para-volver-atrás).

### Mantenimiento

**Apagar y encender la VM:** al encender, los contenedores arrancan solos (la IP estática se conserva). Esperar unos minutos y comprobar con `docker compose ps`; si algo no está `healthy`, `docker compose up -d`. Si `ml-service` estaba detenido a mano, sigue detenido.

**Parches de seguridad (una vez al mes):** `desplegar.sh` reutiliza las imágenes base ya descargadas. Para traer las nuevas (el panel además se reconstruye sin caché, porque instala los parches de Alpine al compilarse):

```bash
cd ~/aedex && docker compose build --pull && docker compose build --no-cache panel-web && docker compose pull caddy && bash scripts/desplegar.sh
```

**Respaldar antes de una presentación:** `bash scripts/respaldo.sh`.

**Al terminar de usarla:** apagar la VM **desde el portal**, no con `shutdown` (se sigue cobrando).

### Ocultar la etiqueta «Simulado» en una presentación

Por defecto se muestra. Para ocultarla en el panel y en la app, en `~/aedex`:

1. `nano .env` y dejar la línea `MOSTRAR_ETIQUETA_SIMULADO=false` (si no está, añadirla). Solo el texto `false` la apaga.
2. Aplicarlo. No hace falta reconstruir nada, pero `restart` no sirve: no vuelve a leer `.env`.

   ```bash
   docker compose up -d api-gateway
   ```

3. Recargar el panel y cerrar y volver a abrir la app.

**Comprobación:** `curl -s https://aedex.app/api/config` responde `false` en lugar de `true`.

Siguen siempre el pie «Demo académica» y el aviso de datos simulados de los CSV. **Al terminar la presentación, volver a `true`** y repetir los pasos 2 y 3.

### Restaurar

Hace falta el mismo `.env` del que salió la copia. **Borra los datos actuales.**

```bash
bash scripts/restaurar.sh respaldos/<fecha>
```

Pide escribir `restaurar`, restaura y compara los conteos antes de volver a arrancar los servicios. Si no coinciden, los deja detenidos y muestra las diferencias.

Para traer una copia desde Blob:

```bash
AZCOPY_AUTO_LOGIN_TYPE=MSI azcopy copy "https://<cuenta>.blob.core.windows.net/respaldos/<fecha>" respaldos/ --recursive
```

En una **VM nueva**: pasos 1 a 4, apuntar el DNS a la nueva IP, copiar el `.env` de 1Password a `~/aedex/.env` (`chmod 600 .env`), `bash scripts/desplegar.sh --sin-respaldo`, traer la copia (desde Blob, antes los pasos 10.2 y 10.3; si no, con `scp` desde tu PC) y restaurar.

### Investigar un incidente: registro de accesos

Caddy no registra accesos, para no guardar direcciones IP. Para activarlo temporalmente:

1. En `infra/caddy/Caddyfile`, quitar el `#` de las cuatro líneas del bloque `log`.
2. `docker compose exec caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile` (no corta el servicio).
3. `docker compose logs -f caddy`.
4. Al terminar: `git checkout -- infra/caddy/Caddyfile`, repetir la recarga y `docker compose up -d --force-recreate caddy` para borrar los registros con IP.

## Si algo falla

### Qué mirar, en orden

Dentro de la VM, en `~/aedex`. Ninguno de estos comandos cambia nada.

1. **¿Qué está caído?** `docker compose ps -a`. Todo debe decir `healthy` (Caddy solo `Up`); `mongo-init` y `postgres-init`, `Exited (0)`.
2. **¿Qué dice ese servicio?** `docker compose logs --since 15m <servicio>`. Leer el **primer** error, no el último.
3. **¿Falta disco?** `df -h /`. Si pasa del 80 %: `docker builder prune` borra la caché de compilación y `docker image prune` las imágenes que ya no se usan. **Nunca `docker system prune --volumes`**: borra las bases.
4. **¿Falta memoria?** `free -h` y `sudo dmesg | grep -i "out of memory"`. Qué gasta cada uno: `docker stats --no-stream`.
5. **¿Falla solo desde fuera?** En la VM: `curl -s -o /dev/null -w "%{http_code}\n" --resolve aedex.app:443:127.0.0.1 https://aedex.app/api/config`. Si ahí da `200` y desde tu PC no, es el DNS (`nslookup`, paso 5), la regla 80/443 del NSG o que la VM está apagada.
6. **¿Certificado?** `docker compose logs caddy | grep -i -E "certificate|acme|error" | tail -20`.

**Si Caddy no consigue el certificado de Let's Encrypt:**

1. Mirar sus registros (comando de arriba) y leer el primer error.
2. Comprobar lo más habitual: que el DNS apunte a la VM (paso 5) y que el NSG tenga abiertos 80 y 443 (paso 2).
3. Si eso está bien, la salida es quitar del `infra/caddy/Caddyfile` el bloque `http://{$DOMINIO} { … }` y recargar:
   ```bash
   nano infra/caddy/Caddyfile
   docker compose exec caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
   ```
   Caddy vuelve a redirigir a HTTPS por su cuenta. **Se pierde la cabecera `noindex` en la redirección**; las respuestas por HTTPS la siguen llevando.

No reiniciar en bucle: Let's Encrypt limita los intentos fallidos. El cambio hecho en la VM impide que `desplegar.sh` actualice si el `Caddyfile` cambia en `main`: llevarlo también al repositorio o deshacerlo antes con `git checkout -- infra/caddy/Caddyfile`.

Antes de tocar datos, `bash scripts/respaldo.sh`.

| Lo que se ve | Causa probable | Qué hacer |
|---|---|---|
| La web da `502` | El gateway o el panel todavía arrancan, o están caídos | `docker compose ps`; `docker compose up -d` |
| `429 Demasiadas peticiones` | Límite por IP: 10 entradas o 300 peticiones por minuto | Esperar un minuto; para una red compartida, ver *Notas* |
| El mapa se ve distinto (OpenStreetMap) | `aedex.app` no está autorizado en Stadia Maps | Ver *Notas* |
| El pronóstico dice «sin datos» | `ml-service` no terminó de entrenar o falta la ingesta | `bash scripts/verificar-pronostico.sh`; paso 8 |
| La app dice que no hay conexión | El APK es el de cable, o la VM está apagada | Abrir `https://aedex.app` en el teléfono; paso 12 |
| Al escanear: «Fuera de la geocerca» | El teléfono está a más de 30 m de la ovitrampa | Paso 9.1 |

### Por paso

| Paso | Síntoma | Qué mirar | Cómo volver atrás |
|---|---|---|---|
| 1 | No deja crear la VM | Región permitida (Policy) y tamaño disponible | Probar otra región u otro tamaño de 1.2 |
| 2 | El SSH no conecta | ¿Cambió tu IP? ¿La VM está encendida? | Editar la regla 22; *Run command* |
| 2 o 3 | Te bloqueó `ufw` | *Run command*: `ufw status` | *Run command*: `ufw disable` |
| 4 | `Permission denied (publickey)` | La clave pública en *Deploy keys* y `~/.ssh/config` | Borrar la clave en GitHub y repetir el paso |
| 5 | `nslookup` da otra IP | Registros sobrantes en Name.com; esperar el TTL | Corregir el registro `A` |
| 7 | Falla una compilación | El mensaje; `df -h` (disco) y `free -h` (memoria) | Repetir `desplegar.sh --primera-vez --sin-pull --sin-respaldo`: retoma lo ya compilado |
| 7 | «la API no responde por HTTPS» | `docker compose logs caddy`, el DNS (paso 5) y las reglas 80/443 | Corregir y `docker compose restart caddy`. No reiniciar en bucle: Let's Encrypt limita los fallos |
| 7 | `mongo-init` falla o un servicio se reinicia | `docker compose logs mongo-init` y el del servicio. ¿Se cambió el `.env` después del primer arranque? | Volver al `.env` de 1Password |
| 8 | Una fuente no da `OK` | El mensaje de `ingest` (la fuente puede estar caída) | Repetir más tarde; no duplica datos |
| 8 | `verificar-pronostico.sh` dice `NO` | `docker compose logs ml-service` | Esperar; repetir la ingesta y `docker compose restart ml-service` |
| 10 | `403` al subir | El rol y dónde está asignado | Usar `scp` mientras tanto |
| Actualizar | La versión nueva falla | `docker compose logs` | *Plan para volver atrás*, caso A |

## Plan para volver atrás

Elegir según lo que se rompió. En los tres primeros casos no se pierde la VM.

**Antes de un cambio grande:** `bash scripts/respaldo.sh` y, en el portal, disco del sistema → **Create snapshot** (borrarla cuando ya no haga falta, porque se cobra).

**A. La versión nueva falla, los datos están bien.** Volver al código anterior:

```bash
cd ~/aedex
git log --oneline -5
git switch --detach <commit-bueno>
bash scripts/desplegar.sh --sin-pull
```

**Ensayado el 26/12/2026** en la PC, con una copia de producción y los datos simulados nuevos: de la versión de diciembre (`f2b8cfd`) a la anterior (`ce2507d`). Arranca, dejan entrar las cuentas con contraseña y no se pierde ningún registro. Las imágenes de `ce2507d` quedaron en la VM con la etiqueta `:previa`, por si no compilara.

`--sin-pull` es obligatorio: sin rama no hay de dónde traer. Para volver a seguir `main` cuando esté arreglado: `git switch main` y `bash scripts/desplegar.sh`.

**B. Además se dañaron los datos.** Tras el paso A, restaurar la copia que se hizo justo antes de actualizar (`ls respaldos/`: la fecha está en UTC). **No es la más reciente**: el paso A hace otra, ya con los datos dañados. Se pierde lo registrado después de la copia.

```bash
bash scripts/restaurar.sh respaldos/<fecha>
```

**C. Se cambió algo en `.env` y dejó de arrancar.** Volver a poner el `.env` de 1Password y `docker compose up -d`.

**D. La VM no responde o quedó inservible.** Restaurar la instantánea del disco, o crear una VM nueva (ver *Restaurar*). Si la IP cambia, actualizar el registro `A` del paso 5.

**Empezar de cero, solo si todavía no hay datos que conservar:** `docker volume ls` para ver qué se va a perder y `docker compose down -v`. Borra bases, certificados y cuentas.

## Notas

- **Etiquetas:** la URL grabada es `https://aedex.app/{uuid}?s={firma}` y admite 100 caracteres: la base puede tener 17 como máximo. La app rechaza el formato anterior (`…/t/{uuid}`) pidiendo imprimir el QR nuevo.
- **Muchas personas en una misma red** salen por una sola IP y pueden chocar con 10 inicios de sesión por minuto o 30 reportes al día: subir `RATE_LIMIT_LOGIN_POR_MIN` y `REPORTES_LIMITE_IP_DIA` en `.env` y `docker compose up -d`.
- **Mapa:** autorizar `aedex.app` en Stadia Maps ([MAPA.md](MAPA.md)); sin ello usa OpenStreetMap.
