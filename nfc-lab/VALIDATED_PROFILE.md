# Perfil de radio confirmado en el montaje

Prueba física capturada con el usuario y su Arduino Uno + RC522 identificado como `0x82`, en COM6. La identificación `0x82` no es un bloqueo ni autentica el modelo del chip.

- Biblioteca seleccionada explícitamente: `C:/Users/ComsLab/Documents/Arduino/libraries/rfid-master` (1.4.12).
- Sus archivos MFRC522.cpp/.h coinciden con los de la otra carpeta MFRC522 instalada (etiquetada 1.4.11).
- SPI: 100000 Hz, aplicado como propiedad de compilación a la biblioteca completa.
- RxModeReg: `0x08` (RxNoErr), CRC_A de las respuestas que lo incluyen comprobado por software.
- Ganancia: RxGain_min, 18 dB.
- Sin dependencia de que el chip indique 0x90/0x91/0x92 ni de un autotest aprobado.
- LEDs D6/D7: indicadores de diagnóstico, no confirmaciones de pago.

Con ese perfil se capturó:

```text
ATQA status=Success. len=2
04 00
ANTICOLLISION status=Success. len=5
7D 36 42 06 0F
SELECT SAK status=Success. len=3
08 B6 DD
UID RF SELECCIONADO - SIN COBROS
```

El usuario confirmó LED verde. Registro de tarjeta física: `logs/capture-1794021905020.log`. Binario de esa prueba: `build/SireRfProbe-continuous`.

## Intercambio HCE confirmado posteriormente

Con el mismo perfil se recibió una respuesta Android completa con CRC_A válido:

```text
ISO TX: E0 50 BC A5
ISO RX: 05 78 80 41 00 CD CA
ISO TX: 02 00 A4 04 00 09 F0 53 49 52 45 4C 41 42 01 00 13 BC
ISO RX: F2 08 50 DD
ISO TX: F2 08 50 DD
ISO RX: F2 08 50 DD
ISO TX: F2 08 50 DD
ISO RX: 02 53 49 52 45 7C 41 4E 44 2D 35 42 43 35 39 39 32 39 39 31 46 45 31 38 38 35 90 00 EA D7
HCE_CREDENTIAL|AND-5BC5992991FE1885
```

El usuario confirmó el LED verde para el teléfono. Se comprobaron activación, SELECT, dos WTX con multiplicador 8, recepción de respuesta, CRC_A, estado 9000 y estructura de credencial. No es una autorización de cobro ni autentica criptográficamente al pasajero.

Fuente, binarios, registro y sumas SHA-256 se preservaron en `verified/apdu-0x82/`. No sustituir esa copia con versiones experimentales. La repetibilidad prolongada y la autenticación de pagos son pruebas adicionales.

Para reproducir el perfil compilado:

```powershell
.\nfc-lab\tools\arduino-cli.exe compile --fqbn arduino:avr:uno --library 'C:\Users\ComsLab\Documents\Arduino\libraries\rfid-master' --build-property 'compiler.cpp.extra_flags=-DMFRC522_SPICLOCK=100000u' nfc-lab/arduino/SireRfProbe
```

No basta con definir MFRC522_SPICLOCK solo en el sketch: el código .cpp de la biblioteca también debe compilarse con esa definición.

SireRfProbe incluye el intercambio ISO-DEP verificado en IsoDepLab.h. Los originales SireSelectMinimal y SireBaseline se conservan para comparación.

Fuente del bit RxNoErr y de la señal RxIRq: [NXP MFRC522, tablas 30 y 60](https://www.nxp.com/docs/en/data-sheet/MFRC522.pdf). El resultado favorable con esta combinación no permite atribuir el fallo anterior a un único parámetro sin más comparaciones.
