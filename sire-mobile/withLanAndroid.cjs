const {withAndroidManifest}=require('expo/config-plugins');
const fs=require('node:fs');
const path=require('node:path');
const {withDangerousMod,withMainApplication}=require('expo/config-plugins');
module.exports=config=>{
 config=withAndroidManifest(config,result=>{
 const manifest=result.modResults.manifest;
 manifest['uses-permission']??=[];
 for(const name of ['android.permission.INTERNET','android.permission.ACCESS_NETWORK_STATE'])if(!manifest['uses-permission'].some(p=>p.$?.['android:name']===name))manifest['uses-permission'].push({$:{'android:name':name}});
 manifest.application[0].$['android:usesCleartextTraffic']='true';
 for(const permission of ['android.permission.NFC','android.permission.POST_NOTIFICATIONS']){
  if(!manifest['uses-permission'].some(p=>p.$['android:name']===permission))manifest['uses-permission'].push({$:{'android:name':permission}});
 }
 const application=manifest.application[0];
 application.service??=[];
 if(!application.service.some(service=>service.$['android:name']==='.SireWalletApduService'))application.service.push({
  $:{'android:name':'.SireWalletApduService','android:exported':'true','android:permission':'android.permission.BIND_NFC_SERVICE'},
  'intent-filter':[{action:[{$:{'android:name':'android.nfc.cardemulation.action.HOST_APDU_SERVICE'}}]}],
  'meta-data':[{$:{'android:name':'android.nfc.cardemulation.host_apdu_service','android:resource':'@xml/sire_wallet_apdu'}}]
 });
 return result;
 });
 config=withMainApplication(config,result=>{
  const marker='PackageList(this).packages.apply {';
  if(!result.modResults.contents.includes('add(SireHcePackage())')){
   if(!result.modResults.contents.includes(marker))throw new Error('No se encontró el registro de paquetes Android para SiRE NFC.');
   result.modResults.contents=result.modResults.contents.replace(marker,marker+'\n          add(SireHcePackage())');
  }
  return result;
 });
 return withDangerousMod(config,['android',async result=>{
  const main=path.join(result.modRequest.platformProjectRoot,'app/src/main');
  const source=path.join(main,'java/pe/sire/mobile/lan');
  fs.mkdirSync(source,{recursive:true});
  for(const file of ['SireHce.kt','HceReceipt.kt'])fs.copyFileSync(path.join(__dirname,'native-hce',file),path.join(source,file));
  const protocol=path.join(__dirname,'../nfc-lab/android/app/src/main/java/pe/sire/nfclab');
  for(const file of ['ApduProtocol.kt','HceAuthentication.kt','HceKey.kt','LabCredential.kt']){
   fs.writeFileSync(path.join(source,file),fs.readFileSync(path.join(protocol,file),'utf8').replace('package pe.sire.nfclab','package pe.sire.mobile.lan'));
  }
  const xml=path.join(main,'res/xml');
  fs.mkdirSync(xml,{recursive:true});
  fs.writeFileSync(path.join(xml,'sire_wallet_apdu.xml'),'<host-apdu-service xmlns:android="http://schemas.android.com/apk/res/android" android:description="@string/app_name" android:requireDeviceUnlock="true"><aid-group android:category="other" android:description="@string/app_name"><aid-filter android:name="F0534952454C414201" /></aid-group></host-apdu-service>\n');
  return result;
 }]);
};
