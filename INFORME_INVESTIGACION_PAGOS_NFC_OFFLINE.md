# Informe de continuidad: pagos NFC sin Internet

## 1. Comprensión del problema

El objetivo es que un POS pueda leer una tarjeta NFC y completar un cobro aun cuando no tenga Internet ni conexión con el teléfono del pasajero. El POS guardaría localmente cada operación —incluidos el resultado y el saldo actualizado— y, al recuperar Internet, sincronizaría los movimientos con el servidor para que aparezcan en la app móvil.

La pregunta central es dónde reside y quién controla el saldo cuando no hay conexión:

- **Saldo central con caché en el POS:** el saldo se consulta/descarga antes de quedar offline. El POS puede cobrar con ese dato, pero podría estar desactualizado si otro POS también cobra la misma tarjeta.
- **Monedero almacenado en tarjeta segura:** una tarjeta con chip apropiado mantiene valor/contadores y puede aplicar un débito localmente. No es lo mismo que leer un UID o una credencial NFC.
- **Saldo en el teléfono:** solo puede actualizarse durante el pago si existe un canal local real entre el POS y el teléfono, y ambos dispositivos implementan ese protocolo. Sin Internet ni ese canal, la app no puede conocer el cobro recién realizado.

Por tanto, el sistema puede seguir cobrando offline con límites y reconciliación, pero no puede garantizar a la vez un saldo global actualizado en todos los dispositivos desconectados. Esa es una decisión de arquitectura y de riesgo que debe definirse antes de implementar.

## 2. Estado conocido del proyecto (según documentación revisada)

- El lector RC522/Arduino y Android HCE han intercambiado una credencial de aplicación; la lectura comprobada no equivale a autenticar un pago.
- Se documenta una autenticación HCE con reto y firma verificada por servidor, pero el propio informe dice que todavía no autoriza ni descuenta saldo. Ese flujo requiere que el POS llegue al servidor.
- El informe principal describe que cobros y saldos de la demo son mayormente estado de servidor y que los pagos dependen de la API configurada; no describe un monedero autónomo en la tarjeta.
- Existe `sire-pos/payment-queue.cjs`, que persiste registros en `payments.sqlite` y reintenta su envío con identificador/idempotencia y ACK. La cola, por sí sola, no demuestra que el POS pueda validar saldo y autorizar un débito seguro offline, ni resuelve conflictos entre POS.
- La documentación de integración NFC identifica como pendientes el cobro completo, su protección contra duplicados y la arquitectura central/sincronización.

Referencias internas revisadas: `README.md`, `nfc-lab/ESTADO_INTEGRACION.md`, `nfc-lab/VALIDATED_PROFILE.md`, `nfc-lab/HCE_AUTHENTICATION.md` y `sire-pos/payment-queue.cjs`.

## 3. Ruta de investigación paso a paso

Investigar en este orden. En cada paso anotar: hallazgos, fuente/fecha, decisión que habilita y pregunta que sigue abierta.

### Paso 1 — Definir qué significa “offline”

Buscar:

- `offline-first architecture POS intermittent connectivity`
- `edge POS local-first payment architecture`
- `offline payment availability consistency trade-off`

Resolver:

1. ¿Se acepta operar sin Internet durante minutos, horas o días?
2. ¿Puede el POS consultar otro servicio local de la empresa, o queda totalmente aislado?
3. ¿La app del pasajero debe mostrar el cobro en el instante, o basta con mostrarlo al reconectar/volver a acercar la tarjeta?
4. ¿Qué pasa si el pasajero utiliza otra tarjeta o varios POS mientras el primero sigue desconectado?

**Entregable:** escenarios de conectividad y requisito de visibilidad móvil, sin ambigüedades.

### Paso 2 — Entender las tecnologías de tarjeta

Buscar:

- `NFC UID is not authentication payment card`
- `MIFARE DESFire EV3 offline transaction secure messaging transaction MAC`
- `NXP MIFARE DESFire EV3 application note offline transaction`
- `Android Host Card Emulation HCE limitations secure element`
- `Android NFC reader mode read smart card application`

Comparar:

1. UID/identificador de tarjeta (identifica, no prueba por sí mismo que la tarjeta sea genuina).
2. HCE, donde el teléfono emula una tarjeta y ejecuta una app.
3. Tarjetas con elemento seguro y aplicaciones/llaves criptográficas.
4. Una tarjeta de monedero con saldo o contador de transacciones protegido.

Investigar qué puede leer/escribir realmente el lector RC522 actual y qué hardware/protocolo sería necesario para tarjetas seguras. No diseñar el sistema sobre el UID solo.

**Entregable:** matriz de tecnología, capacidades, costos y compatibilidad con el hardware actual.

