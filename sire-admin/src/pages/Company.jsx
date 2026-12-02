import { useEffect, useState } from 'react';
import TigrilloMap from './TigrilloMap.jsx';
import { COMPANIES, ROLES, getFleet, getSettlement, getValidations } from '../services/api.js';

export default function Company() {
  const cid = ROLES.empresa.companyId;
  const [rows, setRows] = useState([]), [settle, setSettle] = useState(null), [fleet, setFleet] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true, busy = false;
    const load = async () => {
      if (busy) return; busy = true;
      try { const [rows, settlements, fleet] = await Promise.all([getValidations({ companyId: cid }), getSettlement(cid), getFleet()]); if (active) { setRows(rows); setSettle(settlements[0]); setFleet(fleet); setError(''); } }
      catch (e) { if (active) setError(e.message); } finally { busy = false; }
    };
    load(); const timer = setInterval(load, 2000); return () => { active = false; clearInterval(timer); };
  }, [cid]);
  return (
    <div className="grid gap-4">
      <TigrilloMap />
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <div className="grid gap-4 sm:grid-cols-3">
        {[['Recaudo liquidable', `S/ ${settle?.total.toFixed(2) ?? '0.00'}`], ['Validaciones aprobadas', settle?.count ?? 0], ['Vehículos', fleet.length]].map(([k, v]) => (
          <div key={k} className="rounded-xl bg-white p-4 shadow"><p className="text-sm text-slate-500">{k}</p><p className="text-3xl font-black text-sire">{v}</p></div>))}
      </div>
      <section className="rounded-xl bg-white p-4 shadow">
        <h2 className="mb-2 text-lg font-bold">Flota · {COMPANIES[cid]}</h2>
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="text-left text-slate-500"><tr><th>Bus</th><th>Ruta</th><th>Conductor</th><th>Paradero actual</th><th>Estado</th></tr></thead><tbody>{fleet.map((v) => <tr key={v.vehicle} className="border-t"><td className="py-2 font-semibold">{v.vehicle}</td><td>Ruta {v.route}</td><td>{v.driver || 'Sin conductor asignado'}</td><td>{v.status === 'EN_RUTA' ? v.stops[v.currentStop]?.name : 'Aún no inicia'}</td><td className="text-right">{v.status === 'EN_RUTA' ? `En ruta · ${v.currentTime}` : 'Programado'}</td></tr>)}</tbody></table></div>
      </section>
      <section className="overflow-x-auto rounded-xl bg-white p-4 shadow">
        <h2 className="mb-2 text-lg font-bold">Operaciones recientes</h2>
        <table className="w-full text-sm"><thead className="text-left text-slate-500"><tr><th>Hora</th><th>Bus</th><th>Perfil</th><th>Base</th><th>Cobrado</th><th>Estado</th></tr></thead>
          <tbody>{rows.slice(0, 12).map((v) => <tr key={v.id} className="border-t"><td className="py-1">{new Date(v.at).toLocaleTimeString()}</td><td>{v.plate}</td><td className="capitalize">{v.fareType}</td><td>S/ {v.base.toFixed(2)}</td><td>S/ {v.final.toFixed(2)}</td>
            <td className={v.status === 'APPROVED' ? 'text-sire' : 'text-red-600'}>{v.status === 'APPROVED' ? 'Aprobada' : 'Rechazada'}</td></tr>)}</tbody></table>
      </section>
    </div>
  );
}
