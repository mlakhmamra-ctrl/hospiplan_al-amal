import { useState } from 'react';
import api from '../api/client';

export default function PlanningPage() {
  const [dates, setDates] = useState({ start: '', end: '' });
  const [loading, setLoading] = useState(false);
  const [result, setResult]   = useState(null);
  const [saving, setSaving]   = useState(false);
  const [message, setMessage] = useState(null);
  const [rejected, setRejected] = useState([]);

  const generate = async () => {
    if (!dates.start || !dates.end) {
      alert("Sélectionnez les dates de début et de fin."); return;
    }
    setLoading(true); setMessage(null); setRejected([]);
    try {
      const res = await api.post('/plannings/generate/', {
        start_date: dates.start,
        end_date:   dates.end
      });
      setResult(res.data);
    } catch(e) {
      alert(e.message);
    } finally { setLoading(false); }
  };

  const save = async () => {
    if (!result || !result.preview.length) return;
    setSaving(true);
    try {
      const res = await api.post('/plannings/save/', {
        assignments: result.preview
      });
      setMessage(res.data.message);
      setRejected(res.data.rejected || []);
      setResult(null);
    } catch(e) {
      alert(e.message);
    } finally { setSaving(false); }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <div className="page-title">Auto-planning</div>
          <div className="page-sub">Génération optimisée par algorithme génétique</div>
        </div>
      </div>

      <div className="card" style={{marginBottom:24}}>
        <div style={{fontSize:14,fontWeight:600,marginBottom:16}}>Période à planifier</div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:16,alignItems:'flex-end'}}>
          <div>
            <label className="form-label">Date de début</label>
            <input type="date" value={dates.start} onChange={e=>setDates({...dates,start:e.target.value})}/>
          </div>
          <div>
            <label className="form-label">Date de fin</label>
            <input type="date" value={dates.end} onChange={e=>setDates({...dates,end:e.target.value})}/>
          </div>
          <button className="btn btn-primary" onClick={generate} disabled={loading}>
            {loading ? 'Optimisation en cours…' : 'Générer le planning'}
          </button>
        </div>
      </div>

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
          <div style={{padding:'16px 24px',borderBottom:'1px solid #f0f3f7',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
            <div>
              <div style={{fontSize:14,fontWeight:600}}>Proposition de planning</div>
              <div style={{fontSize:12,color:'#8a96a8'}}>Fitness Score: <b style={{color:'#2c3e50'}}>{result.score}</b> (plus bas est meilleur)</div>
              {result.unfilled_count > 0 && (
                <div style={{fontSize:12,color:'#e24b4a',marginTop:4}}>
                  {result.unfilled_count} poste(s) non pourvu(s) sans enfreindre une contrainte. Relancez la génération ou ajoutez du personnel.
                </div>
              )}
            </div>
            <button className="btn btn-teal" onClick={save} disabled={saving}>
              {saving ? 'Enregistrement…' : `Valider et Enregistrer ${result.assignments_count} affectations`}
            </button>
          </div>
          
          <table className="hp-table">
            <thead>
              <tr><th>Soignant</th><th>Garde</th></tr>
            </thead>
            <tbody>
              {result.preview.map((a,i) => (
                <tr key={i}>
                  <td style={{fontWeight:500}}>{a.staff_name}</td>
                  <td style={{fontSize:13}}>{a.shift_info}</td>
                </tr>
              ))}
              {result.preview.length === 0 && (
                <tr><td colSpan="2" style={{textAlign:'center',padding:32,color:'#8a96a8'}}>Aucune garde à remplir sur cette période</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {!result && !loading && !message && (
        <div style={{textAlign:'center',padding:64,background:'#f8fafc',borderRadius:12,border:'2px dashed #e2e8f0',color:'#94a3b8'}}>
          <div style={{fontSize:32,marginBottom:12}}>🧬</div>
          <div>L'algorithme génétique va simuler 50 générations de plannings<br/>pour trouver la répartition la plus équitable.</div>
        </div>
      )}
    </div>
  );
}
