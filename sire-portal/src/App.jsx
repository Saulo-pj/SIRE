import {useEffect, useMemo, useState} from 'react';
import {createClient} from '@supabase/supabase-js';

const env=import.meta.env;
const supabase=env.VITE_SUPABASE_URL&&env.VITE_SUPABASE_ANON_KEY
  ?createClient(env.VITE_SUPABASE_URL,env.VITE_SUPABASE_ANON_KEY)
  :null;
const downloads=[
  {title:'App móvil SiRE',description:'APK Android',url:env.VITE_ANDROID_APK_URL,icon:'◉',changes:'Consulta tu saldo y paga con NFC en Android.'},
  {title:'Servidor local',description:'Instalador Windows',url:env.VITE_LAN_SERVER_EXE_URL,icon:'▣',changes:'Instálalo en la PC que tiene conectado el lector.'},
  {title:'POS Conductor',description:'Instalador Windows',url:env.VITE_WINDOWS_EXE_URL,icon:'▰',changes:'Abre la pantalla de cobro del servidor SiRE.'}
];
const formatMoney=cents=>`S/ ${(Number(cents||0)/100).toFixed(2)}`;
const monthStart=()=>{const date=new Date();return new Date(date.getFullYear(),date.getMonth(),1).toISOString();};

function Logo(){return <a className="logo" href="#inicio" aria-label="SiRE, inicio"><span>S</span><i>i</i><span>RE</span><b>.</b></a>;}

