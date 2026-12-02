# SIRE — movilidad conectada

Demo local con servidor Node, POS del conductor, app nativa iPhone y panel de administración. Las tres interfaces comparten diseño verde profundo, fondos claros, tarjetas, estados de carga y transiciones. El lector RC522 cobra por USB; el iPhone **simula NFC por HTTP**, sin Apple Pay/Wallet/Core NFC.

**COM3 queda libre por solicitud del usuario.** El `.env` local tiene `SERIAL_PORT=`. No cambiarlo hasta terminar las pruebas del lector con el Monitor Serie.

## Entrar a las aplicaciones

Contraseña inicial de las cuentas de demostración: **`SireDemo2026!`**.

| Aplicación / rol | Correo |
| --- | --- |
| iPhone · pasajero Saulo | `saulo@sire.pe` |
| POS · conductor | `chofer@sire.pe` |
| Administrador · ATU | `atu@sire.pe` |
| Administrador · empresa | `empresa@sire.pe` |
| Administrador · inspector | `inspector@sire.pe` |

1. Primer ingreso: correo y contraseña.
2. Crear un **PIN personal de seis dígitos** y escribirlo otra vez para confirmar. No existe un PIN predeterminado.
3. En los siguientes ingresos el dispositivo recuerda la cuenta y solicita únicamente ese PIN.
4. “Bloquear” conserva la cuenta; “Cerrar sesión”/“Cambiar cuenta” elimina el dispositivo recordado y vuelve al ingreso completo.
5. “Olvidé mi clave” permite volver a entrar con correo y contraseña y elegir un PIN nuevo para ese dispositivo.

En el iPhone se bloquea al pasar la app a segundo plano. En navegador se bloquea al volver de una pestaña oculta durante al menos un minuto, al recargar o al abrir otra vez. La sesión de acceso vence a los 15 minutos y pide PIN. Cinco PIN incorrectos bloquean el desbloqueo durante un minuto.

El administrador **ya no permite cambiar de rol con un selector**: el servidor aplica los permisos de la cuenta. ATU configura tarifas, empresa ve su recaudo e inspector consulta operaciones/incidencias. El pasajero solo consulta y paga con su propia cuenta; solo el conductor puede simular una tarjeta HTTP.

Para recordar el navegador, usar siempre el mismo origen (por ejemplo `http://localhost:5173`); `localhost` y la IP LAN tienen almacenamientos diferentes.

Desde SIRE móvil se pueden registrar pasajeros; el alta pública siempre se limita a ese rol. ATU crea conductores, supervisores (rol inspector) y empresas desde “Registrar personal”; una empresa solo puede añadir conductores. Las cuentas nuevas se guardan junto con sus hashes de contraseña en `sire-server/data/auth.json`. El chofer conserva su sesión durante la jornada (12 horas) y al volver a la pestaña no se bloquea automáticamente; los botones de bloqueo y cierre de jornada siguen disponibles.

En POS se elige tarifa y pasajero para cada cobro de demostración. Después de cada pago aprobado, la tarifa queda sin seleccionar para evitar cobrar al siguiente pasajero por accidente. El reloj y el bus de la línea de tiempo avanzan desde que el conductor abre la ruta; Empresa ve conductor, estado, hora y paradero actual. El POS muestra exactamente cuatro posiciones: paradero anterior, actual (o ubicación entre paraderos) y los dos siguientes; posiciones sin datos se indican explícitamente. Los números de operación y ticket son únicos durante el proceso del servidor y tienen entre 7 y 8 dígitos; Supervisor puede confirmar buscando el número de ticket.

## Qué se guarda

- Móvil: identificador del dispositivo en **Expo SecureStore** (Keychain del iPhone). No guarda contraseña ni PIN.
- Navegador: identificador de dispositivo y datos básicos en `localStorage`. No guarda contraseña ni PIN; el token de acceso permanece solo en memoria.
- Servidor: `sire-server/data/auth.json` guarda hashes del identificador y del PIN con sal individual (`scrypt`), más contadores de intentos. Este archivo persiste entre reinicios y está excluido de Git. No borrarlo si se desean conservar los dispositivos/PIN.
- Cobros, saldos, tarifas y auditoría siguen **en memoria** para la demo: reiniciar Node restaura la semilla. La sesión recordada permanece, pero se pide PIN al recuperar acceso.

