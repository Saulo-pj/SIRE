import { useEffect, useState } from 'react';
import { findValidation, getIncidents, registerIncident } from '../services/api.js';

const TYPES = ['Sin validación', 'Tarifa incorrecta', 'Tarjeta ajena', 'Otro'];

// Pensada para uso en celular: campos y botones grandes.
export default function Inspector() {
  const [q, setQ] = useState(''), [found, setFound] = useState(null), [type, setType] = useState(TYPES[0]), [note, setNote] = useState(''), [list, setList] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => { getIncidents().then(setList).catch(e => setError(e.message)); }, []);

  const search = async () => { try { setFound(await findValidation(q)); setError(''); } catch (e) { setError(e.message); } };
  async function report(plate) {
    try { await registerIncident({ type, note, plate: plate ?? '—', query: q }, 'inspector');
      setNote(''); setList(await getIncidents()); setError('');
    } catch (e) { setError(e.message); }
  }
  return (
    <div className="mx-auto grid max-w-md gap-4">
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <section className="rounded-xl bg-white p-4 shadow">
        <h2 className="mb-2 text-lg font-bold">Comprobar validación</h2>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="N.º de ticket u operación" className="w-full rounded-lg border p-3 text-lg" />
        <button onClick={search} className="mt-2 w-full rounded-lg bg-sire py-3 text-lg font-bold text-white">Consultar</button>
        {found && (found.length === 0
          ? <p className="mt-3 rounded bg-red-50 p-3 font-semibold text-red-700">No se encontró una validación.</p>
          : found.map((v) => (
            <div key={v.id} className={`mt-3 rounded p-3 ${v.status === 'APPROVED' ? 'bg-green-50' : 'bg-red-50'}`}>
              <p className="font-bold">{v.status === 'APPROVED' ? 'Validación válida' : 'Validación rechazada'}</p>
              <p className="text-sm">Bus {v.plate} · Ruta {v.route} · S/ {v.final.toFixed(2)} · {new Date(v.at).toLocaleTimeString()}</p>
              <p className="text-xs text-slate-500">Operación {v.operationNo} · Ticket {v.ticketNo}</p>
            </div>)))}
      </section>
      <section className="rounded-xl bg-white p-4 shadow">
        <h2 className="mb-2 text-lg font-bold">Registrar incidencia</h2>
        <select value={type} onChange={(e) => setType(e.target.value)} className="w-full rounded-lg border p-3">{TYPES.map((t) => <option key={t}>{t}</option>)}</select>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Detalle" className="mt-2 w-full rounded-lg border p-3" />
        <button onClick={() => report(found?.[0]?.plate)} className="mt-2 w-full rounded-lg bg-slate-800 py-3 font-bold text-white">Guardar incidencia</button>
        {list.map((i) => <p key={i.id} className="mt-2 border-t pt-2 text-sm"><b>{i.type}</b> · {i.plate} · {new Date(i.at).toLocaleTimeString()}<br />{i.note}</p>)}
      </section>
    </div>
  );
}
