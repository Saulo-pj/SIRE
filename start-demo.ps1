param([switch]$Build)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
if($Build -or -not(Test-Path 'sire-pos/dist/index.html') -or -not(Test-Path 'sire-admin/dist/index.html')){
 foreach($Module in @('sire-pos','sire-admin')){& npm.cmd --prefix $Module run build;if($LASTEXITCODE -ne 0){throw "Fallo compilando $Module"}}
}
$env:PORT='3001'
$env:SIRE_DEMO_MODE='true'
Write-Host 'SIRE: POS http://localhost:3001/pos/ | Admin http://localhost:3001/admin/'
Write-Host 'Android: http://IP_DE_TU_PC:3001/downloads/sire-demo.apk'
Write-Host 'En ajustes del POS puedes activar el recorrido demostrativo o conectar El Tigrillo.'
Write-Host 'No se abre Arduino ni COM3. Ctrl+C para detener.'
& npm.cmd run demo