Las cuentas son una semilla de demostración. `DEMO_PASSWORD` cambia su contraseña inicial en `sire-server/.env`; `DEMO_EMAIL` cambia el correo de Saulo. La demo usa HTTP en LAN: para producción faltan HTTPS y gestión real de identidades, recuperación y persistencia transaccional. No se presenta como un servicio financiero de producción.

## Arranque en Windows

Desde `D:\SAULO SOTO SILVESTRE\SIRE\sire`. Usar `npm.cmd` y `npx.cmd` porque PowerShell bloquea `npm.ps1`; no cambiar la política de ejecución. En macOS/Linux usar `npm`/`npx`.

En una copia nueva:

```powershell
npm.cmd ci --prefix sire-server
npm.cmd ci --prefix sire-pos
npm.cmd ci --prefix sire-mobile
npm.cmd ci --prefix sire-admin
```

Los `.env` ya existen en esta copia. Si faltan en otra copia, crearlos desde `.env.example`, sin sobrescribir configuraciones previas.

### 1. Configurar red

Laptop e iPhone en la misma WiFi. IP detectada: **192.168.18.115**. Consultar `ipconfig` o la consola de Node al arrancar. Desde la raíz:

```powershell
node scripts/configure-lan.mjs
# Si hay varias interfaces, indicar la WiFi:
node scripts/configure-lan.mjs 192.168.18.115
```

Actualiza los `.env` de POS/admin y `expo.extra.apiUrl` en `sire-mobile/app.json`. Reiniciar Vite y Expo después. La tarjeta móvil ahora la determina la sesión autenticada, no una constante del cliente.

En Safari del iPhone abrir `http://192.168.18.115:5000/api/health`: debe responder `ok: true`. No usar `localhost` desde el teléfono. Si falla: revisar misma red, aislamiento WiFi, permiso de red local y firewall para Node en red privada (puertos 5000 y 8081).

Plan B: conectar la laptop al hotspot del iPhone, obtener la nueva IP y ejecutar el configurador. Probar `/api/health` antes de abrir Expo. Si hay aislamiento entre dispositivos, usar otra red compartida. Un túnel de Metro no vuelve accesible por sí solo la API LAN.

### 2. Tres terminales principales

Cada terminal parte de la raíz. Mantenerlas abiertas.

**Servidor — primero:**

```powershell
cd sire-server
npm.cmd start
```

**POS — segundo:**

```powershell
cd sire-pos
npm.cmd run dev -- --port 5173 --strictPort
```

Abrir `http://localhost:5173`, entrar como conductor y crear el PIN. `VITE_DEMO=true` muestra “Simular tarjeta”; `false` lo oculta. SSE autenticado y polling de respaldo de 1 segundo mantienen los resultados en vivo.

**Móvil — tercero:**

```powershell
cd sire-mobile
npx.cmd expo install --fix
npx.cmd expo start -c --lan --port 8081
```

Escanear QR con el iPhone y abrir Expo Go compatible con **Expo SDK 57**, la versión del proyecto recibido. Si no aparece QR, abrir `exp://192.168.18.115:8081` desde Safari. Permitir red local. No usar versión web. El simulador iOS requiere macOS/Xcode; en esta laptop se usa el iPhone real.

Entrar con Saulo, crear/confirmar seis dígitos y probar bloquear/desbloquear. La app actualiza saldo cada 2 s, conserva datos si falla la conexión y muestra el error. Ante timeout de un pago, usar “Consultar / reintentar el mismo pago” antes de iniciar otro.

**Administrador — cuarta terminal opcional:**

```powershell
cd sire-admin
npm.cmd run dev -- --port 5174 --strictPort
```

Abrir `http://localhost:5174`. Elegir el rol iniciando sesión con su correo; para cambiarlo, cerrar sesión. Empresa refresca recaudo cada 2 s. ATU tiene actualización manual del recaudo para no descartar una tarifa en edición.

Node de esta laptop es 22.12.0. React Native/Metro declaran soporte desde **22.13.0 en la rama 22**; para una instalación nueva utilizar Node 22.13+ o 24.3+. Metro se limita a un trabajador para reducir memoria.

## Arduino y tarjetas

Por ahora el servidor **no abre COM3**. Cuando el lector funcione y se quiera integrar:

