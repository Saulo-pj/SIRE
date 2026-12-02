#include <SPI.h>
#include <MFRC522.h>

MFRC522 lector(10, 9);
bool armado = true;
unsigned long rearmarEn=0, ultimoPulso=0, ultimoWakeup=0;
byte resultadoDiagnostico=0;
char modo = 'b'; // a=control Idle/Rx, b=Rx IRQ only, t=RATS only

void imprimirHex(const byte *datos, byte longitud) {
  for (byte i = 0; i < longitud; i++) {
    if (datos[i] < 0x10) Serial.print('0');
    Serial.print(datos[i], HEX);
    Serial.print(' ');
  }
  Serial.println();
}

void imprimirDiagnosticoRats(const byte *respuesta, byte longitud, byte bitsValidos) {
  Serial.print(F("RX length="));
  Serial.print(longitud);
  Serial.print(F(" validBits="));
  Serial.println(bitsValidos);
  Serial.print(F("IRQ=0x"));
  Serial.print(lector.PCD_ReadRegister(MFRC522::ComIrqReg), HEX);
  Serial.print(F(" ERROR=0x"));
  Serial.print(lector.PCD_ReadRegister(MFRC522::ErrorReg), HEX);
  Serial.print(F(" FIFO="));
  Serial.print(lector.PCD_ReadRegister(MFRC522::FIFOLevelReg));
  Serial.print(F(" CONTROL=0x"));
  Serial.print(lector.PCD_ReadRegister(MFRC522::ControlReg), HEX);
  Serial.print(F(" TXMODE=0x"));
  Serial.print(lector.PCD_ReadRegister(MFRC522::TxModeReg), HEX);
  Serial.print(F(" RXMODE=0x"));
  Serial.println(lector.PCD_ReadRegister(MFRC522::RxModeReg), HEX);
  if (longitud && longitud <= 64) {
    Serial.print(F("RX raw: "));
    imprimirHex(respuesta, longitud);
  }
}

void probarSelect() {
  // PCB I-block 0 + SELECT AID + Le=00 + espacio para CRC_A.
  byte solicitud[19] = {
    0x02,
    0x00, 0xA4, 0x04, 0x00, 0x09,
    0xF0, 0x53, 0x49, 0x52, 0x45,
    0x4C, 0x41, 0x42, 0x01,
    0x00,
    0x00, 0x00
  };

  byte longitudTx = 16;
  byte respuesta[64] = {};

  for (byte intento = 0; intento < 8; intento++) {
    MFRC522::StatusCode estado = lector.PCD_CalculateCRC(
      solicitud, longitudTx, solicitud + longitudTx
    );

    if (estado != MFRC522::STATUS_OK) return;

    byte longitud = sizeof(respuesta);
    byte bits = 0;

    unsigned long inicioApdu = micros();
    estado = lector.PCD_CommunicateWithPICC(
      MFRC522::PCD_Transceive,
      modo == 'a' ? 0x30 : 0x20,
      solicitud,
      longitudTx + 2,
      respuesta,
      &longitud,
      &bits,
      0,
      true
    );

    unsigned long duracionApdu = micros() - inicioApdu;
    // WTX acotado para el ATS observado: FWI=4.
    if (
      estado == MFRC522::STATUS_OK &&
      longitud == 4 &&
      respuesta[0] == 0xF2
    ) {
      byte multiplicador = respuesta[1];

      if (multiplicador < 1 || multiplicador > 5) {
        Serial.print(
          F("WTX recibido, requiere firmware extendido. Multiplicador=")
        );
        Serial.println(multiplicador);
        return;
      }

      solicitud[0] = 0xF2;
      solicitud[1] = multiplicador;
      longitudTx = 2;
      continue;
    }

    Serial.print(F("SELECT/WTX TX con CRC: "));
    imprimirHex(solicitud, longitudTx + 2);

    Serial.print(F("APDU waitMask=0x")); Serial.print(modo == 'a' ? 0x30 : 0x20,HEX);
    Serial.print(F(" elapsed_us=")); Serial.println(duracionApdu);
    Serial.print(F("Estado APDU: "));
    Serial.println(lector.GetStatusCodeName(estado));

    if (estado != MFRC522::STATUS_OK) {
      if(estado == MFRC522::STATUS_TIMEOUT) longitud=0;
      if(longitud==0) Serial.println(F("NO RF DATA: no afirmar CRC corrupto sin bytes"));
      Serial.print(F("DIAG IRQ=0x")); Serial.print(lector.PCD_ReadRegister(MFRC522::ComIrqReg),HEX);
      Serial.print(F(" ERROR=0x")); Serial.print(lector.PCD_ReadRegister(MFRC522::ErrorReg),HEX);
      Serial.print(F(" FIFO=")); Serial.print(lector.PCD_ReadRegister(MFRC522::FIFOLevelReg));
      Serial.print(F(" BITS=")); Serial.println(bits);
      if (estado == MFRC522::STATUS_CRC_WRONG) {
        imprimirDiagnosticoRats(respuesta, longitud, bits);
      }
      return;
    }

    Serial.print(F("APDU RX con PCB/CRC: "));
    imprimirHex(respuesta, longitud);

    if (bits || longitud < 5 || respuesta[0] != 0x02) {
      Serial.println(
        F("Trama no admitida por prueba minima (sin encadenamiento/CID/NAD)")
      );
      return;
    }

    byte longitudApdu = longitud - 3;

    Serial.print(F("APDU: "));
    imprimirHex(respuesta + 1, longitudApdu);

    if (
      respuesta[longitud - 4] == 0x90 &&
      respuesta[longitud - 3] == 0x00
    ) {
      Serial.println(F("APDU 9000 recibido"));
      resultadoDiagnostico=2;

      if (
        longitudApdu == 27 &&
        memcmp(respuesta + 1, "SIRE|AND-", 9) == 0
      ) {
        Serial.print(F("Credencial de laboratorio: "));

        for (byte i = 6; i < longitud - 4; i++) {
          Serial.write(respuesta[i]);
        }

        Serial.println();
      }
    } else {
      Serial.println(F("APDU recibida con estado distinto de 9000"));
    }

    return;
  }

  Serial.println(F("Limite WTX alcanzado"));
}

