# SIRE NFC — Fase 1

Laboratorio universitario sobre Uno + RC522 y LED D6/D7. No escribe tarjetas ni opera con dinero real. El pago NFC de saldo local está desactivado por defecto y requiere validar primero la lectura RF y habilitarlo explícitamente en el servidor. La detección y el ATS `05 78 80 41 00` fueron validados físicamente por el usuario.

## Contrato

AID privado de laboratorio `F0534952454C414201` (no registrado; no se garantiza exclusividad global). SELECT:

```text
00 A4 04 00 09 F0 53 49 52 45 4C 41 42 01 00
```

Respuesta ASCII `SIRE|AND-` + 16 caracteres hexadecimales + `90 00` (27 bytes). Credencial aleatoria persistente en almacenamiento privado Android, cambia al borrar datos/reinstalar. No es identidad autenticada ni cuenta de pasajero. No usar el UID Android como identificador. Errores: `6700` longitud, `6A82` AID, `6A86` parámetros, `6D00` instrucción, `6E00` clase, `6C00` Le. Un AID desconocido normalmente será rechazado por el enrutador Android antes de llegar al servicio.

## Compilar e instalar Android

Requisitos: JDK 17, Android SDK Platform 35, conexión para Gradle 8.9/AGP 8.7.3/Kotlin 2.0.21. Se incluye wrapper. Android Studio: abrir `nfc-lab/android`, sincronizar e instalar SDK solicitado; Build > Build APK(s). O desde la raíz en PowerShell:

```powershell
# ANDROID_HOME debe apuntar a tu SDK y JAVA_HOME al JDK 17.
.\nfc-lab\android\gradlew.bat -p nfc-lab/android testDebugUnitTest assembleDebug --no-daemon --max-workers=2
```

APK: `android/app/build/outputs/apk/debug/app-debug.apk`. Instalar sin cable: copiar APK por Drive/Wi-Fi y abrirlo en Android, autorizando instalación desde esa fuente. Alternativa Android 11+: Opciones de desarrollador > Depuración inalámbrica > Vincular dispositivo con código; PC y teléfono en misma red:

```powershell
adb pair IP_TELEFONO:PUERTO_VINCULACION
adb connect IP_TELEFONO:PUERTO_DEPURACION
adb install -r nfc-lab/android/app/build/outputs/apk/debug/app-debug.apk
adb logcat -s SireHCE
```

Los dos puertos aparecen en el teléfono y pueden ser distintos. Habilitar NFC, desbloquear pantalla, abrir SIRE NFC Laboratorio y mantenerla en primer plano. No se requiere cambiar la billetera de pago predeterminada; se usa categoría `other`. El servicio exige dispositivo desbloqueado.

## Firmware

Arduino IDE > Gestor de bibliotecas > **MFRC522**, Miguel Balboa/GithubCommunity, versión 1.4.12. Abrir `arduino/SireAuthenticated/SireAuthenticated.ino`, seleccionar Arduino Uno y el puerto real, cargar. Cerrar cualquier POS/servicio que posea ese puerto. Monitor serie a **115200**, cualquier terminación de línea. No iniciar simultáneamente otro propietario serial.

Cableado: SS D10, RST D9, SCK D13, MOSI D11, MISO D12, VCC 3.3V, GND común. Adaptar las salidas de 5V del Uno a 3.3V. LEDs con 220Ω en D6 (verde) y D7 (rojo). Al iniciar se enciende brevemente cada LED para comprobar el cableado. Una lectura RF correcta no enciende verde: el Arduino espera la decisión del servidor. Verde indica cobro aprobado y rojo cobro rechazado por saldo insuficiente; ambos se apagan automáticamente.

## Pago HCE de laboratorio

Solo después de que la prueba RF y la firma del Android hayan sido verificadas físicamente:

1. Instala el APK de laboratorio, configura `http://IP_DE_LA_LAPTOP:3001`, inicia sesión y vincula la credencial HCE a la cuenta del pasajero.
2. Carga `SireAuthenticated.ino` y confirma que el puerto serie esté libre.
3. Inicia el servidor autenticado con `SIRE_SERIAL_PORT=COM3`, `SIRE_HCE_RF_VALIDATED=true` y `SIRE_ENABLE_HCE_PAYMENTS=true`.