```powershell
cd sire-server
npm.cmd run ports
```

Cerrar Monitor Serie/Serial Plotter antes de conectar Node. Editar `.env`:

```dotenv
PORT=5000
SERIAL_PORT=COM3
CARD_UID_SAULO=REEMPLAZAR_POR_UID_HEXADECIMAL
CARD_UID_REGULAR=REEMPLAZAR_POR_SEGUNDO_UID
BALANCE_REGULAR=0.50
TRANSFER_DISCOUNT=0.50
```

No dejar esos textos de ejemplo: usar UID reales hexadecimales de 4 a 10 bytes, sin separadores, o dejar los campos vacíos. Para obtenerlos, Monitor Serie a **9600 baudios**, acercar tarjeta, copiar el texto que sigue a `UID:`. Cerrar el monitor y reiniciar Node. En macOS usar `/dev/cu.usbmodem...` según `npm run ports`.

La cuenta Saulo (Universitario, S/ 42,50) comparte la tarjeta virtual `868413-59511-6542` y `CARD_UID_SAULO`. La cuenta regular Ana comparte `112233-44556-7788` y `CARD_UID_REGULAR`; saldo configurable, S/ 0,50 para ensayar rechazo. Luis (`998877-66554-3322`) es escolar con S/ 0,50. `BLOCKED` está bloqueada. Cualquier UID no registrado debe ser rechazado.

Formato serial: entrada `UID:AABBCCDD\n`; salida `OK,0.75,41.75\n` o `ERR,SIN_SALDO\n`. Lecturas iguales en menos de 3 segundos se ignoran sin segundo cobro/respuesta. La lectura física llama directamente al motor; no necesita una sesión HTTP de conductor, pero sí una tarifa elegida.

## Diagnóstico rápido

Abrir “diagnóstico” en el POS. Muestra puerto, última línea, UID, registro y respuesta al LCD. `/api/health` es público para comprobar conectividad; `/api/diagnostics` requiere sesión de chofer o ATU.

| Mensaje | Revisar |
| --- | --- |
| `SIN_CONEXION_API` | Servidor encendido, IP, WiFi, firewall y permiso de red local. |
| `API_TIEMPO_AGOTADO` | Terminal del servidor; revisar saldo antes de repetir un pago. |
| `SIN_HARDWARE` | Puerto deliberadamente vacío. HTTP/iPhone funcionan y COM3 queda libre. |
| `PUERTO_OCUPADO_O_SIN_PERMISO` | Cerrar Monitor Serie y otras aplicaciones que usan COM3. |
| `PUERTO_NO_ENCONTRADO` / `ARDUINO_DESCONECTADO` | Cable USB, `npm run ports`, corregir puerto y reiniciar Node. |
| `SIN_LECTURA_UID` | USB abierto, pero aún no llegó un UID. Revisar lector, cableado, alimentación, tarjeta y sketch. |
| `UID_INVALIDO` | Enviar `UID:` + hexadecimal sin separadores + salto de línea, 9600 baudios. |
| `TARJETA_NO_REGISTRADA` | El UID sí llegó. Vincularlo a su cuenta en `.env` y reiniciar. |
| `SIN_TARIFA` / `SALDO_INSUFICIENTE` / `TARJETA_BLOQUEADA` | Rechazo de negocio, no error de conexión. |
| `ERROR_RESPUESTA_LCD` | Falló la escritura USB. Revisar cable/sketch; comprobar saldo antes de repetir. |
| Sesión bloqueada / HTTP 401 | Ingresar PIN; si se eliminó el dispositivo, entrar con correo y contraseña. |
| HTTP 403 | La cuenta no tiene permiso para esa aplicación/acción. |

`[Serial → LCD] OK,...` confirma intento de escritura; verificar la pantalla física por separado. Se comprobó anteriormente apertura de COM3 y mensaje del sketch, pero **no una lectura/cobro físico**.

## Ensayo de tres minutos

Antes: cuentas ingresadas y PIN configurados, servidor recién reiniciado, volver a desbloquear las apps. Saulo comienza en S/ 42,50; segunda tarjeta con S/ 0,50.

