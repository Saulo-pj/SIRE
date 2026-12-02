param([string]$LanIP='192.168.1.20',[string]$SimulatorDirectory='',[switch]$Build,[switch]$StartSimulation)
$ErrorActionPreference='Stop'
$ProjectRoot=Split-Path $PSScriptRoot -Parent
Set-Location $ProjectRoot
$Octets=$LanIP.Split('.') | ForEach-Object {[int]$_}
if($Octets.Count -ne 4 -or ($Octets|Where-Object{$_ -lt 0 -or $_ -gt 255}) -or -not($Octets[0] -eq 10 -or ($Octets[0] -eq 172 -and $Octets[1] -ge 16 -and $Octets[1] -le 31) -or ($Octets[0] -eq 192 -and $Octets[1] -eq 168))){throw 'Indica una IPv4 privada LAN valida'}
function Port-Open([int]$Number){$Client=[Net.Sockets.TcpClient]::new();try{$Task=$Client.ConnectAsync('127.0.0.1',$Number);if(-not $Task.Wait(400)){return $false};return $Client.Connected}catch{return $false}finally{$Client.Dispose()}}
if(Port-Open 3001){throw 'El puerto 3001 ya esta ocupado. Cierra el POS/servidor anterior antes de iniciar el backend unificado.'}
if($Build -or -not(Test-Path 'sire-admin/dist/index.html') -or -not(Test-Path 'sire-pos/dist/index.html')){
 foreach($Module in @('sire-admin','sire-pos')){Push-Location $Module;try{& npm.cmd run build;if($LASTEXITCODE -ne 0){throw "Fallo compilando $Module"}}finally{Pop-Location}}
}
if(!$SimulatorDirectory){$SimulatorDirectory=Join-Path (Split-Path $ProjectRoot -Parent) 'tigrillo-sim/tigrillo-sim'}
$SimulatorProcess=$null
$Logs=Join-Path $ProjectRoot '.local-logs';New-Item -ItemType Directory -Force $Logs|Out-Null
try{
 if(-not(Port-Open 8002) -and (Test-Path (Join-Path $SimulatorDirectory 'server/index.cjs'))){
  $env:PORT='8002'
  $SimulatorProcess=Start-Process -FilePath (Get-Command node.exe).Source -ArgumentList @('server/index.cjs') -WorkingDirectory $SimulatorDirectory -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $Logs 'simulator.log') -RedirectStandardError (Join-Path $Logs 'simulator.error.log')
  for($Attempt=0;$Attempt -lt 30 -and -not(Port-Open 8002);$Attempt++){Start-Sleep -Milliseconds 500}
  if(-not(Port-Open 8002)){Write-Warning 'Telemetría no disponible. El POS y la API de cobros siguen disponibles.'}
 }
 if($StartSimulation){try{$ClockBody=@{at=((Get-Date -Format 'yyyy-MM-dd')+'T07:30:00-05:00');speed=60;running=$true}|ConvertTo-Json;Invoke-RestMethod -Uri 'http://127.0.0.1:8002/api/v1/simulation' -Method Patch -ContentType 'application/json' -Body $ClockBody|Out-Null}catch{Write-Warning 'El reloj requiere el control local del simulador; el resto del sistema puede iniciar.'}}
 $env:PORT='3001';$env:LAN_IP=$LanIP;$env:TIGRILLO_BASE_URL='http://127.0.0.1:8002';$env:EXPO_NO_TELEMETRY='1';$env:EXPO_OFFLINE='1'
 Write-Host "Admin: http://${LanIP}:3001/admin/"
 Write-Host "POS: http://${LanIP}:3001/pos/"
 Write-Host 'API movil: mismo servidor, puerto 3001'
 Write-Host 'ATU: atu@sire.pe | Empresa: empresa@sire.pe | Supervisor: inspector@sire.pe'
 Write-Host 'Clave demo: SireDemo2026! | Primer acceso: crear PIN de seis digitos'
 Write-Host 'Tracking conectado por API local al simulador; sin teselas de Internet.'
 Write-Host 'Ctrl+C detiene el servidor y el simulador que este script haya iniciado.'
 & node.exe --experimental-sqlite sire-server/server.js
}finally{if($SimulatorProcess -and -not $SimulatorProcess.HasExited){$SimulatorProcess.Kill()}}