El servidor rechaza la activación si falta COMx o si está habilitado el acceso sin autenticación. Con una tarifa seleccionada, el toque firmado procesa una sola tarifa local; si el saldo alcanza, descuenta saldo y ordena LED verde. Saldo insuficiente deja el saldo intacto y ordena LED rojo. Los datos son solo de laboratorio; no son dinero real ni cobros bancarios.

## Vincular y pagar con tarjeta física

1. En POS, selecciona una tarifa y pulsa **Preparar lectura**. Acerca la tarjeta física al RC522.
2. El firmware compatible emite `CARD_UID|XXXXXXXX` para tarjetas con UID de cuatro bytes. En POS, pulsa **Crear código para vincular tarjeta**.
3. En la app móvil SIRE, abre **Tarjeta**, ingresa el código de 12 caracteres mostrado en POS y confirma. El código vence en dos minutos y solo puede reclamarse una vez.
4. Para pagar, vuelve a seleccionar la tarifa si hace falta, rearma el lector y acerca la tarjeta vinculada. El servidor aplica la tarifa y el beneficio; el LED verde indica aprobación y el rojo saldo insuficiente.
5. Si la app está abierta, mostrará un aviso con el importe y saldo en la siguiente actualización (aprox. 1.5 s). Este demo no envía notificaciones push cuando la app está cerrada.

El UID compatible en esta versión es de cuatro bytes. Las tarjetas con UID de siete o diez bytes no están soportadas por este sketch.

## Limitaciones de seguridad

Esto es una prueba de concepto para una demostración universitaria, no un sistema de transporte ni de pagos listo para producción. La vinculación por código y el UID de la tarjeta se usan para hacer el flujo rápido: el UID puede copiarse o emularse y no demuestra que la tarjeta sea genuina. No se implementa autenticación criptográfica de la tarjeta, y el código de vinculación no sustituye un proceso de verificación de identidad. El saldo es local de laboratorio; no uses dinero real ni datos sensibles. Las notificaciones son solo dentro de la app mientras está abierta, no push en segundo plano.

Con Arduino CLI previamente instalado:

```powershell
arduino-cli core install arduino:avr
arduino-cli lib install "MFRC522@1.4.12"
arduino-cli compile --fqbn arduino:avr:uno nfc-lab/arduino/SireAuthenticated
# Sustituir COMx por el puerto elegido, con el monitor cerrado:
arduino-cli upload -p COMx --fqbn arduino:avr:uno nfc-lab/arduino/SireAuthenticated
```

## Prueba física y aceptación

1. Abrir app desbloqueada y monitor; acercar antena NFC del teléfono a RC522.
2. Una sola tentativa por armado; el lector selecciona, activa ISO-DEP y envía SELECT. RATS sigue siendo necesario para cada sesión nueva; no constituye una repetición aislada de la prueba anterior.
3. Guardar TX/RX FRAME (incluyen CRC), ATS y respuesta APDU. Esperado, **no resultado medido**:

```text
Android/ISO14443-4 detectado (identidad aun desconocida)
ISO-DEP activado
SELECT AID APDU: 00 A4 04 00 09 F0 53 49 52 45 4C 41 42 01 00
Respuesta APDU: ... 90 00
Respuesta APDU recibida
HCE_CREDENTIAL|AND-XXXXXXXXXXXXXXXX
Credencial SIRE identificada (laboratorio, no autenticada)
```

Android debe mostrar solicitud y SELECT procesado, RX/TX. El retorno del servicio prueba que Android generó la respuesta; **solo RX de Arduino confirma recepción por RF**.

4. Retirar teléfono, enviar `r`, volver a acercar. La credencial debe mantenerse. Reiniciar app y repetir. No hay cobros.
5. Repetir con tarjeta física: debe indicar tarjeta detectada sin escribirla y dar un pulso verde breve.
6. No avanzar a Fase 2 hasta guardar logs coincidentes de ambos extremos y confirmar recepción APDU. Vincular la credencial con cuenta requiere protocolo autenticado posterior.

## Diagnóstico y límites experimentales