function DownloadCard({item}){
  const filename=item.url?.split(/[?#]/)[0].split('/').pop();
  const version=filename?.match(/\d+\.\d+\.\d+/)?.[0];
  return <article className="download-card">
  <span className="download-icon">{item.icon}</span>
  <div><h3>{item.title}</h3><p>{item.description}{version ? ` · ${version}` : ''}</p>{item.url && <p>{item.changes}</p>}</div>
  {item.url?<a className="button button-outline" href={item.url} download={filename}>Descargar <span aria-hidden="true">↓</span></a>:<span className="download-pending">Enlace oficial pendiente</span>}
</article>;}

function MapPanel({buses,stops}){
  const points=[...stops.map(point=>({...point,kind:'stop'})),...buses.filter(bus=>Number.isFinite(bus.latitud)&&Number.isFinite(bus.longitud)).map(bus=>({...bus,kind:'bus'}))];
  const valid=points.filter(point=>Number.isFinite(point.latitud)&&Number.isFinite(point.longitud));
  const bounds=valid.length?{
    minLat:Math.min(...valid.map(point=>point.latitud)),maxLat:Math.max(...valid.map(point=>point.latitud)),
    minLng:Math.min(...valid.map(point=>point.longitud)),maxLng:Math.max(...valid.map(point=>point.longitud))
  }:{minLat:-12.25,maxLat:-11.85,minLng:-77.2,maxLng:-76.8};
  const spanLat=Math.max(bounds.maxLat-bounds.minLat,0.02),spanLng=Math.max(bounds.maxLng-bounds.minLng,0.02);
  const position=point=>({x:40+((point.longitud-bounds.minLng)/spanLng)*520,y:30+((bounds.maxLat-point.latitud)/spanLat)*220});
  return <div className="map-panel" aria-label="Mapa esquemático de buses y paraderos de Lima">
    <svg viewBox="0 0 600 280" role="img" aria-label="Ubicación de buses activos y paraderos">
      <path className="map-river" d="M20 205 C110 165 130 225 230 180 S390 205 580 135"/>
      <path className="map-road" d="M12 80 C155 125 205 35 340 90 S460 120 590 48"/>
      <path className="map-road secondary-road" d="M60 260 C155 195 280 230 380 155 S495 78 565 28"/>
      {valid.map((point,index)=>{const {x,y}=position(point);return point.kind==='bus'
        ?<g key={`bus-${point.id}`} transform={`translate(${x} ${y})`}><circle r="10" className="bus-dot"/><text y="3" textAnchor="middle" className="bus-glyph">B</text></g>
        :<g key={`stop-${point.id||index}`} transform={`translate(${x} ${y})`}><circle r="6" className="stop-dot"/><title>{point.nombre||point.nombre_paradero||'Paradero'}</title></g>;})}
    </svg>
    <div className="map-legend"><span><i className="legend-bus"/> Buses activos</span><span><i className="legend-stop"/> Paraderos</span><span>Lima Metropolitana</span></div>
  </div>;
}

function Dashboard({session,onSignOut}){
  const [data,setData]=useState({buses:[],transactions:[],recharges:[],stops:[]});
  const [loading,setLoading]=useState(true),[error,setError]=useState('');
  const [updatedAt,setUpdatedAt]=useState(null);
  const [refreshKey,setRefreshKey]=useState(0);
  const user=session.user,atu=user.app_metadata?.role==='atu';

  useEffect(()=>{
    if(!atu){setLoading(false);setError('Esta cuenta no tiene permisos de administrador ATU.');return;}
    let active=true;
    async function refresh(){
      setLoading(true);setError('');
      const month=monthStart();
      const results=await Promise.all([
        supabase.from('buses').select('id,placa,empresa,ruta,activo,latitud,longitud,actualizado_en').eq('activo',true).limit(500),
        supabase.from('transacciones').select('id,monto_centimos,tipo_tarifa,estado,empresa,ruta,created_at').gte('created_at',month).order('created_at',{ascending:false}).limit(1000),
        supabase.from('recargas').select('id,monto_centimos,estado,created_at').gte('created_at',month).order('created_at',{ascending:false}).limit(1000),
        supabase.from('rutas_paraderos').select('id,nombre_paradero,latitud,longitud').limit(1000)
      ]);
      const failure=results.find(result=>result.error)?.error;
      if(failure){if(active){setError(failure.message);setLoading(false);}return;}
      if(active){
        setData({buses:results[0].data||[],transactions:results[1].data||[],recharges:results[2].data||[],stops:results[3].data||[]});
        setUpdatedAt(new Date());setLoading(false);
      }
    }
    refresh();
    const channel=supabase.channel('sire-atu-dashboard')
      .on('postgres_changes',{event:'*',schema:'public',table:'buses'},()=>setRefreshKey(value=>value+1))
      .on('postgres_changes',{event:'*',schema:'public',table:'transacciones'},()=>setRefreshKey(value=>value+1))
      .on('postgres_changes',{event:'*',schema:'public',table:'recargas'},()=>setRefreshKey(value=>value+1))
      .subscribe();
    return()=>{active=false;supabase.removeChannel(channel);};
  },[atu,refreshKey]);

  const totals=useMemo(()=>{
    const approved=data.transactions.filter(row=>row.estado==='aprobada');
    const collected=approved.reduce((sum,row)=>sum+Number(row.monto_centimos||0),0);
    const profiles=approved.reduce((result,row)=>{const type=row.tipo_tarifa||'Regular';result[type]=(result[type]||0)+1;return result;},{});
    const recharged=data.recharges.filter(row=>row.estado==='aprobada').reduce((sum,row)=>sum+Number(row.monto_centimos||0),0);
    return{collected,recharged,count:approved.length,profiles};
  },[data]);

  return <main className="dashboard">
    <header className="dashboard-header"><Logo/><div className="dashboard-title"><small>PLATAFORMA ATU</small><strong>Centro de movilidad</strong></div><div className="header-account"><span>{user.email}</span><button className="button button-quiet" onClick={onSignOut}>Cerrar sesión</button></div></header>
    <section className="dashboard-main">
      <div className="dashboard-greeting"><div><p className="eyebrow">PANEL EJECUTIVO · LIMA METROPOLITANA</p><h1>Movilidad que se entiende.</h1><p>Indicadores operativos y recaudo del mes, protegidos por políticas RLS de Supabase.</p></div><span className="live-badge"><i/> En vivo</span></div>
      {error&&<div className="alert" role="alert">{error}</div>}
      <div className="metric-grid">
        <article className="metric-card"><span>Buses activos</span><strong>{loading?'—':data.buses.length}</strong><small>Con reporte de posición</small></article>
        <article className="metric-card"><span>Recaudación del mes</span><strong>{loading?'—':formatMoney(totals.collected)}</strong><small>{totals.count} viajes aprobados</small></article>
        <article className="metric-card"><span>Recargas aprobadas</span><strong>{loading?'—':formatMoney(totals.recharged)}</strong><small>Este mes</small></article>
        <article className="metric-card"><span>Última actualización</span><strong className="metric-time">{updatedAt?updatedAt.toLocaleTimeString('es-PE',{hour:'2-digit',minute:'2-digit'}):'—'}</strong><small>{loading?'Consultando datos…':'Actualización automática'}</small></article>
      </div>
      <div className="dashboard-columns">
        <section className="panel"><div className="panel-heading"><div><small>OPERACIÓN</small><h2>Flota y paraderos</h2></div><span>{data.buses.length} unidades</span></div><MapPanel buses={data.buses} stops={data.stops}/></section>
        <section className="panel profile-panel"><div className="panel-heading"><div><small>VALIDACIONES</small><h2>Pasajeros por tarifa</h2></div></div>
          {Object.entries({Regular:0,'Medio Pasaje':0,'CONADIS Azul':0,'CONADIS Amarillo':0,...totals.profiles}).map(([name,value],index)=><div className="profile-stat" key={name}><span className={`profile-mark mark-${index%4}`}/><span>{name}</span><strong>{loading?'—':value}</strong></div>)}
          <div className="profile-note"><span>Recaudación reportada por la API</span><strong>{loading?'—':formatMoney(totals.collected)}</strong></div>
        </section>
      </div>
      <section className="panel transaction-panel"><div className="panel-heading"><div><small>TRAZABILIDAD</small><h2>Últimas transacciones</h2></div><span>Este mes</span></div>
        <div className="table-wrap"><table><thead><tr><th>Hora</th><th>Ruta / Empresa</th><th>Perfil</th><th>Importe</th><th>Estado</th></tr></thead><tbody>
          {data.transactions.slice(0,8).map(row=><tr key={row.id}><td>{new Date(row.created_at).toLocaleString('es-PE',{dateStyle:'short',timeStyle:'short'})}</td><td>{row.ruta||row.empresa||'—'}</td><td>{row.tipo_tarifa||'Regular'}</td><td>{formatMoney(row.monto_centimos)}</td><td><span className={`transaction-status ${row.estado==='aprobada'?'status-ok':'status-pending'}`}>{row.estado}</span></td></tr>)}
          {!loading&&!data.transactions.length&&<tr><td colSpan="5" className="empty-row">Aún no hay transacciones este mes.</td></tr>}
        </tbody></table></div>
      </section>
      {loading&&<p className="loading-note" role="status">Cargando datos autorizados de Supabase…</p>}
    </section>
  </main>;
}

function SignIn({onClose}){
  const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  async function submit(event){
    event.preventDefault();setBusy(true);setError('');
    const {data,error:authError}=await supabase.auth.signInWithPassword({email:email.trim(),password});
    if(authError){setError(authError.message);setBusy(false);return;}
    if(data.user?.app_metadata?.role!=='atu'){
      await supabase.auth.signOut();setError('Acceso restringido a cuentas ATU autorizadas.');setBusy(false);return;
    }
    onClose();
  }
  return <div className="modal-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}>
    <section className="login-card" role="dialog" aria-modal="true" aria-labelledby="login-title"><button className="modal-close" onClick={onClose} aria-label="Cerrar">×</button><p className="eyebrow">ACCESO INSTITUCIONAL</p><h2 id="login-title">Panel ATU</h2><p>Ingresa con una cuenta cuyo rol ATU haya sido asignado en Supabase Auth.</p>
      <form onSubmit={submit}><label>Correo institucional<input type="email" autoComplete="username" required value={email} onChange={event=>setEmail(event.target.value)}/></label><label>Contraseña<input type="password" autoComplete="current-password" required value={password} onChange={event=>setPassword(event.target.value)}/></label>
        {error&&<p className="alert" role="alert">{error}</p>}<button className="button button-primary" disabled={busy}>{busy?'Verificando…':'Ingresar de forma segura'}</button></form>
    </section>
  </div>;
}

export default function App(){
  const [session,setSession]=useState(null),[loginOpen,setLoginOpen]=useState(false),[configError,setConfigError]=useState('');
  useEffect(()=>{
    if(!supabase){setConfigError('Configura VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en las variables de entorno de Vercel.');return;}
    supabase.auth.getSession().then(({data,error})=>{if(error)setConfigError(error.message);else setSession(data.session);});
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,value)=>setSession(value));
    return()=>subscription.unsubscribe();
  },[]);
  async function signOut(){const {error}=await supabase.auth.signOut();if(error)setConfigError(error.message);else setSession(null);}
  if(session)return <Dashboard session={session} onSignOut={signOut}/>;
  return <main className="landing" id="inicio">
    <header className="site-header"><Logo/><nav><a href="#ecosistema">Ecosistema</a><a href="#descargas">Descargas</a></nav><button className="button button-quiet" onClick={()=>setLoginOpen(true)}>Acceso ATU <span aria-hidden="true">↗</span></button></header>
    <section className="hero"><div className="hero-copy"><p className="eyebrow"><span className="eyebrow-dot"/> LIMA METROPOLITANA · MOVILIDAD UNIFICADA</p><h1>Tu ciudad.<br/><em>Un solo viaje.</em></h1><p className="hero-lead">Una plataforma para conectar pasajeros, rutas y operadores de transporte con una experiencia de pago más simple.</p><div className="hero-actions"><a className="button button-primary" href="#descargas">Conoce SiRE <span aria-hidden="true">↓</span></a><button className="button button-outline" onClick={()=>setLoginOpen(true)}>Panel ATU</button></div><div className="hero-footnote"><span>●</span> Diseñado para Lima, pensado para moverte.</div></div>
      <div className="hero-art" aria-label="Ilustración conceptual de una tarjeta SiRE y la red de transporte"><div className="city-orbit orbit-one"/><div className="city-orbit orbit-two"/><div className="art-pin pin-one">L1</div><div className="art-pin pin-two">M</div><div className="art-pin pin-three">T</div><div className="wallet-card"><div className="wallet-head"><Logo/><span>WALLET DIGITAL</span></div><div className="wallet-chip">◉</div><div className="wallet-bottom"><span>TRANSPORTE LIMA</span><strong>Una tarjeta. Más ciudad.</strong></div></div><div className="art-label">RED DE TRANSPORTE <b>● EN LÍNEA</b></div></div>
    </section>
    <section className="ecosystem section-wrap" id="ecosistema"><div className="section-intro"><p className="eyebrow">UN ECOSISTEMA CONECTADO</p><h2>Más simple en cada etapa.</h2><p>SiRE articula el viaje de los pasajeros con la operación del transporte y la supervisión institucional.</p></div><div className="ecosystem-grid"><article><span>01</span><h3>Una experiencia de pago</h3><p>Una cuenta para gestionar el acceso al transporte público y consultar tus movimientos.</p></article><article><span>02</span><h3>Operación coordinada</h3><p>Herramientas para conductores y operadores, con información de servicio desde la API.</p></article><article><span>03</span><h3>Supervisión transparente</h3><p>Indicadores para ATU, con acceso controlado a través de autenticación y RLS.</p></article></div></section>
    <section className="downloads-section" id="descargas"><div className="section-wrap"><div className="section-intro"><p className="eyebrow">DESCARGAS OFICIALES</p><h2>Todo listo para tu siguiente viaje.</h2><p>Los enlaces se habilitan desde el entorno de despliegue una vez publicados los instaladores verificados.</p></div><div className="download-grid">{downloads.map(item=><DownloadCard item={item} key={item.title}/>)}</div>{configError&&<p className="config-note" role="status">{configError}</p>}</div></section>
    <footer className="site-footer"><Logo/><span>SiRE · Movilidad conectada para Lima Metropolitana</span><button onClick={()=>setLoginOpen(true)}>Acceso institucional</button></footer>
    {loginOpen&&supabase&&<SignIn onClose={()=>setLoginOpen(false)}/>}
    {loginOpen&&!supabase&&<div className="modal-backdrop" role="presentation" onClick={()=>setLoginOpen(false)}><div className="login-card" role="alertdialog" aria-modal="true"><button className="modal-close" onClick={()=>setLoginOpen(false)} aria-label="Cerrar">×</button><p className="eyebrow">CONFIGURACIÓN PENDIENTE</p><h2>Panel ATU</h2><p>{configError}</p><button className="button button-primary" onClick={()=>setLoginOpen(false)}>Entendido</button></div></div>}
  </main>;
}

