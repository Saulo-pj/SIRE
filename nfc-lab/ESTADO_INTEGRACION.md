# Estado comprobado y siguiente prueba

## Radio física confirmada

Arduino Uno y RC522 identificado como 0x82: tarjeta MIFARE seleccionada y dos lecturas Android con respuesta SELECT SIRE completa. Ambas lecturas devolvieron la misma credencial de aplicación y diferentes UID RF temporales. Se atendieron solicitudes WTX del teléfono.

La primera prueba y sus binarios están preservados en `verified/apdu-0x82/`; la segunda captura está en `repeat-2.log`. El perfil exacto y la biblioteca están en `VALIDATED_PROFILE.md`. No hace falta cargar otro firmware para probar el POS.

Verde significa lectura de diagnóstico válida. No significa pago, autenticación del pasajero ni descuento de saldo.

## POS con puerto serie

Desde la raíz, con el Monitor Serie y el capturador cerrados:

```powershell
$env:SIRE_SERIAL_PORT='COM6'
npm.cmd run nfc:pos
```

Abrir http://localhost:3033/pos/. Cuenta de conductor de laboratorio: `chofer@sire.pe`, contraseña inicial `SireDemo2026!`. Configurar un PIN personal de seis dígitos. El inicio de sesión requiere el rol conductor; un pasajero no puede operar ni consultar el lector.

Pulsar **Preparar lectura**, retirar y volver a acercar el teléfono desbloqueado con SIRE NFC abierto. El panel debe mostrar la credencial AND y la hora de recepción. Después de 15 segundos se indica que la lectura venció. El puerto tiene un solo propietario: este backend. Cerrar el proceso con Ctrl+C antes de abrir Arduino IDE o el monitor independiente.

La pasarela interpreta la salida del firmware verificado; acepta la credencial solo después del marcador de APDU 9000 en la misma sesión. No es todavía un protocolo de pago ni una prueba criptográfica. Ante desconexión limpia la lectura vigente. No reintenta abrir automáticamente el puerto: corregir la conexión y reiniciar el backend.

Se puede cambiar el puerto HTTP con `$env:PORT='3034'`. Los datos de esta instancia están aislados en `nfc-lab/data/pos/`; no se modifica la instancia previa del servidor.

## Verificaciones ejecutadas

- Compilación y pruebas unitarias Android: correctas; APK en `android/app/build/outputs/apk/debug/app-debug.apk`.
- Exportación Android Expo: correcta.
- Compilación de POS: correcta.
- 14 pruebas de integración: correctas (cuentas, pagos, recargas, idempotencia, jornadas, roles y telemetría).
- Pruebas del lector: fragmentación serie, marcador previo requerido, vencimiento, rearme, desconexión y puerto ocupado.
- Confirmación física Arduino a backend/POS: el usuario confirmó en pantalla «Respuesta SIRE recibida por radio», credencial AND-5BC5992991FE1885, a las 22:47:26 (Lima). El panel mostró SELECT APDU 9000 confirmado. Esto valida la pasarela de lectura; no valida cobros.

## Trabajo aún pendiente

Actualización Android 0.6: el bloqueo de sesión se realiza al detenerse la actividad, en vez de ante cualquier pausa. Desbloquear conserva la sección solicitada, y una respuesta HTTP 401 de una sesión anterior no bloquea la nueva. Se añadió un acceso directo desde Inicio a Tarjeta, confirmación de vinculación y actualización del indicador de conexión sin reconstruir el formulario de Perfil. Compilación y pruebas unitarias correctas; la comprobación del menú y del regreso tras el PIN requiere la actualización en el teléfono.

Autenticación criptográfica de la credencial HCE y vinculación de esa prueba a una autorización de cobro; protocolo de resultados con confirmación de recepción para LEDs; comprobación física del flujo completo contra saldo y duplicados. El pago virtual sigue bloqueado en modo normal por esta razón.

También faltan completar las pantallas administrativas para todas las API nuevas, verificar visualmente las aplicaciones en los equipos y cerrar la arquitectura central/sincronización. El backend activo es Node/SQLite; no se ha completado una migración a Flask/PostgreSQL. Las recargas de laboratorio no representan una pasarela bancaria real.
