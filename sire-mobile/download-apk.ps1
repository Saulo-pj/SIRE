param(
 [string]$BuildId='96b18b00-6f29-4c4e-82dc-d896c4f9c4bb',
 [switch]$Wait
)
Set-Location $PSScriptRoot
$env:EAS_NO_VCS='1'
$env:NODE_NO_WARNINGS='1'
$Destination=Join-Path $PSScriptRoot '..\entregables\Sire-Android-2.0.0.apk'
do {
 $Raw=& npx.cmd --yes eas-cli@latest build:view $BuildId --json
 if($LASTEXITCODE -ne 0){throw 'No se pudo consultar EAS'}
 $Build=$Raw | ConvertFrom-Json
 Write-Host ("Android: {0} / {1}" -f $Build.status,(Get-Date -Format 'HH:mm:ss'))
 if($Build.status -eq 'FINISHED'){
  $Url=$Build.artifacts.applicationArchiveUrl
  if(!$Url){$Url=$Build.artifacts.buildUrl}
  if(!$Url){throw 'La compilacion no devolvio un APK'}
  New-Item -ItemType Directory -Force (Split-Path $Destination -Parent) | Out-Null
  Invoke-WebRequest -Uri $Url -OutFile ($Destination+'.download') -UseBasicParsing
  Move-Item -LiteralPath ($Destination+'.download') -Destination $Destination -Force
  Write-Host "APK listo: $Destination"
  exit 0
 }
 if($Build.status -in @('ERRORED','CANCELED')){throw "Build Android: $($Build.status)"}
 if($Wait){Start-Sleep -Seconds 30}
}while($Wait)
