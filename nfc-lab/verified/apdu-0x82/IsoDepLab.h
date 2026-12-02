#ifndef SIRE_ISODEP_LAB_H
#define SIRE_ISODEP_LAB_H

// Bounded, no-CID/NAD laboratory ISO-DEP exchange. No payments or card writes.
static byte isoTx[64],isoRx[64],isoAnswer[64],isoTrace[256];
static uint16_t isoTraceSize;
static bool isoTraceFull;
static byte isoRxSize;

void isoRecord(byte direction,const byte *data,byte n){
  if(isoTraceSize+n+2>sizeof(isoTrace)){isoTraceFull=true;return;}
  isoTrace[isoTraceSize++]=direction;isoTrace[isoTraceSize++]=n;
  memcpy(isoTrace+isoTraceSize,data,n);isoTraceSize+=n;
}
void isoHex(const byte *data,byte n){for(byte i=0;i<n;i++){if(data[i]<16)Serial.print('0');Serial.print(data[i],HEX);Serial.print(' ');}Serial.println();}

bool isoExchange(MFRC522 &r,byte n,uint32_t timeoutUs){
  if(n>62||r.PCD_CalculateCRC(isoTx,n,isoTx+n)!=MFRC522::STATUS_OK)return false;
  n+=2;
  isoRecord(0,isoTx,n);
  uint32_t tolerance=timeoutUs<25000UL?25000UL:timeoutUs;
  uint16_t ticks=(tolerance+603UL)/604UL;
  r.PCD_WriteRegister(MFRC522::CommandReg,MFRC522::PCD_Idle);
  r.PCD_WriteRegister(MFRC522::TModeReg,0x8F);
  r.PCD_WriteRegister(MFRC522::TPrescalerReg,0xFF);
  r.PCD_WriteRegister(MFRC522::TReloadRegH,byte(ticks>>8));
  r.PCD_WriteRegister(MFRC522::TReloadRegL,byte(ticks));
  r.PCD_WriteRegister(MFRC522::ComIrqReg,0x7F);
  r.PCD_WriteRegister(MFRC522::FIFOLevelReg,0x80);
  r.PCD_WriteRegister(MFRC522::FIFODataReg,n,isoTx);
  r.PCD_WriteRegister(MFRC522::BitFramingReg,byte(0));
  r.PCD_WriteRegister(MFRC522::CommandReg,MFRC522::PCD_Transceive);
  r.PCD_SetRegisterBitMask(MFRC522::BitFramingReg,0x80);
  uint32_t start=micros();bool received=false;byte irq=0;
  do{
    irq=r.PCD_ReadRegister(MFRC522::ComIrqReg);
    if(irq&0x20){received=true;break;}
    if(irq&0x01)break;
  }while((uint32_t)(micros()-start)<tolerance+3000UL);
  byte error=r.PCD_ReadRegister(MFRC522::ErrorReg);
  isoRxSize=r.PCD_ReadRegister(MFRC522::FIFOLevelReg);
  if(!received||isoRxSize<3||isoRxSize>64){
    Serial.print(F("ISODEP NO FRAME IRQ=0x"));Serial.print(irq,HEX);
    Serial.print(F(" ERROR=0x"));Serial.print(error,HEX);Serial.print(F(" FIFO="));Serial.println(isoRxSize);
    r.PCD_WriteRegister(MFRC522::CommandReg,MFRC522::PCD_Idle);return false;
  }
  r.PCD_ReadRegister(MFRC522::FIFODataReg,isoRxSize,isoRx,0);
  isoRecord(1,isoRx,isoRxSize);
  if((error&0x1B)||(r.PCD_ReadRegister(MFRC522::ControlReg)&7))return false;
  byte crc[2];
  if(r.PCD_CalculateCRC(isoRx,isoRxSize-2,crc)!=MFRC522::STATUS_OK)return false;
  if(crc[0]!=isoRx[isoRxSize-2]||crc[1]!=isoRx[isoRxSize-1]){Serial.println(F("ISODEP CRC_A ERROR con bytes recibidos"));return false;}
  isoRxSize-=2;return true;
}

