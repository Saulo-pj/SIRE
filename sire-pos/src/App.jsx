import {useEffect,useState} from 'react';
import AuthShell from '../../shared/web/AuthShell.jsx';
import DesktopPOS from './DesktopPOS.jsx';
export default function App(){
 const [config,setConfig]=useState(null),[error,setError]=useState('');
 useEffect(()=>{let active=true;fetch('/api/client-config').then(async r=>{if(!r.ok)throw new Error('No se pudo verificar la configuración del servidor.');return r.json();}).then(c=>{if(active)setConfig(c);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[]);
 if(!config)return <main className="pos-shell"><section className="pos-pretrip"><h1>{error?'No se pudo conectar con SiRE':'Verificando acceso…'}</h1>{error&&<button onClick={()=>location.reload()}>Reintentar</button>}</section></main>;
 if(config.demoAccess)return <DesktopPOS demoAccess/>;
 return <AuthShell client="pos">{auth=><DesktopPOS {...auth} demoAccess={false}/>}</AuthShell>;
}
