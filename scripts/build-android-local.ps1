param([string]$LanIP='192.168.1.20')
$ErrorActionPreference='Stop'
Set-Location (Join-Path (Split-Path $PSScriptRoot -Parent) 'sire-mobile')
$env:EXPO_NO_TELEMETRY='1';$env:EXPO_OFFLINE='1';$env:EXPO_PUBLIC_POS_URL="http://${LanIP}:3001"
& node.exe prepare-android.mjs $LanIP
if($LASTEXITCODE -ne 0){throw 'IP LAN invalida'}
& npx.cmd --no-install expo prebuild --platform android --no-install
if($LASTEXITCODE -ne 0){throw 'No se pudo generar Android. Revisa las dependencias locales.'}
Push-Location android
try{& .\gradlew.bat clean assembleRelease --no-build-cache --no-daemon --max-workers=2;if($LASTEXITCODE -ne 0){throw 'Compilacion Android fallida; revisa Android SDK API 36, JDK y el registro anterior'}}finally{Pop-Location}
Write-Host 'APK local: sire-mobile/android/app/build/outputs/apk/release/app-release.apk'
