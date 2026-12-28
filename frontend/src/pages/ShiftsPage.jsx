import { useState, useEffect } from 'react';
import api from '../api/client';
import { useAuth } from '../hooks/useAuth';

const fmtDt = (dt) => {
  if (!dt) return '';
  try {
    const d = new Date(dt);
    return d.toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit'}) + ' ' +
           d.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
  } catch { return dt; }
};

function ShiftModal({ onClose, onSaved }) {
  const [units, setUnits]   = useState([]);
  const [types, setTypes]   = useState([]);
  const [certs, setCerts]   = useState([]);
  const [form, setForm]     = useState({
    care_unit:'', shift_type:'', start_datetime:'', end_datetime:'', min_staff:1, max_staff:'',
    required_certification_ids:[]
  });
  const [saving, setSaving] = useState(false);
  const [err, setErr]       = useState(null);

  useEffect(() => {
    api.get('/care-units/?page_size=100').then(r => setUnits(r.data.results || r.data || []));
    api.get('/certifications/').then(r => setCerts(r.data.results || r.data || []));
    api.get('/shift-types/').then(r => setTypes(r.data.results || r.data || []));
  }, []);

  const set = (k,v) => setForm(f=>({...f,[k]:v}));

  const toggleCert = (id) => setForm(f => ({
    ...f,
    required_certification_ids: f.required_certification_ids.includes(id)
      ? f.required_certification_ids.filter(c => c !== id)
      : [...f.required_certification_ids, id],
  }));

  const save = async () => {
    setSaving(true); setErr(null);
    try { await api.post('/shifts/', { ...form, max_staff: form.max_staff || null }); onSaved(); }
    catch(e) { setErr(e.message); setSaving(false); }
  };

  return (
    <div className="modal-overlay" onClick={e => e.target===e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-title">Nouveau poste de garde</div>
        {err && <div className="alert alert-error">{err}</div>}
        <div className="form-row">
          <label className="form-label">Unité de soins</label>
          <select value={form.care_unit} onChange={e=>set('care_unit',e.target.value)}>
            <option value="">— Sélectionner —</option>
            {units.map(u=>(
              <option key={u.id} value={u.id}>{u.service_name} › {u.name}</option>
            ))}
          </select>
        </div>
        <div className="form-row">
          <label className="form-label">Type de garde</label>
          <select value={form.shift_type} onChange={e=>set('shift_type',e.target.value)}>
            <option value="">— Sélectionner —</option>
            {types.map(t=>(
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:14}}>
          <div className="form-row">
            <label className="form-label">Début</label>
            <input type="datetime-local" value={form.start_datetime} onChange={e=>set('start_datetime',e.target.value)}/>
          </div>
          <div className="form-row">
            <label className="form-label">Fin</label>
            <input type="datetime-local" value={form.end_datetime} onChange={e=>set('end_datetime',e.target.value)}/>
          </div>
          <div className="form-row">
            <label className="form-label">Min. soignants</label>
            <input type="number" min={1} value={form.min_staff} onChange={e=>set('min_staff',e.target.value)}/>
          </div>
          <div className="form-row">
            <label className="form-label">Max. soignants</label>
            <input type="number" min={1} value={form.max_staff} onChange={e=>set('max_staff',e.target.value)} placeholder="illimité"/>
          </div>
        </div>
        <fieldset style={{border:0,marginBottom:14}}>
          <legend className="form-label">Certifications exigées</legend>
          {certs.map(c => (
            <label key={c.id} style={{display:'flex',gap:8,alignItems:'center',fontSize:13.5,padding:'3px 0',cursor:'pointer'}}>
              <input type="checkbox" style={{width:'auto'}}
                checked={form.required_certification_ids.includes(c.id)} onChange={() => toggleCert(c.id)}/>
              {c.name}
            </label>
          ))}
        </fieldset>
        <div className="form-actions">
          <button className="btn btn-ghost" onClick={onClose}>Annuler</button>
          <button className="btn btn-primary" onClick={save} disabled={saving}>
            {saving ? 'Création…' : 'Créer la garde'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function ShiftsPage() {
  const { isManager } = useAuth();
  const [modal, setModal]       = useState(false);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate]     = useState('');
  const [service, setService]   = useState('');
  const [items, setItems]       = useState([]);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState(null);

  const load = () => {
    setLoading(true); setError(null);
    const params = new URLSearchParams({ page_size: 500 });
    if (fromDate) params.append('from_date', fromDate);
    if (toDate)   params.append('to_date', toDate);
    if (service)  params.append('service', service);
    api.get(`/shifts/?${params}`)
      .then(r => { setItems(r.data.results || r.data || []); setLoading(false); })
      .catch(e => { setError(e.message); setLoading(false); });
  };

  useEffect(() => { load(); }, [fromDate, toDate, service]);

  const remove = async (id) => {
    if (!confirm('Supprimer ce poste de garde ?')) return;
    try { await api.delete(`/shifts/${id}/`); load(); }
    catch(e) { alert(e.message); }
  };

  return (
    <div>
      {modal && <ShiftModal onClose={()=>setModal(false)} onSaved={()=>{setModal(false);load();}}/>}

      <div className="page-header" style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between'}}>
        <div>
          <div className="page-title">Postes de garde</div>
          <div className="page-sub">{items.length} gardes</div>
        </div>
        {isManager && <button className="btn btn-primary" onClick={()=>setModal(true)}>+ Nouvelle garde</button>}
      </div>

      <div className="card" style={{marginBottom:16}}>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 2fr',gap:12}}>
          <div>
            <label className="form-label">Du</label>
            <input type="date" value={fromDate} onChange={e=>setFromDate(e.target.value)}/>
          </div>
          <div>
            <label className="form-label">Au</label>
            <input type="date" value={toDate} onChange={e=>setToDate(e.target.value)}/>
          </div>
          <div>
            <label className="form-label">Service</label>
            <input value={service} onChange={e=>setService(e.target.value)} placeholder="Filtrer par service…"/>
          </div>
        </div>
      </div>

      <div className="card" style={{padding:0}}>
        {loading ? (
          <div style={{padding:24}}>
            {[...Array(6)].map((_,i)=>(
              <div key={i} className="skeleton" style={{height:48,marginBottom:8,borderRadius:6}}/>
            ))}
          </div>
        ) : error ? (
          <div style={{padding:24}} className="alert alert-error">{error}</div>
        ) : items.length === 0 ? (
          <div style={{padding:32,textAlign:'center',color:'#8a96a8'}}>Aucune garde trouvée</div>
        ) : (
          <table className="hp-table">
            <thead>
              <tr><th>Service › Unité</th><th>Type</th><th>Début</th><th>Fin</th><th>Effectif</th><th></th></tr>
            </thead>
            <tbody>
              {items.map(s => {
                const covered = s.assigned_count >= s.min_staff;
                return (
                  <tr key={s.id}>
                    <td>
                      <div style={{fontWeight:500}}>{s.service_name}</div>
                      <div style={{fontSize:12,color:'#8a96a8'}}>{s.care_unit_name}</div>
                    </td>
                    <td>
                      <span className={`badge ${s.is_night?'badge-night':s.is_weekend?'badge-amber':'badge-gray'}`}>
                        {s.shift_type_name}
                      </span>
                      {s.required_certifications?.length > 0 && (
                        <div style={{fontSize:12,color:'#8a96a8',marginTop:4}}>
                          ★ {s.required_certifications.map(c => c.certification_name).join(', ')}
                        </div>
                      )}
                    </td>
                    <td style={{fontSize:13}}>{fmtDt(s.start_datetime)}</td>
                    <td style={{fontSize:13}}>{fmtDt(s.end_datetime)}</td>
                    <td>
                      <span className={`badge ${covered?'badge-teal':'badge-red'}`}>
                        {s.assigned_count}/{s.min_staff}
                      </span>
                    </td>
                    <td style={{textAlign:'right'}}>
                      {isManager && <button className="btn btn-danger btn-sm" onClick={()=>remove(s.id)}>Suppr.</button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