void probarRats() {
  byte solicitud[4] = {0xE0, 0x50, 0x00, 0x00};
  byte respuesta[64] = {};

  byte longitud = sizeof(respuesta);
  byte bitsValidos = 0;

  MFRC522::StatusCode estado = lector.PCD_CalculateCRC(
    solicitud, 2, solicitud + 2
  );

  if (estado != MFRC522::STATUS_OK) return;

  Serial.print(F("Enviando RATS: "));
  imprimirHex(solicitud, 4);

  estado = lector.PCD_TransceiveData(
    solicitud,
    4,
    respuesta,
    &longitud,
    &bitsValidos,
    0,
    true
  );

  if (estado != MFRC522::STATUS_OK) {
    Serial.print(F("RATS ERROR: "));
    Serial.println(lector.GetStatusCodeName(estado));
    imprimirDiagnosticoRats(respuesta, longitud, bitsValidos);
    return;
  }

  if (
    bitsValidos ||
    longitud < 4 ||
    respuesta[0] != longitud - 2
  ) {
    Serial.println(F("ATS incompleto o TL incorrecto"));
    return;
  }

  Serial.print(F("RX con CRC: "));
  imprimirHex(respuesta, longitud);
  Serial.println(F("RATS / ATS EXITOSO"));

  const byte esperado[] = {
    0x05, 0x78, 0x80, 0x41, 0x00
  };

  if (
    longitud != 7 ||
    memcmp(respuesta, esperado, 5) != 0
  ) {
    Serial.println(
      F("ATS distinto del observado; guardar captura antes de probar SELECT")
    );
    return;
  }

  resultadoDiagnostico=1;
  Serial.println(F("Enviando SELECT SIRE (sin cobros)"));
  if(modo != 't') probarSelect();
  else Serial.println(F("Modo RATS solamente; APDU no enviado"));
}