1. **0:00–0:30:** mostrar las interfaces y explicar que el pago iPhone simula NFC. Conductor selecciona **S/ 1,50**.
2. **0:30–1:15:** acercar tarjeta física de Saulo. Servidor responde `OK,0.75,41.75`. Verificar LCD/LED/buzzer, confirmación POS, tarifa tachada y saldo móvil **S/ 41,75**.
3. **1:15–2:15:** tocar tarjeta verde del iPhone. Ondas, confirmación **S/ 0,75**, saldo **S/ 41,00**, ticket real y reflejo POS.
4. **2:15–3:00:** segunda tarjeta física: saldo insuficiente y `ERR,SIN_SALDO`, POS rojo y LED según sketch. Empresa debe mostrar **S/ 1,50** y dos aprobaciones.

Sin Arduino: botón de simulación del POS o CLI. No se promete señal de LCD/LED en una simulación HTTP.

## Pruebas

Desde la raíz:

```powershell
npm.cmd test --prefix sire-server
npm.cmd run build --prefix sire-pos
npm.cmd run build --prefix sire-admin
cd sire-mobile
npx.cmd expo export --platform ios --output-dir dist-ios --max-workers 1
```

La suite incluye motor, transbordos (otra ruta, frontera de 90 min, vencimiento y reloj futuro), antidoble lectura, serial, REST, SSE autenticado, permisos por rol, persistencia de PIN, rate limit, bloqueo y revocación de sesión. Usa estado aislado, sin tocar COM3 ni el saldo de la demo activa.

Ensayo del servidor **activo** desde la raíz, después de reiniciarlo:

```powershell
node scripts/check-demo.mjs
```

Sí modifica saldos; usa sesiones temporales de pasajero, conductor y ATU y las revoca al terminar. Debe terminar con Saulo S/ 41,00, dos movimientos y liquidación S/ 1,50. Reiniciar Node después para presentar. Usa `DEMO_PASSWORD` de `.env` si se cambió.

Simular lectura, con tarifa ya elegida:

```powershell
cd sire-server
npm.cmd run sim:card
npm.cmd run sim:card -- 998877-66554-3322
```

Estos comandos crean/revocan una sesión de conductor de ensayo sin imprimir tokens/PIN. Transbordo aislado: `node --test --test-name-pattern=transbordo test/engine.test.js` desde `sire-server`. Bundle servido por Expo: `node scripts/check-metro.mjs` desde la raíz, con Metro activo.

### Checklist manual de interfaces

- [ ] Primer ingreso correcto y rechazo de credenciales incorrectas.
- [ ] Crear/confirmar PIN; cerrar y reabrir: pide solo PIN.
- [ ] Cinco PIN erróneos bloquean temporalmente; un PIN correcto funciona después.
- [ ] Cambiar app en iPhone pide PIN al volver; “Cerrar sesión” pide correo otra vez.
- [ ] POS confirma pagos y vuelve a espera a los 4 s; lector/diagnóstico accesibles.
- [ ] ATU, empresa e inspector ven únicamente las opciones de su cuenta.
- [ ] Abrir menú, rutas, ticket y animación NFC en el iPhone real.
- [ ] Probar salida de red: mensaje claro sin pantalla en blanco.
- [ ] Cuando se reactive COM3, verificar UID/LCD/LED/buzzer con el lector físico.

No se declara verificación visual en navegador/iPhone: la herramienta de esta sesión no tiene navegador conectado ni acceso a la pantalla del iPhone. Las compilaciones y pruebas de API no sustituyen ese checklist.

## Git, Railway y Expo Go

El repositorio es un monorepo: se sube una sola vez a GitHub y Railway crea tres servicios desde ese mismo repo. No se suben `.env`, cuentas locales ni builds; `.gitignore` los excluye y conserva los `.env.example`.

En Railway, crea estos servicios desde el mismo repositorio y configura la raíz/configuración indicada:

| Servicio | Root directory | Railway config file |
| --- | --- | --- |
| API (recomendado) | `/` | `/railway.json` |
| POS | `/` | `/sire-pos/railway.json` |
| Admin | `/` | `/sire-admin/railway.json` |

El `railway.json` de la raíz configura el API y corrige el error de Railpack “No start command detected” cuando el servicio se crea apuntando al repositorio completo. Alternativamente, usa Root directory `/sire-server` y Railway config file `/sire-server/railway.json`.