### Paso 3 — Comparar modelos de cobro offline usados en el sector

Buscar:

- `closed loop transit offline fare collection stored value card`
- `transit offline fare payment risk management hotlist`
- `EMV offline payments transit risk management floor limit`
- `offline stored value smart card purse terminal SAM`
- `offline payment smart card transaction counter value purse`

Investigar, sin asumir que todos aplican igual:

- Monedero de circuito cerrado (closed-loop) en tarjeta.
- POS con saldo/caché local y límites offline.
- Autorizaciones o fichas de gasto previamente emitidas y firmadas.
- Pagos EMV “offline” y cómo se diferencian de una tarjeta de transporte de saldo almacenado.
- Uso de SAM/elementos seguros para guardar y usar claves en lectores.

**Entregable:** tabla con quién autoriza, dónde está el saldo, cuánto puede perderse, cómo se evita/reduce el doble gasto y cómo se concilia.

### Paso 4 — Estudiar el riesgo de doble gasto y la consistencia

Buscar:

- `offline payment double spending multiple terminals`
- `offline wallet spending limits risk controls`
- `distributed systems stale balance offline POS reconciliation`
- `offline transit payment risk limits velocity controls`

Analizar casos: misma tarjeta presentada a dos POS aislados; saldo insuficiente por cobros concurrentes; POS perdido/dañado antes de sincronizar; tarjeta bloqueada mientras un POS está desconectado.

Revisar controles posibles: límites por importe, cantidad de operaciones y tiempo offline; saldo reservado/asignado por terminal; listas de bloqueo con antigüedad; contadores monotónicos; detección de duplicados; política de aceptar/rechazar si se excede el límite. Estos controles reducen riesgo, pero no hacen que varios saldos desconectados sean globalmente consistentes.

**Entregable:** política de riesgo aprobada por el profesor/propietario del sistema, con límites concretos para el prototipo.

### Paso 5 — Diseñar persistencia y sincronización local

Buscar:

- `SQLite WAL synchronous FULL transactions documentation`
- `SQLite atomic transaction ledger append only payment`
- `offline data synchronization idempotency key retry acknowledgement`
- `transactional outbox pattern offline edge synchronization`
- `conflict resolution offline first financial transactions`

Para SQLite, estudiar transacciones atómicas, restricciones únicas, recuperación tras cierre inesperado, WAL, copias de seguridad y migraciones. Para sincronización, estudiar ID global único generado en el POS, reintentos, ACK que identifica cada operación, idempotencia del servidor, orden, rechazo permanente vs. reintento y conciliación. No borrar de la cola una operación hasta guardar y validar el ACK.

**Entregable:** esquema de datos y estados, por ejemplo `pending`, `syncing`, `synced`, `rejected`, con reglas y pruebas de recuperación.

### Paso 6 — Resolver lo que podrá ver la app móvil offline

Buscar:

- `NFC phone read DESFire card balance mobile app`
- `Android NFC card emulation vs reader mode`
- `Bluetooth Low Energy offline POS mobile synchronization`
- `Wi-Fi Direct local device communication Android POS`
- `offline mobile wallet card balance synchronization`

Comparar tres experiencias:

1. **Al reconectar:** el POS sube el pago y la app lo muestra cuando vuelve Internet.
2. **Al volver a acercar la tarjeta al teléfono:** la app lee el estado que el diseño haya guardado de forma segura en la tarjeta; depende del tipo de tarjeta y del soporte del teléfono.
3. **Durante el cobro:** el POS comunica el resultado directamente al teléfono por NFC/BLE/Wi-Fi local; requiere que el teléfono esté presente, app/protocolo compatible y autenticación. No funciona si no hay canal local o si el móvil no participa.

La app no puede recibir una actualización remota mientras está aislada de Internet y de cualquier enlace local.

**Entregable:** elegir una experiencia requerida y enumerar dispositivos, permisos, protocolos y condiciones de disponibilidad.

### Paso 7 — Seguridad, llaves y protección del POS

Buscar:

- `offline smart card payment key diversification SAM key management`
- `secure element payment terminal key rotation revocation`
- `Android Keystore hardware backed keys HCE`
- `SQLite database encryption at rest Android Windows POS`
- `tamper resistant offline POS secure boot device identity`
- `offline payment transaction cryptogram replay protection`

Investigar autenticación mutua, criptogramas/MAC por operación, nonce/contador, protección contra repetición, diversificación y rotación de claves, almacenamiento seguro de secretos, cifrado local, identidad del POS, revocación y procedimientos ante pérdida del equipo. No guardar claves maestras en el código ni tratar una firma HCE ya implementada como prueba de seguridad integral.