bool isoSelectSire(MFRC522 &r){
  isoTraceSize=0;isoTraceFull=false;
  byte rats[4]={0xE0,0x50,0,0},ats[64],atsSize=64,bits=0;
  if(r.PCD_CalculateCRC(rats,2,rats+2)!=MFRC522::STATUS_OK){Serial.println(F("RATS CRC ENGINE ERROR"));return false;}
  isoRecord(0,rats,4);
  MFRC522::StatusCode result=r.PCD_CommunicateWithPICC(MFRC522::PCD_Transceive,0x20,rats,4,ats,&atsSize,&bits,0,true);
  if((result==MFRC522::STATUS_OK||result==MFRC522::STATUS_CRC_WRONG)&&atsSize<=64)isoRecord(1,ats,atsSize);
  bool success=false;
  if(result==MFRC522::STATUS_OK&&atsSize>=4&&!bits&&ats[0]==atsSize-2){
    byte t0=ats[1],index=2,fwi=4,sfgi=0;
    bool valid=true;
    if(t0&0x10){if(index>=ats[0])valid=false;else index++;}
    if(t0&0x20){if(index>=ats[0])valid=false;else {fwi=ats[index]>>4;sfgi=ats[index++]&15;}}
    if(t0&0x40){if(index>=ats[0])valid=false;else index++;}
    const byte fs[]={16,24,32,40,48,64,96,128,255};
    if(fwi>14||sfgi>14||(t0&15)>8||fs[t0&15]<19)valid=false;
    if(valid){
      uint32_t fwt=303UL*(1UL<<fwi);
      if(sfgi)delay((303UL*(1UL<<sfgi)+999)/1000);
      const byte command[]={0x02,0x00,0xA4,0x04,0x00,0x09,0xF0,0x53,0x49,0x52,0x45,0x4C,0x41,0x42,0x01,0x00};
      memcpy(isoTx,command,sizeof(command));byte outgoing=sizeof(command),expected=0,total=0,retries=0;
      uint32_t timeout=fwt,start=millis();
      for(byte exchanges=0;exchanges<20&&(uint32_t)(millis()-start)<15000UL;exchanges++){
        if(!isoExchange(r,outgoing,timeout))break;
        timeout=fwt;
        if(isoRx[0]==0xF2&&isoRxSize==2){
          byte m=isoRx[1];if(m<1||m>59||fwt*m>5000000UL)break;
          isoTx[0]=0xF2;isoTx[1]=m;outgoing=2;timeout=fwt*m;continue;
        }
        if((isoRx[0]&0xFE)==0xB2&&isoRxSize==1&&retries++<2){memcpy(isoTx,command,sizeof(command));outgoing=sizeof(command);continue;}
        if((isoRx[0]&0xEE)!=0x02||isoRxSize<2||(isoRx[0]&1)!=expected)break;
        byte n=isoRxSize-1;if(total+n>sizeof(isoAnswer))break;
        memcpy(isoAnswer+total,isoRx+1,n);total+=n;expected^=1;
        if(isoRx[0]&0x10){isoTx[0]=0xA2|expected;outgoing=1;continue;}
        if(total>=2&&isoAnswer[total-2]==0x90&&isoAnswer[total-1]==0){
          Serial.println(F("APDU 9000 RECIBIDO POR RADIO"));
          if(total==27&&memcmp(isoAnswer,"SIRE|AND-",9)==0){
            success=true;
            for(byte i=9;i<25;i++)if(!((isoAnswer[i]>='0'&&isoAnswer[i]<='9')||(isoAnswer[i]>='A'&&isoAnswer[i]<='F')))success=false;
            if(success){Serial.print(F("HCE_CREDENTIAL|"));for(byte i=5;i<25;i++)Serial.write(isoAnswer[i]);Serial.println();}
          }
        }else{Serial.print(F("APDU STATUS: "));if(total>=2)isoHex(isoAnswer+total-2,2);}
        break;
      }
    }
  }else{
    Serial.print(F("RATS STATUS: "));Serial.println(r.GetStatusCodeName(result));
  }
  r.PCD_AntennaOff();
  for(uint16_t i=0;i<isoTraceSize;){byte direction=isoTrace[i++],n=isoTrace[i++];Serial.print(direction?F("ISO RX: "):F("ISO TX: "));isoHex(isoTrace+i,n);i+=n;}
  if(isoTraceFull)Serial.println(F("ISO TRACE TRUNCATED"));
  return success;
}
#endif