- No detección: alimentación, niveles, SPI, antena, NFC/pantalla, selección de puerto; versión 0x82 no bloquea pruebas ni garantiza hardware sano.
- ATS pero timeout SELECT: comprobar instalación, AID, app visible, desbloqueo y log Android; probar posición estable. Conservar trama completa; no inferir éxito APDU del ATS.
- CRC/error de registro: revisar cableado/alimentación/distancia. No aceptar datos dañados.
- En error RATS, guardar `RX length`, `validBits`, IRQ, ERROR, FIFO, CONTROL, TXMODE y RXMODE. Los sketches presentes registran TXMODE/RXMODE tras `PCD_Init()` y antes de RATS; ambos conservan las escrituras actuales a cero para no alterar la prueba. El checkout no incluye el sketch anterior que recibió ATS, así que esta lectura no sustituye una comparación con ese firmware.
- `6A82`: revisar coincidencia AID; `6700`: longitud; `9000` sin prefijo/longitud esperada: no aceptar credencial.
- Límite de 64 bytes RF anunciado con RATS; respuesta reensamblada hasta 48 bytes, 16 intercambios, WTX 1–59, espera individual hasta 5 s y sesión acotada (hasta ~20 s incluyendo última espera). FWT/SFGT derivados de ATS. WTX válido se devuelve al teléfono; no se inventan respuestas.
- Soporta I-block y encadenamiento de respuesta, valida secuencia; no soporta CID/NAD ni recuperación R-NAK/retransmisiones. Los rechaza y exige retirar/rearmar. SELECT cabe incluso en FSC=24. No pretende ser una pila ISO-DEP completa.
- Las tramas se guardan en un buffer de 512 bytes y se imprimen al terminar la sesión para evitar que UART retrase las respuestas WTX/encadenadas. Si se llena, aparece TRACE TRUNCATED; la captura queda incompleta.
- Se revisó MFRC522Extended, pero se usa selección base más intercambio por registros: evita RATS/PPS automáticos y el timeout fijo del método base. CRC_A explícito, sin doble CRC automático. Buffers fijos, sin String dinámica en Uno. Compilar para conocer consumo real de flash/RAM.

Fuentes primarias consultadas: [Android HCE](https://developer.android.com/develop/connectivity/nfc/hce), [MFRC522Extended](https://github.com/miguelbalboa/rfid/blob/master/src/MFRC522Extended.h), [implementación MFRC522](https://github.com/miguelbalboa/rfid/blob/master/src/MFRC522.cpp).

## Verificación local del 6 de noviembre de 2026

Firmware compilado con Arduino CLI para `arduino:avr:uno`, core AVR 1.8.6: 7898 bytes de flash y 897 bytes de RAM global. El entorno tiene dos copias previas de MFRC522: la instalación automática avisó del duplicado y la compilación pudo usar la biblioteca existente. No se eliminaron bibliotecas ni se abrió el puerto. El tamaño no incluye el máximo de pila durante ejecución. La compilación no sustituye una prueba RF.

Android: `testDebugUnitTest assembleDebug` terminó **BUILD SUCCESSFUL** con Gradle 8.9, JDK local 20 y SDK 35. La prueba JUnit valida SELECT con/sin Le y seis respuestas de error. APK debug generado: `android/app/build/outputs/apk/debug/app-debug.apk` (824613 bytes). Los primeros intentos agotaron memoria/paginación de Windows; el perfil final usa SerialGC, heap Gradle de 384 MB y heap de pruebas de 64 MB. JDK 17 sigue siendo la opción recomendada para reproducir. No se instaló en teléfono ni se ejecutó prueba RF; APDU físico, vínculo de cuenta y pago siguen pendientes.


## Diagnóstico físico: firmware 1.2
El usuario confirmó ATS correcto con 1.1 y timeout tras transmitir SELECT, sin respuesta RF. La versión 1.2 conserva RATS por biblioteca y mantiene temporizador automático durante APDU; registra IRQ/ERROR/FIFO al expirar. Usa tolerancia diagnóstica mínima de 25 ms, que no cambia el FWT negociado. Compilada para Uno: 8496 bytes flash, 897 bytes RAM global. Pendiente de prueba física; no demuestra todavía recepción por HostApduService. Se requiere comprobar también la pantalla RX/TX de la app Android.

## Comparación mínima RATS + SELECT
Tras cuatro intentos sin ATS en 1.3, usar arduino/SireSelectMinimal/SireSelectMinimal.ino, derivado del diagnóstico RATS que sí funcionó. Encabezado SIRE SELECT MINIMO 1; monitor 115200, app abierta y teléfono desbloqueado. No abre puertos automáticamente. Esta prueba solo acepta el ATS observado 05 78 80 41 00, respuesta I-block no encadenada y WTX acotado que quepa en el temporizador estándar de 25 ms. Otros WTX se registran para ampliar después. No hay cobros. El resultado físico sigue pendiente.
