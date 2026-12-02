const {execFile} = require('node:child_process');

let desktopLookup, desktopLookupAt = 0;
function desktopOrigins() {
  if (process.platform !== 'win32') return Promise.resolve([]);
  if (desktopLookup && Date.now() - desktopLookupAt < 7000) return desktopLookup;
  desktopLookupAt = Date.now();
  const script = `$ids = @(Get-Process -Name 'El Tigrillo' -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id)
if ($ids.Count) {
  netstat.exe -ano -p tcp | ForEach-Object {
    if ($_ -match '^\\s*TCP\\s+(?:0\\.0\\.0\\.0|127\\.0\\.0\\.1):(\\d+)\\s+0\\.0\\.0\\.0:0\\s+\\S+\\s+(\\d+)\\s*$' -and [int]$Matches[2] -in $ids) { $Matches[1] }
  }
}`;
  desktopLookup = new Promise(resolve => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {windowsHide:true, timeout:3500}, (error, output) => {
      const ports = error ? [] : output.trim().split(/\s+/).filter(port => /^\d{1,5}$/.test(port) && Number(port) > 0 && Number(port) <= 65535);
      resolve([...new Set(ports)].map(port => `http://127.0.0.1:${port}`));
    });
  });
  return desktopLookup;
}

function apiBase(value) {
  const u=new URL(value);
  if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.search||u.hash)throw new Error('URL de API inválida');
  const path=u.pathname.replace(/\/+$/,'');
  u.pathname=/\/api(?:\/v1)?$/.test(path)?path:`${path}/api/v1`;
  return u.href.replace(/\/$/,'');
}
function endpoint(base,path){return `${apiBase(base)}/${path.replace(/^\/?api\/v1\//,'').replace(/^\//,'')}`;}
function location(value){
  if(!value||!Number.isFinite(value.lat)||!Number.isFinite(value.lng)||Math.abs(value.lat)>90||Math.abs(value.lng)>180)return null;
  return {lat:value.lat,lng:value.lng};
}
function stop(value,kind){
  if(!value)return null;
  if(typeof value==='string')return {id:value,name:value,kind};
  return {...value,id:value.stop_id||value.id,name:value.stop_name||value.name||value.published_name||'Paradero sin nombre',kind,
    estimatedAt:value.estimated_arrival_at||value.scheduled_at||value.actual_at||null};
}
function integrationBus(bus){
  const point=location(bus.current_location);
  if(!point)throw new Error('Bus sin current_location válido; no se sustituyen coordenadas por las del paradero');
  if(!bus.vehicle_id&&!bus.plate)throw new Error('Bus sin identificador de vehículo');
  const next=Array.isArray(bus.next_stops)?bus.next_stops:[];
  return {busId:bus.bus_id||bus.trip_id||bus.vehicle_id,vehicleId:bus.vehicle_id||bus.plate,plate:bus.plate,
    status:bus.bus_state||bus.status,direction:bus.direction,directionLabel:bus.direction_label,
    location:point,locationSource:'current_location',speedKmh:bus.speed_kmh,
    etaSeconds:next[0]?.eta_seconds??null,delaySeconds:bus.delay_seconds??null,
    traffic:bus.traffic_status||null,simulatorTime:bus.simulator_time||null,
    timeline:[stop(bus.previous_stop,'previous'),stop(bus.current_stop,'current'),stop(next[0],'next'),stop(next[1],'next')],
    simulated:bus.simulated===true,source:'tigrillo',contract:'integration'};
}
function legacyBus(bus,timeline){
  const point=location(bus.current_location)||location({lat:bus.position?.lat,lng:bus.position?.lon});
  return {busId:bus.bus_id,vehicleId:bus.vehicle_id||bus.plate||bus.bus_id,plate:bus.plate,status:bus.status,direction:bus.direction,
    location:point,locationSource:bus.current_location?'current_location':point?'position (legacy API)':'unavailable',
    speedKmh:bus.speed_kmh,etaSeconds:bus.eta_next_stop_s??null,delaySeconds:bus.delay_seconds??bus.delay_trip_vs_freeflow_s??null,
    traffic:bus.traffic_status||({libre:'fluid',moderado:'moderate',intenso:'heavy'}[bus.traffic?.level]||null),
    simulatorTime:bus.at||null,timeline,source:'tigrillo',contract:'legacy'};
}
module.exports={apiBase,endpoint,location,stop,integrationBus,legacyBus,desktopOrigins};
