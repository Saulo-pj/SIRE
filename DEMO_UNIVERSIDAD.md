# SIRE · Entrega universitaria

**Demo iniciada para esta sesión:** POS `http://localhost:3032/pos/`, administración `http://localhost:3032/admin/`. Datos aislados en `.demo-delivery`; no se detuvo el servidor que ya ocupaba 3001. Desde Android: `http://192.168.18.46:3032/downloads/sire-demo.apk`; configurar en Perfil `http://192.168.18.46:3032`. La IP puede cambiar al cambiar de red.

## A. Cambios realizados

- `sire-pos/src/DesktopPOS.jsx` y `desktop-pos.css`: cabina responsive azul marino/turquesa, tarifas, validación explícita, comprobante, jornada, historial y conectividad.
- `sire-pos/desktop/local-server.cjs`: jornada persistida, incidencias, conteos calculados, historial por cuenta, rechazos sin duplicar y recorrido demo con cuatro posiciones.
- `sire-server/server.js`: expone las nuevas funciones en el backend compartido y permite descargar el APK por Wi-Fi.
- `sire-mobile/MobileWallet.jsx` y `App.jsx`: billetera Expo conectada a las mismas cuentas, recargas, historial, perfiles y navegación.
- `nfc-lab/android/.../WalletActivity.kt`: billetera Kotlin nativa en el mismo paquete de la app HCE. Laboratorio conservado en `DiagnosticsActivity.kt`; solicitudes NFC con contador y hora.
- `sire-admin/src/App.jsx`: retirado Abrir POS del panel administrativo; se conserva su autenticación y supervisión existentes.
- `sire-server/demo.mjs`, `start-demo.ps1`, scripts npm: arranque de presentación sin depender del simulador externo.

## B. Funciones implementadas

POS con seis tarifas base, beneficio universitario del 50% calculado en servidor, selección de pasajero de prueba y autorización explícita. Detectar NFC no ejecuta cobros. Pagos y recargas usan céntimos enteros, transacciones SQLite e identificadores idempotentes.

Jornada: abrir con conductor/placa/sentido, pausar/reanudar, registrar viaje terminado, invertir sentido, reportar incidencias y cerrar. Resumen basado en pagos registrados, no cifras estáticas. Impresión mediante navegador.

Android Kotlin y Expo: tarjeta virtual, saldo ocultable, perfiles Saulo/Ana como cuentas distintas, recargas de S/ 5/10/20 y personalizadas, filtros de historial, comprobantes, ruta y cuatro paraderos, URL LAN configurable y reintento del mismo pago pendiente.

Modo demo: secuencia de paraderos y velocidad simuladas, señalizadas como DEMO. El esquema del POS es ilustrativo; no se presenta como GPS. Saldos e historial son del POS local; no se afirma conciliación central.

## C. Experimental y pendiente

- HCE conserva AID y credencial persistente; Android procesó SELECT según evidencia del usuario. La recepción APDU completa en Arduino sigue pendiente.
- La credencial HCE y la tarjeta MIFARE todavía no están vinculadas al saldo de la billetera. No se abre COM3 ni se carga firmware automáticamente.
- Login/PIN del pasajero y del conductor no están integrados en esta demo LAN: se indica explícitamente. El administrador conserva su login/PIN por roles.
- Registro de pasajeros completo, validación de beneficios, transbordos, CONADIS, monedero distribuido y conciliación: pendientes. Beneficio de laboratorio implementado: regular/universitario.
- Se reutilizó Node/SQLite existente. No se migró el backend de demostración a Flask/PostgreSQL.
- El contrato actual del adaptador de El Tigrillo usa `/api/v1/buses/...` y `/api/v1/route/stops`. El contrato alternativo `/pos/bus/{plate}` requiere comprobarse en el servidor real.

## D. Ejecución

En PowerShell, desde la raíz del proyecto:

```powershell
npm.cmd --prefix sire-pos run build
npm.cmd --prefix sire-admin run build
npm.cmd run demo
```

Para reproducir la instancia aislada cuando 3001 esté ocupado:

```powershell
$env:PORT='3032'
$env:SIRE_DEMO_DATA_DIR='.demo-delivery'
npm.cmd run demo
```

