#include <SPI.h>
#include <MFRC522.h>

// Recovery baseline: same activation path that previously produced a valid ATS.
// No version gate, no self-test gate, no WUPA loop, no APDU, no card writes.
MFRC522 lector(10,9);
bool armado=true;
bool atsCorrecto=false;

void imprimirHex(const byte *datos,byte longitud){
  for(byte i=0;i<longitud;i++){
    if(datos[i]<0x10)Serial.print('0');
    Serial.print(datos[i],HEX);Serial.print(' ');
  }
  Serial.println();
}

void probarRats(){
  byte solicitud[4]={0xE0,0x50,0,0};
  byte respuesta[64]={};
  byte longitud=sizeof(respuesta),bitsValidos=0;
  MFRC522::StatusCode estado=lector.PCD_CalculateCRC(solicitud,2,solicitud+2);
  if(estado!=MFRC522::STATUS_OK){Serial.println(F("CRC coprocessor error"));return;}
  Serial.print(F("Enviando RATS: "));imprimirHex(solicitud,4);
  estado=lector.PCD_TransceiveData(solicitud,4,respuesta,&longitud,&bitsValidos,0,true);
  if(estado!=MFRC522::STATUS_OK){
    Serial.print(F("RATS ERROR: "));Serial.println(lector.GetStatusCodeName(estado));
    Serial.print(F("IRQ=0x"));Serial.print(lector.PCD_ReadRegister(MFRC522::ComIrqReg),HEX);
    Serial.print(F(" ERROR=0x"));Serial.print(lector.PCD_ReadRegister(MFRC522::ErrorReg),HEX);
    Serial.print(F(" FIFO="));Serial.println(lector.PCD_ReadRegister(MFRC522::FIFOLevelReg));
    if(estado==MFRC522::STATUS_CRC_WRONG){Serial.print(F("Longitud recibida: "));Serial.println(longitud);if(longitud&&longitud<=64)imprimirHex(respuesta,longitud);}
    return;
  }
  if(bitsValidos||longitud<4||respuesta[0]!=longitud-2){Serial.println(F("ATS incompleto"));return;}
  Serial.print(F("RX con CRC: "));imprimirHex(respuesta,longitud);
  Serial.println(F("=== ATS RECIBIDO ==="));
  Serial.print(F("Bytes: "));imprimirHex(respuesta,longitud-2);
  Serial.println(F("RATS / ATS EXITOSO"));
  atsCorrecto=true;
}

void setup(){
  pinMode(6,OUTPUT);pinMode(7,OUTPUT);
  digitalWrite(6,HIGH);delay(180);digitalWrite(6,LOW);
  digitalWrite(7,HIGH);delay(180);digitalWrite(7,LOW);
  Serial.begin(115200);SPI.begin();lector.PCD_Init();
  Serial.println(F("=== SIRE BASELINE RATS 1 - SIN COBROS ==="));
  lector.PCD_DumpVersionToSerial();
  Serial.println(F("Biblioteca rfid-master explicita. Version 0x82 permitida."));
  Serial.println(F("Verde fijo: UID fisico o ATS validado. Rojo: fallo de seleccion/RATS."));
  Serial.println(F("Una prueba por armado; enviar r para repetir."));
}

void loop(){
  if(Serial.available()){
    char c=Serial.read();
    if(c=='r'||c=='R'){
      digitalWrite(6,LOW);digitalWrite(7,LOW);
      lector.PCD_AntennaOff();delay(30);lector.PCD_Init();armado=true;
      Serial.println(F("Rearmado"));
    }
  }
  if(!armado||!lector.PICC_IsNewCardPresent())return;
  Serial.println(F("Respuesta RF detectada; seleccionando..."));
  if(!lector.PICC_ReadCardSerial()){
    armado=false;digitalWrite(7,HIGH);lector.PCD_AntennaOff();
    Serial.println(F("ERROR seleccion UID. LED rojo. Enviar r."));return;
  }
  armado=false;atsCorrecto=false;
  Serial.print(F("UID: "));imprimirHex(lector.uid.uidByte,lector.uid.size);
  Serial.print(F("SAK: 0x"));Serial.println(lector.uid.sak,HEX);
  if(lector.uid.sak&0x20){
    lector.PCD_WriteRegister(MFRC522::TxModeReg,byte(0));
    lector.PCD_WriteRegister(MFRC522::RxModeReg,byte(0));
    probarRats();
    digitalWrite(atsCorrecto?6:7,HIGH);
  }else{
    Serial.println(F("Tarjeta fisica identificada. SIN ESCRITURA NI COBRO."));
    digitalWrite(6,HIGH);
  }
  lector.PCD_AntennaOff();
  Serial.println(F("Retirar dispositivo. Enviar r para otra prueba."));
}