void setup() {
  pinMode(6, OUTPUT);
  pinMode(7, OUTPUT);
  digitalWrite(6, LOW);
  digitalWrite(7, LOW);

  // LED self-test BEFORE activating RF, never between SELECT and RATS.
  digitalWrite(6,HIGH);delay(180);digitalWrite(6,LOW);
  digitalWrite(7,HIGH);delay(180);digitalWrite(7,LOW);
  Serial.begin(115200);
  SPI.begin();
  lector.PCD_Init();

  Serial.println();
  Serial.println(F("=== SIRE ISODEP 2.1 - LED DIAGNOSTICO ==="));
  lector.PCD_DumpVersionToSerial();
  Serial.print(F("SPI_HZ=")); Serial.println(MFRC522_SPICLOCK);
  Serial.println(F("Comandos: b=Rx IRQ, a=control anterior, t=RATS solo, r=rearmar"));
  Serial.println(F("LEDs SOLO diagnostico: verde=lectura/APDU, rojo=fallo. SIN COBROS."));
  Serial.print(F("TXMODE inicial=0x"));
  Serial.print(lector.PCD_ReadRegister(MFRC522::TxModeReg), HEX);
  Serial.print(F(" RXMODE inicial=0x"));
  Serial.println(lector.PCD_ReadRegister(MFRC522::RxModeReg), HEX);

  Serial.println(
    F("Acerca Android desbloqueado con SIRE NFC abierta. Enviar r para repetir.")
  );
}

void loop() {
  if(millis()-ultimoPulso>=2500UL){
    ultimoPulso=millis();
    Serial.print(F("HEARTBEAT armed="));Serial.print(armado);
    Serial.print(F(" RF=0x"));Serial.println(lector.PCD_ReadRegister(MFRC522::TxControlReg),HEX);
  }
  if(!armado && (long)(millis()-rearmarEn)>=0){
    lector.PCD_Init();armado=true;
    Serial.println(F("AUTO REARMADO"));
  }
  if (Serial.available()) {
    char comando = Serial.read();

    if(comando=='a'||comando=='b'||comando=='t') modo=comando;
    if (comando == 'r' || comando == 'R' || comando=='a' || comando=='b' || comando=='t') {
      lector.PCD_AntennaOff();
      delay(30);
      lector.PCD_Init();

      armado = true;
      Serial.print(F("Rearmado modo ")); Serial.println(modo);
    }
  }

  if (!armado) return;
  bool presente=lector.PICC_IsNewCardPresent();
  if(!presente && millis()-ultimoWakeup>=250UL){
    ultimoWakeup=millis();byte atqa[2], n=2;
    MFRC522::StatusCode wake=lector.PICC_WakeupA(atqa,&n);
    presente=(wake==MFRC522::STATUS_OK || wake==MFRC522::STATUS_COLLISION);
  }
  if(!presente)return;
  MFRC522::StatusCode seleccionado=lector.PICC_Select(&lector.uid);
  if(seleccionado!=MFRC522::STATUS_OK){
    Serial.print(F("SELECT RF ERROR: "));Serial.println(lector.GetStatusCodeName(seleccionado));
    return;
  }
  digitalWrite(6,HIGH); // visible without delaying the RF exchange
  resultadoDiagnostico=0;

  armado = false;

  Serial.println(F("Dispositivo detectado"));
  Serial.print(F("SAK: 0x"));
  Serial.println(lector.uid.sak, HEX);

  if (lector.uid.sak & 0x20) {
    lector.PCD_WriteRegister(MFRC522::TxModeReg, byte(0));
    lector.PCD_WriteRegister(MFRC522::RxModeReg, byte(0));

    probarRats();
  } else {
    Serial.println(F("No anuncia ISO14443-4"));
  }

  lector.PCD_AntennaOff();
  digitalWrite(6,LOW);digitalWrite(7,LOW);
  // RF is over: safe to show human-visible pulses with delays now.
  for(byte i=0;i<2;i++){digitalWrite(6,HIGH);delay(70);digitalWrite(6,LOW);delay(90);}
  if(resultadoDiagnostico==2){digitalWrite(6,HIGH);delay(900);digitalWrite(6,LOW);}
  else if(modo=='t'&&resultadoDiagnostico==1){digitalWrite(6,HIGH);delay(350);digitalWrite(6,LOW);}
  else {for(byte i=0;i<3;i++){digitalWrite(7,HIGH);delay(100);digitalWrite(7,LOW);delay(120);}}
  rearmarEn=millis()+2500UL;
  Serial.println(F("Esperando rearme automatico. SIN COBROS."));
}
