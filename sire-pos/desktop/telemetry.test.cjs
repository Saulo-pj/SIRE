const {test}=require('node:test');
const assert=require('node:assert/strict');
const {apiBase,endpoint,integrationBus,legacyBus}=require('./telemetry.cjs');
test('API base: conserva prefijo y no duplica api/v1',()=>{
 assert.equal(apiBase('http://192.168.1.10:5000/api/v1/'),'http://192.168.1.10:5000/api/v1');
 assert.equal(endpoint('http://localhost:8002/api/v1','/api/v1/pos/bus/MAX-645'),'http://localhost:8002/api/v1/pos/bus/MAX-645');
 assert.equal(endpoint('http://localhost:8002/proxy/api/v1','routes/tigrillo'),'http://localhost:8002/proxy/api/v1/routes/tigrillo');
 assert.throws(()=>apiBase('http://user:pass@localhost:8002'),/inv/);
});
test('Contrato: cuatro paraderos nulos y posicion propia del bus',()=>{
 const bus={vehicle_id:'MAX-645',plate:'MAX-645',current_location:{lat:-12.1,lng:-77.2},current_stop:{stop_id:'A1',stop_name:'Actual',lat:10,lng:20},next_stops:[{stop_id:'A2',stop_name:'Siguiente',eta_seconds:35}],previous_stop:null,bus_state:'moving'};
 const value=integrationBus(bus);assert.deepEqual(value.location,{lat:-12.1,lng:-77.2});assert.equal(value.timeline.length,4);assert.equal(value.timeline[0],null);assert.equal(value.timeline[3],null);assert.equal(value.timeline[1].name,'Actual');
 assert.throws(()=>integrationBus({...bus,current_location:null}),/current_location/);
 assert.throws(()=>integrationBus({...bus,current_location:{lat:91,lng:-77}}),/current_location/);
});
test('Adaptador legacy identifica la procedencia de la posicion y no usa paraderos',()=>{
 const value=legacyBus({bus_id:'A-20261106-0730',position:{lat:-12.1,lon:-77.2},next_stop:{lat:4,lon:5}},[null,null,null,null]);
 assert.deepEqual(value.location,{lat:-12.1,lng:-77.2});assert.equal(value.locationSource,'position (legacy API)');
 assert.equal(legacyBus({next_stop:{lat:4,lon:5}},[]).location,null);
});
