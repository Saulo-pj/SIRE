param([string]$LanIP='192.168.1.20')
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot -Parent
$env:ANDROID_HOME=Join-Path $root '.android-tools/sdk'
$env:ANDROID_SDK_ROOT=$env:ANDROID_HOME
if(Test-Path 'C:/Program Files/Java/jdk-20'){$env:JAVA_HOME='C:/Program Files/Java/jdk-20'}
$env:GRADLE_USER_HOME=Join-Path $env:USERPROFILE '.gradle'
$env:EXPO_NO_TELEMETRY='1'
$env:EXPO_OFFLINE='1'
$env:EXPO_PUBLIC_POS_URL="http://${LanIP}:3001"
Push-Location (Join-Path $root 'sire-mobile')
try {
  & node.exe prepare-android.mjs $LanIP
  if($LASTEXITCODE -ne 0){throw 'IP LAN invalida'}
  & npx.cmd --no-install expo prebuild --platform android --no-install
  if($LASTEXITCODE -ne 0){throw 'Fallo al generar Android'}
  Push-Location android
  try {
    & .\gradlew.bat assembleRelease --no-daemon --max-workers=1 --no-parallel --console=plain '-Dorg.gradle.jvmargs=-Xms64m -Xmx768m -XX:MaxMetaspaceSize=384m -XX:+UseSerialGC' '-Pkotlin.compiler.execution.strategy=in-process'
    if($LASTEXITCODE -ne 0){throw 'Fallo al compilar Android'}
  } finally {Pop-Location}
  $out=Join-Path $root 'entregables/instaladores-lan/android'
  New-Item -ItemType Directory -Path $out -Force | Out-Null
  Copy-Item android/app/build/outputs/apk/release/app-release.apk (Join-Path $out 'Sire-Android-LAN-2.1.2.apk') -Force
} finally {Pop-Location}
