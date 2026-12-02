#include <SPI.h>
#include <MFRC522.h>

// MFRC522 base selection intentionally avoids Extended's automatic RATS/PPS.
MFRC522 reader(10, 9);
const byte GREEN = 6, RED = 7;
const byte SELECT[] = {0x00,0xA4,0x04,0x00,0x09,0xF0,0x53,0x49,0x52,0x45,0x4C,0x41,0x42,0x01,0x00};
byte tx[64], rx[64], rxSize;
uint32_t fwtUs = 5000;
byte trace[512];
uint16_t traceUsed=0;
bool traceFull=false;

void recordFrame(byte direction, const byte *data, byte size) {
  if (traceUsed+size+2>sizeof(trace)) { traceFull=true; return; }
  trace[traceUsed++]=direction; trace[traceUsed++]=size;
  memcpy(trace+traceUsed,data,size); traceUsed+=size;
}

void dump(const __FlashStringHelper *label, const byte *data, byte size) {
  Serial.print(label);
  for (byte i=0; i<size; ++i) { if (data[i]<16) Serial.print('0'); Serial.print(data[i],HEX); Serial.print(' '); }
  Serial.println();
}

void dumpRatsDiagnostics(byte length, byte validBits) {
  Serial.print(F("RX length=")); Serial.print(length);
  Serial.print(F(" validBits=")); Serial.println(validBits);
  Serial.print(F("IRQ=0x")); Serial.print(reader.PCD_ReadRegister(MFRC522::ComIrqReg),HEX);
  Serial.print(F(" ERROR=0x")); Serial.print(reader.PCD_ReadRegister(MFRC522::ErrorReg),HEX);
  Serial.print(F(" FIFO=")); Serial.print(reader.PCD_ReadRegister(MFRC522::FIFOLevelReg));
  Serial.print(F(" CONTROL=0x")); Serial.print(reader.PCD_ReadRegister(MFRC522::ControlReg),HEX);
  Serial.print(F(" TXMODE=0x")); Serial.print(reader.PCD_ReadRegister(MFRC522::TxModeReg),HEX);
  Serial.print(F(" RXMODE=0x")); Serial.println(reader.PCD_ReadRegister(MFRC522::RxModeReg),HEX);
}

// Software deadline replaces the library's fixed ~36ms host deadline.
// CRC is explicit; hardware auto-CRC remains disabled at 106 kbit/s.
bool exchange(byte size, uint32_t waitUs) {
  if (size > 62 || reader.PCD_CalculateCRC(tx,size,tx+size)!=MFRC522::STATUS_OK) return false;
  size += 2;
  // First SELECT and short waits use exactly the library path proven by RATS.
  // Keep the custom long-deadline path only for extended WTX waits.
  if (waitUs<=25000UL) {
    reader.PCD_WriteRegister(MFRC522::TModeReg,0x80);
    reader.PCD_WriteRegister(MFRC522::TPrescalerReg,0xA9);
    reader.PCD_WriteRegister(MFRC522::TReloadRegH,0x03);
    reader.PCD_WriteRegister(MFRC522::TReloadRegL,0xE8);
    rxSize=sizeof(rx);
    byte validBits=0;
    MFRC522::StatusCode status=reader.PCD_TransceiveData(tx,size,rx,&rxSize,&validBits,0,true);
    recordFrame(0,tx,size);
    if ((status==MFRC522::STATUS_OK || status==MFRC522::STATUS_CRC_WRONG) && rxSize && rxSize<=sizeof(rx)) recordFrame(1,rx,rxSize);
    if (status!=MFRC522::STATUS_OK) {
      Serial.print(F("APDU LIB ERROR: ")); Serial.println(reader.GetStatusCodeName(status));
      Serial.print(F("IRQ=0x")); Serial.print(reader.PCD_ReadRegister(MFRC522::ComIrqReg),HEX);
      Serial.print(F(" ERROR=0x")); Serial.print(reader.PCD_ReadRegister(MFRC522::ErrorReg),HEX);
      Serial.print(F(" FIFO=")); Serial.println(reader.PCD_ReadRegister(MFRC522::FIFOLevelReg));
      return false;
    }
    if (validBits || rxSize<3) return false;
    rxSize-=2;
    return true;
  }
  reader.PCD_WriteRegister(MFRC522::CommandReg, MFRC522::PCD_Idle);
  // Keep automatic hardware timing enabled, as in the working library path.
  // Prescaler 4095 => ~604 us/tick, sufficient for bounded long WTX waits.
  // 25 ms minimum is a diagnostic tolerance, not a negotiated FWT change.
  if (waitUs<25000UL) waitUs=25000UL;
  uint16_t ticks=(waitUs+603UL)/604UL;
  reader.PCD_WriteRegister(MFRC522::TModeReg, 0x8F);
  reader.PCD_WriteRegister(MFRC522::TPrescalerReg, 0xFF);
  reader.PCD_WriteRegister(MFRC522::TReloadRegH, byte(ticks>>8));
  reader.PCD_WriteRegister(MFRC522::TReloadRegL, byte(ticks));
  reader.PCD_WriteRegister(MFRC522::ComIrqReg, 0x7F);
  reader.PCD_WriteRegister(MFRC522::FIFOLevelReg, 0x80);
  reader.PCD_WriteRegister(MFRC522::FIFODataReg, size, tx);
  reader.PCD_WriteRegister(MFRC522::BitFramingReg, byte(0));
  reader.PCD_WriteRegister(MFRC522::CommandReg, MFRC522::PCD_Transceive);
  reader.PCD_SetRegisterBitMask(MFRC522::BitFramingReg, 0x80);
  uint32_t start = micros();
  bool ready = false;
  byte irq=0;
  while ((uint32_t)(micros()-start)<waitUs+2000UL) {
    irq=reader.PCD_ReadRegister(MFRC522::ComIrqReg);
    if (irq&0x30) { ready=true; break; }
    if (irq&0x01) break;
  }
  recordFrame(0,tx,size); // defer UART until session ends, including WTX/chaining
  if (!ready) {
    Serial.print(F("ERROR TIMEOUT IRQ=0x")); Serial.print(irq,HEX);
    Serial.print(F(" ERROR=0x")); Serial.print(reader.PCD_ReadRegister(MFRC522::ErrorReg),HEX);
    Serial.print(F(" FIFO=")); Serial.println(reader.PCD_ReadRegister(MFRC522::FIFOLevelReg));
    reader.PCD_WriteRegister(MFRC522::CommandReg, MFRC522::PCD_Idle);
    return false;
  }
  byte error = reader.PCD_ReadRegister(MFRC522::ErrorReg);
  if (error & 0x1B) { Serial.print(F("ERROR REG: ")); Serial.println(error,HEX); return false; }
  rxSize = reader.PCD_ReadRegister(MFRC522::FIFOLevelReg);
  if (rxSize<3 || rxSize>64 || (reader.PCD_ReadRegister(MFRC522::ControlReg)&7)) return false;
  reader.PCD_ReadRegister(MFRC522::FIFODataReg,rxSize,rx,0);
  recordFrame(1,rx,rxSize);
  byte crc[2];
  if (reader.PCD_CalculateCRC(rx,rxSize-2,crc)!=MFRC522::STATUS_OK || crc[0]!=rx[rxSize-2] || crc[1]!=rx[rxSize-1]) {
    Serial.println(F("ERROR CRC_A")); return false;
  }
  rxSize-=2;
  return true;
}

