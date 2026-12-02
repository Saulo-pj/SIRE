# SiRE Portal

Portal estático React/Vite para publicación en Vercel. El sitio público funciona sin credenciales; el panel ATU solo consulta datos cuando hay sesión Supabase y `app_metadata.role` es `atu`.

## Desarrollo

```powershell
npm install
Copy-Item .env.example .env.local
npm run dev
```

Configura estas variables en `.env.local` y en Vercel:

- `VITE_SUPABASE_URL`: URL del proyecto Supabase.
- `VITE_SUPABASE_ANON_KEY`: clave pública `anon`/publishable. Nunca uses la clave `service_role` en el navegador.
- `VITE_ANDROID_APK_URL`: enlace HTTPS al APK de lanzamiento firmado.
- `VITE_WINDOWS_EXE_URL`: enlace HTTPS al instalador POS publicado.
- `VITE_LAN_SERVER_EXE_URL` apunta al instalador del servidor Windows.

Los enlaces de descarga quedan deshabilitados visualmente hasta configurar artefactos oficiales. No apuntes a APKs de laboratorio o builds de depuración.

## Esquema y acceso

Ejecuta [`../supabase/schema.sql`](../supabase/schema.sql) en el SQL Editor de Supabase. Las tablas de operaciones no permiten escrituras desde el cliente: los pagos, recargas, tarjetas y datos de flota deben actualizarse desde una API confiable. Las políticas ATU usan `app_metadata.role`, administrado exclusivamente desde un entorno de confianza; asignar el rol en `user_metadata` no concede acceso.

Para despliegue, selecciona `sire-portal` como Root Directory en Vercel. El build command es `npm run build` y el output es `dist`.

## 1. Contabilidad y sincronización en Supabase

SiRE existente usa Electron/Vite en caja, Express y SQLite en la PC, Expo y HCE en Android, y Arduino Uno/RC522 por USB. Mantén ese camino local operativo mientras pruebas el esquema nuevo. El portal es una aplicación Vite separada.

La migración `20261202000100_sire_offline_payments.sql` crea `users`, `cards`, `transactions` y `offline_sync_logs`. Usa céntimos enteros. El RPC restringido al rol de servidor bloquea las filas, valida el estado y la secuencia, deduplica el ID y registra el resultado. El contador decide el orden. El timestamp es evidencia y se contrasta con la vigencia de la reserva.

- Un débito offline requiere una reserva prefinanciada para un medio y un terminal. Los fondos se apartan del saldo central antes de desconectarse. Ejemplo, de S/ 20.00 se reservan S/ 5.00 para el terminal A. El saldo disponible central queda en S/ 15.00. Un débito offline de S/ 1.00 consume la reserva y deja S/ 4.00 en ella.
- En estado online, autentica el medio y consulta la versión canónica. Si falta un evento previo, sube la secuencia antes de seguir. Si la nube tiene una versión adelantada, emite el estado canónico, actualiza el medio y vuelve a cotizar antes de cobrar. La cotización y la autorización de un débito online deben estar en el backend de confianza. El endpoint público de Edge acepta exclusivamente reservas offline firmadas.
- En ausencia de red, el terminal debe consumir su reserva mediante una operación local durable, en orden y con un contador que el medio no pueda revertir. La nube reconcilia, pero no puede impedir por sí misma que dos terminales aislados acepten una copia de un saldo. Un hash o HMAC en una tarjeta clonable tampoco impide el rollback.
- La reserva se cierra con `close_offline_reserve` después de verificar que el terminal quedó inhabilitado para ese tramo y que el último nonce ya se confirmó. Si se pierde el dispositivo, el vencimiento de la reserva por sí solo no libera fondos.
- `public.users.balance` pertenece al nuevo libro mayor. Antes de usarlo con dinero real, planifica y verifica una migración única desde SQLite o `public.wallets`, con saldo de apertura conciliado. Las aplicaciones actuales aún leen sus almacenes existentes.

## 2. NFC, cola y avisos

- `src/payment-sync.ts` contiene el gestor IndexedDB de eventos ya firmados. Reintenta al iniciar, al volver la red y periódicamente con la página viva. Solo cambia el estado de un evento después de recibir su ID y un resultado válido. Los estados pendientes conservan el evento original.
- `src/UpdateCard.tsx` y `../sire-mobile/src/services/signed-card-update.ts` implementan la vista y la validación de actualizaciones firmadas. Inyecta un adaptador nativo que autentique el chip, verifique su identidad, compare el contador y confirme la escritura. El emisor conserva la clave privada; la app recibe la clave pública y una concesión acotada. El RC522/MIFARE Classic 1K actual y Web NFC NDEF no tienen ese adaptador seguro. No habilites esa vista para escribir saldo de producción hasta completarlo.
- El APK y el servidor LAN conservan el recibo firmado por NFC. El móvil puede mostrar el saldo del cobro NFC mientras está desconectado, si recibió el recibo por radio. La autoridad local sigue siendo SQLite en la PC. El puente entre SQLite y el nuevo RPC requiere provisionar IDs y claves y conectar el adaptador de entrega.
- El POS muestra el aviso flotante, anima el check y usa su sonido existente cuando confirma un cobro. Android muestra la notificación del sistema de tarjeta física al detectar el movimiento, con permiso de notificaciones. Para avisos remotos con la app cerrada hace falta registrar tokens FCM y despachar desde un servicio con Internet. Una notificación del sistema generada a partir del historial requiere que SiRE Móvil llegue a consultar el movimiento.