No iniciar otra instancia si esa dirección ya responde. Para actualizar código en un servidor que ya estaba abierto, detenerlo desde su propia terminal y volver a iniciarlo.

POS: `http://localhost:3001/pos/`. Administración: `http://localhost:3001/admin/`.

Admin ATU: `atu@sire.pe`, empresa: `empresa@sire.pe`, inspector: `inspector@sire.pe`. Clave inicial demo: `SireDemo2026!`; en primer acceso se configura PIN personal. No se reinician credenciales existentes.

Android nativo: PC y teléfono en la misma Wi-Fi. Abrir `http://IP_DE_TU_PC:3001/downloads/sire-demo.apk`, instalar como actualización de la app NFC y entrar a **Perfil → Conexión POS**. Guardar `http://IP_DE_TU_PC:3001`. La credencial HCE se conserva si se actualiza con la misma firma; no desinstalar ni borrar datos. Si Android informa firma incompatible, no desinstalar sin guardar la credencial de laboratorio.

Expo alternativo:

```powershell
cd sire-mobile
npx.cmd expo start --offline --lan
```

Usar un cliente compatible con la versión Expo del proyecto. El APK Kotlin compilado es la opción autónoma, sin Metro.

Para El Tigrillo real: iniciar el simulador existente por su procedimiento; en Ajustes del POS guardar URL/bus y elegir **Usar API El Tigrillo**. No se incluye un servidor externo inventado. El recorrido demo funciona sin él.

Serial: no iniciar ningún servicio durante la presentación HTTP. El laboratorio se abre desde **Tarjeta → Diagnóstico NFC**, con el firmware previamente probado y monitor a 115200. No hay todavía puente serial conectado a la billetera.

## E. Secuencia para presentar

1. Abrir POS → Mi jornada → confirmar conductor/placa → Iniciar jornada.
2. Volver a cabina: mostrar cuatro paraderos, modo DEMO e indicadores honestos del hardware.
3. Seleccionar S/ 2.00. En Android elegir Saulo y autorizar: servidor cobra S/ 1.00 por perfil universitario. También se puede autorizar desde el POS.
4. Comprobar saldo e historial en ambos dispositivos y en el panel administrativo.
5. Cambiar a Ana, seleccionar otra tarifa y demostrar tarifa regular.
6. Registrar recarga simulada; abrir su comprobante e historial.
7. Pausar/reanudar jornada, cambiar sentido, reportar incidencia, registrar viaje terminado y cerrar. Imprimir resumen calculado.
8. Mostrar diagnóstico HCE como experimento separado, sin presentarlo como pago completado.

## F. Verificaciones y límites

Se ejecutan `npm.cmd run test:demo`, compilaciones Vite y exportación Android de Expo. El proyecto Kotlin usa AGP 8.7.3/Kotlin 2.0.21 y se verificó con Gradle 8.9 y JDK local 20 (JDK 17 recomendado). Si Android Studio actualizó el wrapper a Gradle 9.x, usar Gradle 8.9 para reproducir; no migrar AGP el día de presentación.

Resultado final: **6 pruebas LAN aprobadas**, builds POS/admin aprobados, exportación Android Expo aprobada y **APK Kotlin 0.3-demo + prueba JUnit APDU aprobados**. APK final: `nfc-lab/android/app/build/outputs/apk/debug/app-debug.apk`, 847742 bytes. Se comprobaron HTTP 200 en POS, admin, estado, historial y descarga APK en la instancia 3032; estado con cuatro posiciones, fuente `demo` y Arduino desconectado.

No se validó la nueva billetera en un teléfono físico. El navegador automatizado del entorno no estuvo disponible: la revisión visual automatizada quedó bloqueada. Compilar y pasar pruebas no reemplaza esas revisiones.

Datos persistentes del backend unificado: `sire-server/data/lan`. No borrar esa carpeta para conservar cuentas, pagos y jornadas. El acceso LAN sin autenticación de pasajeros es exclusivo del simulador.

## G. Después de la entrega

Completar respuesta ISO-DEP/WTX; autenticar y vincular credenciales; conectar un único propietario serial; autorización por conductor; migración transaccional central; conciliación explícita; mapa geográfico real con `current_location`; ampliar tarifas e inspección.
