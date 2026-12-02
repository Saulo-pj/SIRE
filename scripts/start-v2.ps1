param(
 [ValidateSet('server','admin','pos','charge','android')][string]$Module='server',
 [string]$LanIP='192.168.1.20',
 [string]$Tigrillo='http://127.0.0.1:8002'
)
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
# Define DATABASE_URL en el entorno cuando uses el servidor PostgreSQL heredado.
$env:ENABLE_MOCK_YAPE='true'
$env:TIGRILLO_BASE_URL=$Tigrillo
$env:SIRE_POS_DEVICE_ID='POS-1287-001'
$env:SIRE_POS_TOKEN='sire-local-device-demo-2026-only'
$env:SIRE_SERVER_URL="http://${LanIP}:5000"
$env:EXPO_PUBLIC_API_URL=$env:SIRE_SERVER_URL
$env:VITE_API_URL=$env:SIRE_SERVER_URL
$env:SIRE_POS_DATA_DIR=Join-Path $env:LOCALAPPDATA 'Sire/POS'
switch ($Module) {
 'server' { $env:PORT='5000'; node sire-server/server.js }
 'admin' { npm.cmd --prefix sire-admin run dev -- --host 0.0.0.0 --port 5173 }
 'pos' { node --experimental-sqlite sire-pos/run-pos.cjs }
 'charge' { node --experimental-sqlite sire-pos/run-pos.cjs --charge }
 'android' { Set-Location sire-mobile; npx.cmd expo start --lan --android }
}
exit $LASTEXITCODE