## 3. Preparar Supabase

1. Crea un proyecto de pruebas desde el panel y copia su identificador. Instala la CLI, ejecuta `supabase login` y, desde la raíz del repositorio, ejecuta `supabase init` si todavía falta `supabase/config.toml`.
2. Ejecuta `supabase link --project-ref TU_PROJECT_REF`, revisa `supabase db push --dry-run --remote` y aplica con `supabase db push --remote` usando CLI v3. Usa una sola vía para aplicar las migraciones. Si ya aplicaste SQL manualmente, revisa el historial antes de ejecutar el push.
3. En el proyecto, usa Auth para crear las cuentas de prueba. Da de alta el saldo inicial, un medio y el terminal desde administración confiable. La columna `payment_terminals.public_key` espera el SPKI P-256 en base64. Provisiona una clave privada distinta por terminal fuera de la web pública.
4. Configura los secretos y despliega la función. El dominio debe coincidir con el usado al firmar eventos. La función autentica cada evento por su firma de terminal.

   ```powershell
   supabase secrets set SIRE_PAYMENT_DOMAIN=TU_PROJECT_REF SIRE_SYNC_WEB_ORIGIN=https://TU-PORTAL.vercel.app
   supabase functions deploy sync-payment --no-verify-jwt
   ```

5. Usa `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` solamente en servicios de confianza. La función alojada recibe estas variables de Supabase. El cliente usa `SUPABASE_ANON_KEY` o la clave pública equivalente. Nunca coloques la clave privada bajo `VITE_*`.
6. Verifica con usuarios distintos que cada uno solo lee sus tarjetas y transacciones. Repite un ID, envía un contador adelantado, prueba saldo insuficiente y una firma inválida. Para el panel ATU actual, revisa por separado las tablas y políticas del archivo `supabase/schema.sql` y habilita Realtime solo para las tablas que usa ese panel.

## 4. Desplegar en Vercel y verificar

1. Importa el repositorio desde **Add New → Project**. Elige **Vite**, raíz `sire-portal`, build `npm run build` y salida `dist`. Para comprobarlo aquí, ejecuta `npm ci --prefix sire-portal` y `npm run build --prefix sire-portal`.
2. Publica los tres binarios versionados en un host de artefactos con HTTPS, por ejemplo, un bucket de descargas o GitHub Releases. Los instaladores EXE superan 100 MB. Configura `VITE_ANDROID_APK_URL`, `VITE_WINDOWS_EXE_URL` y `VITE_LAN_SERVER_EXE_URL` en Vercel. Agrega las dos variables públicas de Supabase si usas el panel ATU.
3. Vercel da HTTPS al dominio de proyecto. Abre el portal desde Android, comprueba los enlaces y deja que se instale el service worker. Recarga sin red para verificar la portada en caché. Las descargas, las consultas a Supabase y el panel en vivo requieren conexión. El cobro offline lo ejecuta el POS instalado con el servidor SQLite local.
4. En cada PC de cobro instala el **Servidor local** y el **POS**. Arranca el servidor local y abre el POS. Una instalación nueva del POS usa `http://127.0.0.1:3001`; una instalación existente conserva su dirección guardada. Desde Android, usa la IP LAN de esa PC para la primera configuración.
5. En pruebas, elige un monto, confirma el mensaje y el sonido del POS, prueba una tarjeta vinculada y comprueba la notificación del teléfono. Repite apagando el Wi‑Fi y los datos del teléfono con el NFC activo. Después, apaga la red de la PC manteniendo POS y servidor local en funcionamiento. Usa una cuenta de prueba hasta verificar ambos casos con el lector real.

Referencias: [Supabase CLI y migraciones](https://supabase.com/docs/guides/deployment), [variables Vercel](https://vercel.com/docs/environment-variables), [límites de Vercel](https://vercel.com/docs/limits), [alcance de Web NFC](https://developer.chrome.com/docs/capabilities/nfc).

### Automatizar desde GitHub

En Vercel importa `Saulo-pj/SIRE` y elige `sire-portal` como raíz, Vite como framework y `main` como rama de producción. Configura los enlaces de GitHub Releases y las variables públicas antes de volver a desplegar. Los commits a `main` publicarán el portal.

En GitHub abre **Settings → Environments → New environment** y crea `supabase`. Agrega `SUPABASE_DB_URL` como secreto del entorno. Usa una cadena nueva de conexión directa o del pooler en modo sesión, con SSL requerido y caracteres especiales de la contraseña codificados en la URL. El workflow aplica migraciones al cambiar `supabase/migrations` en `main`; también puede iniciarse desde **Actions → Migraciones de Supabase → Run workflow**. Configura el secreto primero para un proyecto de pruebas y conserva las credenciales privadas fuera de Vercel.
