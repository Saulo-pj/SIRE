import {useMemo,useState} from 'react';
function linesOf(geo){
 if(!geo)return [];
 if(geo.type==='FeatureCollection')return geo.features.flatMap(x=>linesOf(x.geometry));
 if(geo.type==='Feature')return linesOf(geo.geometry);
 if(geo.type==='LineString')return [geo.coordinates];
 if(geo.type==='MultiLineString')return geo.coordinates;
 return [];
}
const valid=p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;
const mercator=([lng,lat])=>[lng,Math.log(Math.tan(Math.PI/4+Math.max(-85,Math.min(85,lat))*Math.PI/360))*180/Math.PI];
export default function RouteMap({tracking}){
 const [zoom,setZoom]=useState(1),[follow,setFollow]=useState(false);
 const data=useMemo(()=>{
  const lines=linesOf(tracking.geometry).map(line=>line.filter(valid).map(mercator)).filter(x=>x.length>1);
  const position=tracking.location;
  const point=valid([position?.lng,position?.lat])?mercator([position.lng,position.lat]):null;
  const all=lines.flat();if(point)all.push(point);
  if(!all.length)return null;
  const bounds=all.reduce((b,p)=>[Math.min(b[0],p[0]),Math.min(b[1],p[1]),Math.max(b[2],p[0]),Math.max(b[3],p[1])],[Infinity,Infinity,-Infinity,-Infinity]);
  const scale=Math.min(320/Math.max(bounds[2]-bounds[0],.005),190/Math.max(bounds[3]-bounds[1],.005));
  const center=[(bounds[0]+bounds[2])/2,(bounds[1]+bounds[3])/2];
  const project=p=>[180+(p[0]-center[0])*scale,115-(p[1]-center[1])*scale];
  return {lines:lines.map(line=>line.map(project)),point:point?project(point):null};
 },[tracking.geometry,tracking.location?.lat,tracking.location?.lng]);
 if(!data)return <div className="map-empty"><strong>Esperando posición del bus</strong><p>La ubicación se mostrará cuando la API entregue coordenadas válidas. No se utilizan coordenadas de paraderos para ubicarlo.</p></div>;
 const anchor=follow&&data.point?data.point:[180,115];
 const transform=`translate(180 115) scale(${zoom}) translate(${-anchor[0]} ${-anchor[1]})`;
 return <div className="live-map"><svg viewBox="0 0 360 230" role="img" aria-label="Ubicación del bus sobre la geometría del simulador"><defs><pattern id="live-grid" width="30" height="30" patternUnits="userSpaceOnUse"><path d="M30 0H0V30" fill="none" stroke="#25445c" strokeWidth=".5"/></pattern></defs><rect width="360" height="230" fill="#102d43"/><rect width="360" height="230" fill="url(#live-grid)"/><g transform={transform}>{data.lines.map((line,i)=><polyline key={i} points={line.map(p=>p.join(',')).join(' ')} fill="none" stroke="#26d0b5" strokeWidth={3/zoom}/>)}{data.point&&<g transform={`translate(${data.point.join(' ')})`}><circle r={12/zoom} fill="#21bda5" opacity=".25"/><circle r={5/zoom} fill="#fff" stroke="#19c7ac" strokeWidth={2/zoom}/><text x={8/zoom} y={-9/zoom} fill="white" fontSize={9/zoom}>{tracking.plate||'BUS'}</text></g>}</g></svg><div className="map-controls"><button aria-label="Acercar mapa" onClick={()=>setZoom(z=>Math.min(6,z*1.4))}>+</button><button aria-label="Alejar mapa" onClick={()=>setZoom(z=>Math.max(.8,z/1.4))}>−</button><button aria-pressed={follow} onClick={()=>setFollow(!follow)}>{follow?'Ver recorrido':'Seguir bus'}</button></div><small>GPS simulado · geometría API · {tracking.locationSource||'current_location'}</small></div>;
}