Despliega primero la API y genera su dominio público HTTPS. En el servicio API define `DEMO_PASSWORD` con una contraseña fuerte, `DEMO_EMAIL` si quieres cambiar el usuario pasajero inicial y `CORS_ORIGINS` con los dominios HTTPS del POS y Admin separados por coma. `PORT` lo proporciona Railway. Deja `SERIAL_PORT` vacío; no hay lector USB en Railway.

En Variables del servicio API, agrega `DATABASE_URL` como referencia a `Postgres.DATABASE_URL` (`${{Postgres.DATABASE_URL}}`), no como URL copiada a mano. La API ejecuta la migración `sire-server/migrations/001_runtime_state.sql` y guarda su estado en `sire_runtime_state`; `/api/health` debe indicar `storage: "postgres"`. En POS y Admin define `VITE_API_URL` como la URL HTTPS de la API, por ejemplo `https://sire-api.up.railway.app`, y redepliega ambos para que Vite la incorpore al build. En POS define `VITE_DEMO=false` para ocultar el simulador de tarjetas.

El snapshot JSONB conserva cuentas, tarjetas, saldos, tarifas, pagos, liquidaciones, auditoría, incidencias, usuarios y dispositivos/PIN (solo hashes). Las mutaciones del API se serializan y se guardan antes de confirmar la respuesta; las sesiones de acceso se recrean con el PIN al reiniciar. Esta persistencia es para la demo y requiere una sola réplica de API. No es un ledger relacional ni está preparado para escalar varias réplicas o manejar dinero real.

### Expo Go contra la API Railway

Expo Go **no se despliega en Railway**. Railway aloja la API; Expo Go obtiene el código JavaScript desde Metro en tu computadora. Para probar la app móvil usando datos/API remotos, crea `sire-mobile/.env` (está ignorado por Git) con:

```dotenv
EXPO_PUBLIC_API_URL=https://sire-api.up.railway.app
```

Luego ejecuta `npx.cmd expo start -c --lan` desde `sire-mobile` y escanea el QR con el teléfono en la misma red WiFi. El teléfono descarga el bundle desde tu computadora, pero las solicitudes de login, saldo y recarga van a Railway. La computadora y Metro deben seguir encendidos. Para abrir la app sin una computadora con Metro, hace falta generar y distribuir un build nativo con EAS; eso ya no es Expo Go.

La recarga añadida es únicamente simulada. Con `DATABASE_URL` configurada, saldos, cobros, recargas, flota, operaciones y autenticación persisten entre reinicios en el snapshot PostgreSQL. Sin esa variable, el servidor local vuelve al estado demo en memoria. No usar con dinero real hasta migrar a tablas relacionales, revisar concurrencia y añadir controles de producción.

Los archivos `railway.json` usan la configuración como código actual de Railway. La documentación de Railway indica que este formato legado deja de aplicarse el **1 de diciembre de 2026**; antes de esa fecha habrá que migrar estos valores a la configuración de infraestructura vigente o definirlos en el dashboard.

## API y límites

Autenticación: `POST /api/auth/login`, `/setup-pin`, `/unlock`, `/lock`, `/logout`. Sesión por `Authorization: Bearer …`. Para SSE el POS obtiene un ticket de un solo uso en `/api/auth/events-ticket`; el token de acceso no se coloca en la URL.

Servicios: `/api/trips/active`, `/api/trips/fare`, `/api/pos/state`, `/api/pay`, `/api/wallet/recharge`, `/api/me/dashboard`, `/api/tickets/last`, `/api/tariffs`, `/api/audit`, `/api/validations`, `/api/validations/lookup`, `/api/settlements`, `/api/fleet`, `/api/users`, `/api/incidents`, `/api/events`, `/api/diagnostics`, `/api/health`.

Un rechazo de negocio devuelve HTTP 200 con `status: REJECTED`; peticiones inválidas 400, sin sesión 401, sin permiso 403 y bloqueo por intentos 429. `requestId` evita doble débito/crédito al reintentar un pago o recarga durante la vida del proceso. Las cuentas y saldos pertenecen al pasajero, no a cada tarjeta; solo los cobros aprobados acumulan liquidación.

El planificador ofrece itinerarios ilustrativos, indicados en pantalla. Recargar permite simular S/ 10, S/ 20 o S/ 50 sobre el saldo demo; no conecta con Yape, Plin ni bancos. El mapa puede requerir Internet; los pagos dependen de la API configurada.