bool activate() {
  tx[0]=0xE0; tx[1]=0x50; // RATS FSDI=5 => 64 bytes, CID=0
  // Keep activation on the library's standard transceive path. The custom
  // long-deadline path is needed only AFTER ATS for APDU/WTX.
  if (reader.PCD_CalculateCRC(tx,2,tx+2)!=MFRC522::STATUS_OK) return false;
  recordFrame(0,tx,4);
  rxSize=sizeof(rx);
  byte validBits=0;
  MFRC522::StatusCode status=reader.PCD_TransceiveData(tx,4,rx,&rxSize,&validBits,0,true);
  if ((status==MFRC522::STATUS_OK || status==MFRC522::STATUS_CRC_WRONG) && rxSize && rxSize<=sizeof(rx)) recordFrame(1,rx,rxSize);
  if (status!=MFRC522::STATUS_OK) {
    Serial.print(F("RATS ERROR: ")); Serial.println(reader.GetStatusCodeName(status));
    dumpRatsDiagnostics(rxSize,validBits);
    if (rxSize && rxSize<=sizeof(rx)) dump(F("RX raw: "),rx,rxSize);
    return false;
  }
  if (validBits || rxSize<4) return false;
  rxSize-=2; // PCD_TransceiveData verified CRC_A, but leaves CRC bytes in buffer
  if (rx[0]!=rxSize) { Serial.println(F("ERROR ATS TL")); return false; }
  dump(F("ATS: "),rx,rxSize);
  byte t0=rx[1], index=2, fwi=4, sfgi=0;
  const byte frameSizes[]={16,24,32,40,48,64,96,128,255};
  if ((t0&15)>8 || frameSizes[t0&15]<19) return false;
  if (t0&0x10) { if (index>=rxSize) return false; ++index; }
  if (t0&0x20) { if (index>=rxSize) return false; fwi=rx[index]>>4; sfgi=rx[index++]&15; }
  if (t0&0x40) { if (index>=rxSize) return false; ++index; }
  if (fwi>14 || sfgi>14) return false;
  fwtUs=303UL*(1UL<<fwi)+1000UL; // rounded up; max ~5 seconds
  if (sfgi) delay((303UL*(1UL<<sfgi)+999)/1000);
  Serial.println(F("ISO-DEP activado"));
  return true;
}

