# Autenticación HCE: implementación y prueba física

La lectura SELECT ya está comprobada hasta el POS. Esta etapa añade autenticación de la credencial; no autoriza ni ejecuta cobros.

## Diseño implementado

Android genera una clave ECDSA P-256 en Android Keystore. La clave privada permanece en ese almacén; se registra únicamente la clave pública SPKI en una sesión de pasajero autenticada. La credencial debe pertenecer a ese pasajero. Una clave existente no se reemplaza silenciosamente.

Referencia de implementación: [Android Keystore](https://developer.android.com/privacy-and-security/keystore). No se afirma protección por hardware o StrongBox sin verificar el equipo real. Tampoco se incluye atestación del dispositivo.

El conductor selecciona una tarifa y solicita un reto aleatorio de 16 bytes, con vencimiento de 15 segundos. El servidor lo vincula al conductor, la credencial y la selección exacta. Se firma SHA-256 sobre los bytes ASCII `SIRE-HCE-V1|<credencial>|` seguidos del nonce binario. La firma de 64 bytes se transmite como IEEE P1363 (r y s de 32 bytes).

Después del SELECT habitual:

- `80 20 00 00 10 <nonce de 16 bytes> 00`: firma el reto; devuelve los primeros 32 bytes y 9000.
- `80 21 00 00 00`: devuelve los otros 32 bytes y 9000. Una continuación sin reto se rechaza con 6985.

Esto mantiene cada respuesta dentro del FIFO del RC522. La firma se ejecuta fuera del hilo principal de Android. La sesión se invalida al desactivar NFC; se descartan respuestas de una sesión anterior.

El firmware separado `arduino/SireAuthenticated/` conserva SPI 100 kHz, RxNoErr y ganancia 18 dB, atiende WTX y mantiene los números de bloque ISO-DEP entre APDUs. Arduino transporta la firma; el servidor la verifica. Verde sigue siendo diagnóstico, sin descuento.

## Prueba en el montaje

1. Instalar APK versión 0.5 sobre la app existente, sin desinstalar.
2. Configurar en Perfil la URL LAN de la PC, puerto 3033. Iniciar sesión como pasajero y vincular la credencial del Android desde Tarjeta. Esto registra su clave pública.
3. En el POS, recargar y desbloquear la sesión de conductor tras reiniciar el servidor.
4. Pulsar Preparar lectura y acercar el teléfono para obtener la credencial.
5. Retirar el teléfono. Seleccionar una tarifa. Pulsar Autenticar y volver a acercarlo enseguida: el reto vence a los 15 segundos.
6. Comprobar el mensaje «Firma del Android verificada por el servidor. Sin descuento de saldo.» y el saldo intacto.

Si se vence el reto o falla el intercambio, retirar el teléfono y empezar por Preparar lectura. No insistir sobre la misma autorización ni interpretar el verde como cobro.

Pruebas automatizadas ejecutadas: firma ECDSA real, conversión DER a P1363, continuación única, formato de APDU, propiedad de la clave, roles HTTP, actor correcto, tarifa cambiada, reto vencido, firma incorrecta, bloqueo tras tres firmas fallidas, credencial bloqueada, correspondencia entre nonce y salida serie, saldo intacto. La confirmación física de esta nueva firma todavía está pendiente.

## Límites

El pago virtual continúa bloqueado en modo normal. Todavía faltan consumir atómicamente una prueba autenticada junto con la autorización de débito y confirmar el resultado al Arduino mediante un protocolo de comandos. La autenticación no constituye consentimiento del pasajero al importe, autenticación mutua del lector, protección contra relés ni un sistema de producción. La conexión HTTP LAN actual necesita HTTPS y recuperación de claves para un despliegue real.

La versión SELECT validada se conserva en `verified/apdu-0x82/`; no fue sobrescrita por estos cambios.
