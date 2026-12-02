param([string]$BuildId='b1f8f248-7eff-43f9-babd-8a43cd4e5203',[switch]$Wait)
Set-Location $PSScriptRoot
$env:EAS_NO_VCS='1'
$env:NODE_NO_WARNINGS='1'
$ProgressPreference='SilentlyContinue'
$Destination=Join-Path $PSScriptRoot '..\entregables\v2.1\Sire-Android-2.1.0.apk'
do {
 $Raw=& npx.cmd --yes eas-cli@latest build:view $BuildId --json
 if($LASTEXITCODE -ne 0){throw 'No se pudo consultar EAS'}
 $Build=$Raw | ConvertFrom-Json
 Write-Host "APK 2.1: $($Build.status)"
 if($Build.status -eq 'FINISHED'){
  $Url=$Build.artifacts.applicationArchiveUrl
  if(!$Url){$Url=$Build.artifacts.buildUrl}
  if(!$Url){throw 'EAS no devolvio un APK'}
  New-Item -ItemType Directory -Force (Split-Path $Destination -Parent)|Out-Null
  Invoke-WebRequest -Uri $Url -OutFile ($Destination+'.download') -UseBasicParsing
  Move-Item -LiteralPath ($Destination+'.download') -Destination $Destination -Force
  Write-Host "APK listo: $Destination"
  exit 0
 }
 if($Build.status -in @('ERRORED','CANCELED')){throw "APK: $($Build.status)"}
 if($Wait){Start-Sleep -Seconds 30}
}while($Wait)
