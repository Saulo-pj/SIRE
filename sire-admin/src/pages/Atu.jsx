import { useEffect, useState } from 'react';
import { COMPANIES, getAudit, getSettlement, getTariffs, updateTariffs } from '../services/api.js';

export default function Atu() {
  const [t, setT] = useState(null), [reason, setReason] = useState(''), [msg, setMsg] = useState(''), [audit, setAudit] = useState([]), [settle, setSettle] = useState([]);
  const load = async () => { try { const [tariffs, audit, settlement] = await Promise.all([getTariffs(), getAudit(), getSettlement()]); setT(tariffs); setAudit(audit); setSettle(settlement); } catch (e) { setMsg(e.message); } };
  useEffect(() => { load(); }, []);
  if (!t) return <p role="alert">{msg || 'Cargando tarifas…'} <button onClick={load}>Reintentar</button></p>;

  const setCatalog = (i, val) => setT({ ...t, catalog: t.catalog.map((c, j) => (j === i ? +val : c)) });
  async function save() {
    try { await updateTariffs(t, { reason, role: 'atu' }); setMsg('Cambios guardados y auditados.'); setReason(''); load(); }
    catch (e) { setMsg(e.message); }
  }
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="rounded-xl bg-white p-4 shadow">
          <div className="card-kicker">CONFIGURACIÓN / 01</div><h2 className="mb-3 text-lg font-bold">Catálogo tarifario</h2>
        <div className="grid grid-cols-3 gap-2">
          {t.catalog.map((c, i) => <label key={i} className="text-xs text-slate-500">Tarifa {i + 1}
            <input type="number" step="0.5" min="0" value={c} onChange={(e) => setCatalog(i, e.target.value)} className="w-full rounded border p-2 text-base text-black" /></label>)}
        </div>
        <h3 className="mb-2 mt-4 font-semibold">Descuento por perfil</h3>
        {Object.entries(t.profiles).map(([k, v]) => (
          <label key={k} className="mb-2 flex items-center justify-between text-sm capitalize">{k}
            <span><input type="number" min="0" max="100" value={v * 100} onChange={(e) => setT({ ...t, profiles: { ...t.profiles, [k]: +e.target.value / 100 } })} className="w-20 rounded border p-1 text-right" /> %</span></label>
        ))}
        <h3 className="mb-2 mt-4 font-semibold">Transbordo</h3>
        <div className="flex gap-3 text-sm">
          <label>Ventana (min)<input type="number" value={t.transferWindowMin} onChange={(e) => setT({ ...t, transferWindowMin: +e.target.value })} className="ml-2 w-20 rounded border p-1" /></label>
          <label>Descuento S/<input type="number" step="0.1" value={t.transferDiscount} onChange={(e) => setT({ ...t, transferDiscount: +e.target.value })} className="ml-2 w-20 rounded border p-1" /></label>
        </div>
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motivo del cambio (obligatorio)" className="mt-4 w-full rounded border p-2 text-sm" />
        <button onClick={save} className="mt-2 rounded-lg bg-sire px-4 py-2 font-semibold text-white">Guardar cambios</button>
        {msg && <p className="mt-2 text-sm text-slate-600">{msg}</p>}
      </section>

      <div className="grid content-start gap-4">
        <section className="rounded-xl bg-white p-4 shadow">
          <div className="card-kicker">RECAUDO / EN VIVO</div><h2 className="mb-3 text-lg font-bold">Recaudo por empresa</h2>
          <button className="mb-2 text-sm underline" onClick={async () => { try { setSettle(await getSettlement()); setAudit(await getAudit()); } catch (e) { setMsg(e.message); } }}>Actualizar recaudo y auditoría</button>
          <table className="w-full text-sm"><thead className="text-left text-slate-500"><tr><th>Empresa</th><th>Validaciones</th><th className="text-right">Total</th></tr></thead>
            <tbody>{settle.map((s) => <tr key={s.companyId} className="border-t"><td className="py-1">{COMPANIES[s.companyId]}</td><td>{s.count}</td><td className="text-right">S/ {s.total.toFixed(2)}</td></tr>)}</tbody></table>
          {settle.length === 0 && <div className="admin-empty"><span>↗</span><b>Aquí comienza el próximo viaje</b><p>Las liquidaciones aparecerán con el primer pago aprobado.</p></div>}
        </section>
        <section className="rounded-xl bg-white p-4 shadow">
          <h2 className="mb-2 text-lg font-bold">Auditoría de cambios</h2>
          {audit.length === 0 ? <p className="text-sm text-slate-500">Sin cambios registrados.</p> : audit.map((a, i) => (
            <div key={i} className="border-t py-2 text-sm"><b>{a.user}</b> ({a.role}) · {new Date(a.at).toLocaleString()}<br /><span className="text-slate-600">{a.reason}</span></div>))}
        </section>
      </div>
    </div>
  );
}
