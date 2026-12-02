#include <SPI.h>
#include <MFRC522.h>
#include "IsoDepLab.h"

MFRC522 reader(10,9);
struct Frame {
  byte data[16],length,bits,irq,error,collision;
  MFRC522::StatusCode status;
};
Frame frames[3];
bool armed=true;
bool inspectStorage=false;
bool filterShortFrames=true;
byte count=0;
unsigned long lastNoise=0;
byte gain=MFRC522::RxGain_min;

void snapshot(Frame &f){
  f.bits=reader.PCD_ReadRegister(MFRC522::ControlReg)&7;
  f.irq=reader.PCD_ReadRegister(MFRC522::ComIrqReg);
  f.error=reader.PCD_ReadRegister(MFRC522::ErrorReg);
  f.collision=reader.PCD_ReadRegister(MFRC522::CollReg);
  if(f.status==MFRC522::STATUS_TIMEOUT)f.length=0;
}
void dump(){
  const char *names[]={"ATQA","ANTICOLLISION","SELECT SAK"};
  for(byte i=0;i<count;i++){
    Frame &f=frames[i];
    Serial.print(names[i]);Serial.print(F(" status="));Serial.print(reader.GetStatusCodeName(f.status));
    Serial.print(F(" len="));Serial.print(f.length);Serial.print(F(" bits="));Serial.print(f.bits);
    Serial.print(F(" IRQ=0x"));Serial.print(f.irq,HEX);Serial.print(F(" ERROR=0x"));Serial.print(f.error,HEX);
    Serial.print(F(" COLL=0x"));Serial.println(f.collision,HEX);
    if(f.length<=sizeof(f.data)){for(byte j=0;j<f.length;j++){if(f.data[j]<16)Serial.print('0');Serial.print(f.data[j],HEX);Serial.print(' ');}Serial.println();}
  }
}
void emitPhysicalUid(){
  Serial.print(F("CARD_UID|"));
  for(byte i=0;i<4;i++){if(frames[1].data[i]<16)Serial.print('0');Serial.print(frames[1].data[i],HEX);}
  Serial.println();
}
void emitPhysicalType(byte sak){
  Serial.print(F("CARD_SAK|"));
  if(sak<16)Serial.print('0');
  Serial.println(sak,HEX);
}
bool blankBlock(byte block){
  byte data[18],size=sizeof(data);
  if(reader.MIFARE_Read(block,data,&size)!=MFRC522::STATUS_OK||size!=sizeof(data))return false;
  if(data[0]!=0&&data[0]!=0xFF)return false;
  for(byte i=1;i<16;i++)if(data[i]!=data[0])return false;
  return true;
}
void inspectWalletStorage(){
  if(reader.PICC_GetType(reader.uid.sak)!=MFRC522::PICC_TYPE_MIFARE_1K){
    Serial.println(F("CARD_STORAGE|UNSUPPORTED"));return;
  }
  MFRC522::MIFARE_Key key;
  memset(key.keyByte,0xFF,sizeof(key.keyByte));
  // Inspect only the proposed two sectors. Leave keys and access bits untouched.
  for(byte first=56;first<=60;first+=4){
    if(reader.PCD_Authenticate(MFRC522::PICC_CMD_MF_AUTH_KEY_A,first,&key,&reader.uid)!=MFRC522::STATUS_OK){
      Serial.println(F("CARD_STORAGE|LOCKED"));return;
    }
    for(byte block=first;block<first+3;block++)if(!blankBlock(block)){
      Serial.println(F("CARD_STORAGE|NOT_BLANK_OR_UNREADABLE"));return;
    }
  }
  Serial.println(F("CARD_STORAGE|BLANK"));
}
void readStandardCard(){
  if (!reader.PICC_IsNewCardPresent()) return;
  if (!reader.PICC_ReadCardSerial()) {
    if (millis()-lastNoise>=1000UL) {
      lastNoise=millis();
      Serial.println(F("CARD_READ_RETRY"));
    }
    return;
  }
  armed=false;
  if(inspectStorage){
    inspectStorage=false;
    inspectWalletStorage();
    reader.PICC_HaltA();reader.PCD_StopCrypto1();
    return;
  }
  if (reader.uid.sak&0x20) {
    reader.PCD_WriteRegister(MFRC522::RxModeReg,0x08);
    if (!isoSelectSire(reader)) {
      Serial.println(F("PHONE_READ_RETRY"));
      reader.PCD_Init();
      armed=true;
    }
    return;
  }
  Serial.print(F("CARD_UID|"));
  for (byte i=0;i<reader.uid.size;i++) {
    if (reader.uid.uidByte[i]<16) Serial.print('0');
    Serial.print(reader.uid.uidByte[i],HEX);
  }
  Serial.println();
  emitPhysicalType(reader.uid.sak);
  reader.PICC_HaltA();
  reader.PCD_StopCrypto1();
}
void setup(){
  pinMode(6,OUTPUT);pinMode(7,OUTPUT);
  digitalWrite(6,HIGH);delay(150);digitalWrite(6,LOW);
  digitalWrite(7,HIGH);delay(150);digitalWrite(7,LOW);
  Serial.begin(115200);SPI.begin();reader.PCD_Init();
  reader.PCD_AntennaOff();
  Serial.println(F("=== SIRE NFC PERFIL 0x82 - SPI100K G18 RXNOERR ==="));
  Serial.print(F("SPI_HZ="));Serial.println(MFRC522_SPICLOCK);
  reader.PCD_DumpVersionToSerial();
  Serial.print(F("VERSION_SAMPLES: "));
  for(byte i=0;i<16;i++){Serial.print(reader.PCD_ReadRegister(MFRC522::VersionReg),HEX);Serial.print(' ');delay(2);}
  Serial.println();
  byte failures=0;
  for(byte i=0;i<16;i++){
    byte high=byte(0xA5^i),low=byte(0x5A^i);
    reader.PCD_WriteRegister(MFRC522::TReloadRegH,high);
    reader.PCD_WriteRegister(MFRC522::TReloadRegL,low);
    if(reader.PCD_ReadRegister(MFRC522::TReloadRegH)!=high||reader.PCD_ReadRegister(MFRC522::TReloadRegL)!=low)failures++;
  }
  reader.PCD_WriteRegister(MFRC522::TReloadRegH,0x03);
  reader.PCD_WriteRegister(MFRC522::TReloadRegL,0xE8);
  Serial.print(F("SPI_REGISTER_ECHO_FAILURES="));Serial.println(failures);
  reader.PCD_WriteRegister(MFRC522::CommandReg,MFRC522::PCD_Idle);
  reader.PCD_WriteRegister(MFRC522::FIFOLevelReg,0x80);
  const byte pattern[]={0x12,0x34,0x56,0x78,0x9A,0xBC,0xDE,0xF0};
  for(byte i=0;i<8;i++)reader.PCD_WriteRegister(MFRC522::FIFODataReg,pattern[i]);
  byte level=reader.PCD_ReadRegister(MFRC522::FIFOLevelReg),fifoFailures=0;
  Serial.print(F("FIFO_LEVEL_EXPECT_8="));Serial.println(level);
  Serial.print(F("FIFO_ECHO: "));
  for(byte i=0;i<8;i++){byte value=reader.PCD_ReadRegister(MFRC522::FIFODataReg);Serial.print(value,HEX);Serial.print(' ');if(value!=pattern[i])fifoFailures++;}
  Serial.println();Serial.print(F("FIFO_ECHO_FAILURES="));Serial.println(fifoFailures);
  reader.PCD_WriteRegister(MFRC522::FIFOLevelReg,0x80);
  reader.PCD_SetAntennaGain(gain);
  reader.PCD_AntennaOn();
  armed=true;
  Serial.println(F("0x82 permitido. No self-test bloqueante ni escrituras en tarjetas."));
  Serial.println(F("Tarjeta fisica: CARD_UID por serie; LED espera resultado del servidor."));
  Serial.println(F("Telefono HCE: SELECT AID y prueba firmada."));
  Serial.println(F("SIRE_READER_READY"));
  Serial.println(F("Filtro RxNoErr=ON. f=ON, n=OFF, r=rearmar, g=48dB, m=33dB, l=18dB. Inicial 18dB."));
}
void loop(){
  char command=Serial.available()?Serial.read():0;
  if(command=='+'||command=='-'){
    bool approved=command=='+';
    authEnabled=false;
    digitalWrite(6,approved?HIGH:LOW);digitalWrite(7,approved?LOW:HIGH);delay(700);
    digitalWrite(6,LOW);digitalWrite(7,LOW);
    Serial.println(approved?F("PAGO APROBADO"):F("PAGO RECHAZADO"));
    return;
  }
  if(command=='a'){
    armed=false;reader.PCD_AntennaOff();authEnabled=false;inspectStorage=false;
    char input[34];Serial.setTimeout(1000);
    size_t n=Serial.readBytesUntil('\n',input,33);bool valid=n==32;
    for(byte i=0;i<16&&valid;i++){
      byte value=0;
      for(byte j=0;j<2;j++){char c=input[2*i+j];byte digit=c>='0'&&c<='9'?c-'0':c>='A'&&c<='F'?c-'A'+10:255;if(digit>15){valid=false;break;}value=(value<<4)|digit;}
      authNonce[i]=value;
    }
    authEnabled=valid;
    if(valid){Serial.print(F("AUTH_READY|"));for(byte i=0;i<32;i++)Serial.write(input[i]);Serial.println();}
    else Serial.println(F("AUTH_CONFIG_ERROR"));
    return;
  }
  if(command=='f')filterShortFrames=true;
  if(command=='n')filterShortFrames=false;
  if(command=='g')gain=MFRC522::RxGain_max;
  if(command=='m')gain=MFRC522::RxGain_avg;
  if(command=='l')gain=MFRC522::RxGain_min;
  if(command=='r'||command=='i'||command=='f'||command=='n'||command=='g'||command=='m'||command=='l'){
    inspectStorage=command=='i';
    if(inspectStorage)authEnabled=false;
    digitalWrite(6,LOW);digitalWrite(7,LOW);reader.PCD_AntennaOff();delay(30);reader.PCD_Init();armed=true;
    reader.PCD_SetAntennaGain(authEnabled?gain:MFRC522::RxGain_avg);
    Serial.print(F("Rearmado RxNoErr="));Serial.println(filterShortFrames?F("ON"):F("OFF"));
  }
  if(!armed)return;
  if(!authEnabled){readStandardCard();return;}
  Frame &a=frames[0];a.length=2;a.bits=0;
  reader.PCD_WriteRegister(MFRC522::TxModeReg,byte(0));
  // NXP table 60: ignore invalid streams shorter than four bits.
  // This does not disable CRC validation or manufacture successful reads.
  reader.PCD_WriteRegister(MFRC522::RxModeReg,byte(filterShortFrames?0x08:0));
  reader.PCD_WriteRegister(MFRC522::ModWidthReg,0x26);
  a.status=reader.PICC_RequestA(a.data,&a.length);snapshot(a);
  if(a.status==MFRC522::STATUS_TIMEOUT)return;
  if(a.status!=MFRC522::STATUS_OK||a.length!=2){
    count=1;
    if(millis()-lastNoise>=1500UL){lastNoise=millis();Serial.println(F("RF parcial/ruido: seguimos esperando ATQA valido"));dump();}
    delay(5);return;
  }
  armed=false;count=1;
  // No UART or LED delay between RF exchanges; capture frames first.
  if(a.status==MFRC522::STATUS_OK&&a.length==2){
    byte anticollision[]={0x93,0x20};
    Frame &b=frames[1];b.length=sizeof(b.data);b.bits=0;
    reader.PCD_ClearRegisterBitMask(MFRC522::CollReg,0x80);
    b.status=reader.PCD_TransceiveData(anticollision,2,b.data,&b.length,&b.bits,0,false);snapshot(b);count=2;
    if(b.status==MFRC522::STATUS_OK&&b.length==5&&b.bits==0&&b.data[0]!=0x88&&byte(b.data[0]^b.data[1]^b.data[2]^b.data[3])==b.data[4]){
      byte select[9]={0x93,0x70};memcpy(select+2,b.data,5);
      Frame &c=frames[2];c.length=sizeof(c.data);c.bits=0;
      c.status=reader.PCD_CalculateCRC(select,7,select+7);
      if(c.status==MFRC522::STATUS_OK)c.status=reader.PCD_TransceiveData(select,9,c.data,&c.length,&c.bits,0,true);
      snapshot(c);count=3;
    }
  }
  bool valid=count==3&&frames[2].status==MFRC522::STATUS_OK&&frames[2].length==3&&frames[2].bits==0;
  bool phone=valid&&(frames[2].data[0]&0x20);
  if(phone){
    // Preserve proven radio profile through RATS and APDU, with no UID identity.
    reader.PCD_WriteRegister(MFRC522::RxModeReg,0x08);
    valid=isoSelectSire(reader);
  }
  reader.PCD_AntennaOff();dump();
  digitalWrite(6,LOW);digitalWrite(7,LOW);
  Serial.println(valid?F("RF SELECCION OK - ESPERANDO RESULTADO DEL SERVIDOR"):F("FALLO RF: revisar etapa registrada - SIN COBROS"));
  if(valid&&!phone){emitPhysicalUid();emitPhysicalType(frames[2].data[0]);}
  if(valid)Serial.println(F("No se escribe la tarjeta. El LED verde solo se enciende con aprobacion del servidor."));
  else {delay(30);reader.PCD_AntennaOn();armed=true;Serial.println(F("Seleccion incompleta: seguimos intentando, sin cobros."));}
}

