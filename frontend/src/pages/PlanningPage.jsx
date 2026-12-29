import { useState } from 'react';
import { planningApi } from '../api/endpoints';
import Person from '../components/Person';
import { useAuth } from '../hooks/useAuth';

export default function PlanningPage() {
  const [dates, setDates] = useState({ start: '', end: '' });
  const [loading, setLoading] = useState(false);
  const [result, setResult]   = useState(null);
  const [saving, setSaving]   = useState(false);
  const [message, setMessage] = useState(null);
  const [rejected, setRejected] = useState([]);
  const [error, setError] = useState(null);
  const { managed } = useAuth();

  const generate = async (e) => {
    e.preventDefault();
    setLoading(true); setMessage(null); setRejected([]); setError(null);
    try {
      const res = await planningApi.generate({ start_date: dates.start, end_date: dates.end });
      setResult(res.data);
    } catch (err) {
      setError(err.message);
    } finally { setLoading(false); }
  };

  const save = async () => {
    if (!result || !result.preview.length) return;
    setSaving(true); setError(null);
    try {
      const res = await planningApi.save(result.preview);
      setMessage(res.data.message);
      setRejected(res.data.rejected || []);
      setResult(null);
    } catch (err) {
      setError(err.message);
    } finally { setSaving(false); }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <div className="page-title">Auto-planning</div>
          <div className="page-sub">Propose des soignants pour les gardes à couvrir{managed.length > 0 && ` : ${managed.join(', ')}`}</div>
        </div>
      </div>

      <div className="card" style={{marginBottom:24}}>
        <div style={{fontSize:14,fontWeight:600,marginBottom:16}}>Période à planifier</div>
        <form className="grid-form" style={{'--cols':'1fr 1fr 1fr'}} onSubmit={generate}>
          <div>
            <label className="form-label" htmlFor="pl-start">Date de début</label>
            <input id="pl-start" required type="date" value={dates.start} onChange={e=>setDates({...dates,start:e.target.value})}/>
          </div>
          <div>
            <label className="form-label" htmlFor="pl-end">Date de fin</label>
            <input id="pl-end" required min={dates.start} type="date" value={dates.end} onChange={e=>setDates({...dates,end:e.target.value})}/>
          </div>
          <button className="btn btn-primary" disabled={loading}>
            {loading ? 'Optimisation en cours…' : 'Générer le planning'}
          </button>
        </form>
      </div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {message && <div className="alert alert-success" style={{marginBottom:20}}>{message}</div>}

      {rejected.length > 0 && (
        <div className="alert alert-error" style={{marginBottom:20}}>
          <div style={{fontWeight:600}}>Affectations refusées</div>
          <ul style={{paddingLeft:16,marginTop:6,lineHeight:1.8}}>
            {rejected.map((r,i) => (
              <li key={i}>
                {r.staff_name || `Soignant ${r.staff_id ?? '?'}`} — {r.shift_info || `garde ${r.shift_id ?? '?'}`} : {r.reasons.join(' ')}
              </li>
            ))}
          </ul>
        </div>
      )}

      {result && (
        <div className="card" style={{padding:0}}>
          <div style={{padding:'16px 24px',borderBottom:'1px solid var(--line)',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
            <div>
              <div style={{fontSize:14,fontWeight:600}}>Proposition de planning</div>
              <div style={{fontSize:12,color:'var(--muted)'}}>Score de qualité : <b style={{color:'var(--ink)'}}>{result.score}</b> (plus bas est meilleur)</div>
              {result.unfilled_count > 0 && (
                <div style={{fontSize:12,color:'var(--bad)',marginTop:4}}>
                  {result.unfilled_count} poste(s) non pourvu(s) sans enfreindre une contrainte. Relancez la génération ou ajoutez du personnel.
                </div>
              )}
            </div>
            <button className="btn btn-teal" onClick={save} disabled={saving}>
              {saving ? 'Enregistrement…' : `Enregistrer ${result.assignments_count} affectation(s)`}
            </button>
          </div>
          
          <table className="hp-table">
            <thead>
              <tr><th>Soignant</th><th>Garde</th></tr>
            </thead>
            <tbody>
              {result.preview.map((a,i) => (
                <tr key={i}>
                  <td data-label="Soignant"><Person name={a.staff_name}/></td>
                  <td data-label="Garde" style={{fontSize:13}}>{a.shift_info}</td>
                </tr>
              ))}
              {result.preview.length === 0 && (
                <tr><td colSpan="2" style={{textAlign:'center',padding:32,color:'var(--muted)'}}>Aucune garde à remplir sur cette période</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