bool selectSire() {
  byte number=0, total=0, response[48];
  tx[0]=0x02; memcpy(tx+1,SELECT,sizeof(SELECT));
  byte outgoing=sizeof(SELECT)+1;
  uint32_t timeout=fwtUs, session=millis();
  dump(F("SELECT AID APDU: "),SELECT,sizeof(SELECT));
  for (byte count=0; count<16 && (uint32_t)(millis()-session)<15000UL; ++count) {
    if (!exchange(outgoing,timeout)) return false;
    timeout=fwtUs;
    // S(WTX), no CID. Echo exactly, bounded multiplier and total session.
    if (rx[0]==0xF2 && rxSize==2) {
      byte multiplier=rx[1];
      if (multiplier<1 || multiplier>59) return false;
      uint32_t extended=fwtUs*multiplier;
      if (extended>5000000UL) { Serial.println(F("ERROR WTX exceeds lab limit 5s")); return false; }
      tx[0]=0xF2; tx[1]=multiplier; outgoing=2; timeout=extended;
      continue;
    }
    // Strict I-block validation; CID/NAD intentionally unsupported.
    if ((rx[0]&0xEE)!=0x02 || (rx[0]&1)!=number || rxSize<2) {
      Serial.println(F("ERROR PCB/block number (CID/NAD/R-block unsupported)")); return false;
    }
    byte length=rxSize-1;
    if (total+length>sizeof(response)) return false;
    memcpy(response+total,rx+1,length); total+=length; number^=1;
    if (rx[0]&0x10) { tx[0]=0xA2|number; outgoing=1; continue; }
    dump(F("Respuesta APDU: "),response,total);
    if (total<2 || response[total-2]!=0x90 || response[total-1]!=0x00) {
      Serial.println(F("APDU rechazada: revisar SW1/SW2 (6A82=AID desconocido)")); return false;
    }
    const char prefix[]="SIRE|AND-";
    if (total!=27 || memcmp(response,prefix,9)) return false;
    for (byte i=9;i<25;++i) if (!((response[i]>='0'&&response[i]<='9')||(response[i]>='A'&&response[i]<='F'))) return false;
    Serial.println(F("Respuesta APDU recibida"));
    Serial.print(F("HCE_CREDENTIAL|"));
    for (byte i=5;i<total-2;++i) Serial.write(response[i]);
    Serial.println(); Serial.println(F("Credencial SIRE identificada (laboratorio, no autenticada)"));
    return true;
  }
  Serial.println(F("ERROR limite de tramas/tiempo")); return false;
}

void setup() {
  pinMode(GREEN,OUTPUT); pinMode(RED,OUTPUT);
  digitalWrite(RED,LOW);
  digitalWrite(GREEN,HIGH); delay(350); digitalWrite(GREEN,LOW);
  digitalWrite(RED,HIGH); delay(350); digitalWrite(RED,LOW);
  Serial.begin(115200); SPI.begin(); reader.PCD_Init();
  Serial.println(F("SIRE NFC FASE 1.3 - SELECT por libreria - sin cobros. Enviar 'r'."));
  reader.PCD_DumpVersionToSerial(); // diagnostic only; never gates reading
  Serial.print(F("TXMODE inicial=0x")); Serial.print(reader.PCD_ReadRegister(MFRC522::TxModeReg),HEX);
  Serial.print(F(" RXMODE inicial=0x")); Serial.println(reader.PCD_ReadRegister(MFRC522::RxModeReg),HEX);
}

bool armed=true;
void loop() {
  if (Serial.available() && Serial.read()=='r') {
    digitalWrite(GREEN,LOW); digitalWrite(RED,LOW);
    reader.PCD_AntennaOff(); delay(20); reader.PCD_Init(); armed=true;
    Serial.println(F("Rearmado"));
  }
  if (!armed || !reader.PICC_IsNewCardPresent() || !reader.PICC_ReadCardSerial()) return;
  armed=false; // one attempt per explicit rearm: no repeated accidental operations
  if (!(reader.uid.sak&0x20)) {
    Serial.println(F("Tarjeta fisica detectada: sin escrituras ni cobros"));
    reader.PICC_HaltA();
    digitalWrite(GREEN,HIGH); delay(350); digitalWrite(GREEN,LOW);
    return;
  }
  Serial.println(F("Android/ISO14443-4 detectado (identidad aun desconocida)"));
  reader.PCD_WriteRegister(MFRC522::TxModeReg, byte(0));
  reader.PCD_WriteRegister(MFRC522::RxModeReg, byte(0));
  Serial.print(F("TXMODE RATS=0x")); Serial.print(reader.PCD_ReadRegister(MFRC522::TxModeReg),HEX);
  Serial.print(F(" RXMODE RATS=0x")); Serial.println(reader.PCD_ReadRegister(MFRC522::RxModeReg),HEX);
  traceUsed=0; traceFull=false;
  const bool credentialRead=activate() && selectSire();
  digitalWrite(credentialRead ? GREEN : RED,HIGH);
  if (!credentialRead) Serial.println(F("PRUEBA FALLIDA: conservar log completo"));
  reader.PCD_AntennaOff();
  for (uint16_t i=0;i<traceUsed;) {
    byte direction=trace[i++], length=trace[i++];
    dump(direction ? F("RX FRAME: ") : F("TX FRAME: "),trace+i,length); i+=length;
  }
  if (traceFull) Serial.println(F("TRACE TRUNCATED: buffer de 512 bytes lleno"));
  Serial.println(F("Retirar telefono. Enviar 'r' para otra prueba."));
}