**Entregable:** modelo de amenazas y controles mínimos para un prototipo y, por separado, para producción.

### Paso 8 — Revisar requisitos legales y operación

Buscar:

- `Perú dinero electrónico regulación tarjetas prepago SBS`
- `Perú protección de datos personales pagos movilidad`
- `Perú tarjetas transporte saldo almacenado regulación`
- `PCI DSS applicability closed loop transit stored value`

Determinar con asesoría competente si el modelo constituye dinero electrónico, prepago, sistema cerrado u otra categoría; qué obligaciones de saldo, reembolso, fraude, privacidad, auditoría y continuidad aplican. PCI DSS no debe asumirse automáticamente aplicable o no aplicable: depende del flujo y de si se procesan datos de tarjetas de pago.

**Entregable:** lista de preguntas para el asesor/entidad reguladora; no inferir cumplimiento solo por ser prototipo académico.

### Paso 9 — Construir una prueba de concepto acotada

Antes de cambiar la arquitectura completa, acordar un prototipo con una sola tarjeta, un POS, topes pequeños y modo demostración:

1. Cargar/sincronizar previamente una cuenta y política al POS.
2. Desconectar Internet y reiniciar POS para verificar persistencia SQLite.
3. Cobrar una vez, registrar saldo local, ticket, identificador único y prueba de tarjeta.
4. Repetir lectura y reiniciar durante cada etapa para probar que no duplique o pierda el cobro.
5. Simular pérdida de red, reintento, ACK perdido y respuesta duplicada.
6. Reconectar y verificar conciliación/idempotencia y visualización en móvil.
7. Probar dos POS desconectados solo si el modelo elegido pretende soportarlo; medir explícitamente el conflicto/doble gasto.

**Entregable:** demo reproducible, pruebas, límites conocidos y decisión de continuar o cambiar de tecnología.

## 4. Preguntas concretas para el profesor

1. ¿“La tarjeta sabe su saldo” significa saldo guardado criptográficamente dentro del chip, o es suficiente un saldo local del POS asociado a la tarjeta?
2. ¿Se acepta que el móvil vea el movimiento al recuperar Internet, o debe verlo al instante incluso sin Internet?
3. ¿Debe funcionar con cualquier tarjeta/teléfono existente o se puede emitir una tarjeta/chip y exigir una app compatible?
4. ¿Se necesita un solo POS desconectado o varios POS aislados simultáneamente?
5. ¿Qué máximo de operaciones, importe y tiempo offline se acepta antes de detener cobros?
6. ¿El objetivo es una demostración académica o manejar saldo/dinero de usuarios reales?

## 5. Texto inicial para la siguiente etapa de investigación

> Investiga y propone una arquitectura para el proyecto SIRE que permita cobrar tarifas de transporte con NFC cuando el POS no tenga Internet, persistir las operaciones en SQLite local y sincronizarlas idempotentemente al recuperar conectividad. Considera que el lector actual es RC522/Arduino conectado al POS, que se comprobó intercambio NFC con Android HCE y autenticación de reto/firma verificada por servidor, pero la documentación indica que todavía no existe un cobro autenticado offline ni saldo autónomo en la tarjeta. Hay una cola SQLite de pagos, pero no asumir que resuelve autorización offline, doble gasto o consistencia.
>
> Compara explícitamente: (A) saldo central con caché/límites por POS, (B) monedero almacenado en tarjeta segura (investigar MIFARE DESFire EV3, secure messaging, contadores y SAM; confirmar compatibilidad real del RC522) y (C) fichas de gasto offline firmadas/híbridas. Para cada opción explica dónde vive el saldo, qué autoriza el débito, manejo de doble gasto con varios POS aislados, seguridad criptográfica, costo/cambios de hardware, persistencia SQLite, protocolo de sincronización/ACK/idempotencia, reconciliación y qué podrá mostrar la app móvil sin Internet.
>
> Separa hechos verificados de hipótesis; usa documentación oficial de NXP, Android, SQLite, EMVCo y fuentes regulatorias peruanas cuando corresponda. Recomienda una opción para prototipo académico y una ruta distinta para producción. No implementes todavía: entrega diagrama, flujo online/offline, modelo de datos/estados, amenazas, decisiones pendientes y plan de pruebas. No prometas saldo global exacto ni actualización móvil instantánea sin un mecanismo de comunicación que lo permita.

## 6. Criterio de éxito de la investigación

No elegir una solución hasta poder responder con precisión: qué credencial autentica la tarjeta, quién decide el saldo disponible offline, qué límite de riesgo se acepta, cómo se impide o detecta el doble gasto, cómo se registra y reconcilia cada transacción, y por qué medio la app móvil puede conocer el movimiento estando desconectada.
