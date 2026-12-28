import { useState, useEffect } from 'react';
import api from '../api/client';
import { useAuth } from '../hooks/useAuth';

const fmtDate = (d) => {
  if (!d) return '';
  try { return new Date(d).toLocaleDateString('fr-FR'); } catch { return d; }
};

const daysBetween = (a, b) => {
  try {
    const diff = new Date(b) - new Date(a);
    return Math.ceil(diff / 86400000) + 1;
  } catch { return '?'; }
};

const TYPE_COLOR = {
  'Conge Annuel':'badge-teal','Maladie':'badge-red','Formation':'badge-navy',
  'Conge Maternite':'badge-amber','Conge Paternite':'badge-amber',
  'Accident du Travail':'badge-red','Delegation Syndicale':'badge-gray',
  'Conge Sans Solde':'badge-gray',
};

function AbsenceModal({ onClose, onSaved }) {
  const [staffList, setStaffList] = useState([]);
  const [typesList, setTypesList] = useState([]);
  const [form, setForm] = useState({
    staff:'', absence_type:'', start_date:'', expected_end_date:'', is_planned:true
  });
  const [saving, setSaving] = useState(false);
  const [err, setErr]       = useState(null);

  useEffect(() => {
    api.get('/staff/?page_size=2000&is_active=true').then(r => setStaffList(r.data.results || r.data || []));
    api.get('/absence-types/').then(r => setTypesList(r.data.results || r.data || []));
  }, []);

  const set = (k,v) => setForm(f=>({...f,[k]:v}));

  const save = async () => {
    setSaving(true); setErr(null);
    try { const res = await api.post('/absences/', form); onSaved(res.data); }
    catch(e) { setErr(e.message); setSaving(false); }
  };

  return (
    <div className="modal-overlay" onClick={e=>e.target===e.currentTarget&&onClose()}>
      <div className="modal">
        <div className="modal-title">Déclarer une absence</div>
        {err && <div className="alert alert-error">{err}</div>}
        <div className="form-row">
          <label className="form-label">Soignant</label>
          <select value={form.staff} onChange={e=>set('staff',e.target.value)}>
            <option value="">— Sélectionner —</option>
            {staffList.map(s=>(
              <option key={s.id} value={s.id}>{s.first_name} {s.last_name}</option>
            ))}
          </select>
        </div>
        <div className="form-row">
          <label className="form-label">Type d'absence</label>
          <select value={form.absence_type} onChange={e=>set('absence_type',e.target.value)}>
            <option value="">— Sélectionner —</option>
            {typesList.map(t=>(
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:14}}>
          <div className="form-row">
            <label className="form-label">Date de début</label>
            <input type="date" value={form.start_date} onChange={e=>set('start_date',e.target.value)}/>
          </div>
          <div className="form-row">
            <label className="form-label">Fin prévisionnelle</label>
            <input type="date" value={form.expected_end_date} onChange={e=>set('expected_end_date',e.target.value)}/>
          </div>
        </div>
        <div className="form-row" style={{display:'flex',alignItems:'center',gap:10}}>
          <input type="checkbox" id="is_planned" checked={form.is_planned}
            onChange={e=>set('is_planned',e.target.checked)} style={{width:'auto'}}/>
          <label htmlFor="is_planned" style={{fontSize:13.5,cursor:'pointer'}}>Absence planifiée</label>
        </div>
        <div className="form-actions">
          <button className="btn btn-ghost" onClick={onClose}>Annuler</button>
          <button className="btn btn-primary" onClick={save} disabled={saving}>
            {saving ? 'Enregistrement…' : 'Déclarer'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AbsencePage() {
  const { isManager } = useAuth();
  const [modal, setModal]         = useState(false);
  const [staffFilter, setStaff]   = useState('');
  const [items, setItems]         = useState([]);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState(null);

  const [conflicts, setConflicts] = useState(null);   // { staff_name, list }
  const [releasing, setReleasing] = useState(false);

  const saved = (absence) => {
    setModal(false); load();
    setConflicts(absence.conflicts?.length
      ? { staff_name: absence.staff_name, list: absence.conflicts } : null);
  };

  const release = async () => {
    setReleasing(true);
    const left = [];
    for (const c of conflicts.list) {
      try { await api.delete(`/assignments/${c.assignment}/`); }
      catch (e) { left.push({ ...c, error: e.message }); }
    }
    setConflicts(left.length ? { ...conflicts, list: left } : null);
    setReleasing(false);
  };

  const load = () => {
    setLoading(true); setError(null);
    api.get('/absences/?page_size=1000')
      .then(r => { setItems(r.data.results || r.data || []); setLoading(false); })
      .catch(e => { setError(e.message); setLoading(false); });
  };

  useEffect(() => { load(); }, []);

  const filtered = items.filter(a =>
    !staffFilter || a.staff_name?.toLowerCase().includes(staffFilter.toLowerCase())
  );

  const today = new Date();
  const isActive = (a) => {
    try {
      const start = new Date(a.start_date);
      const end   = new Date(a.actual_end_date || a.expected_end_date);
      return start <= today && end >= today;
    } catch { return false; }
  };

  const active = filtered.filter(isActive);
  const others = filtered.filter(a => !isActive(a));

  const remove = async (id) => {
    if (!confirm('Supprimer cette absence ?')) return;
    try { await api.delete(`/absences/${id}/`); load(); }
    catch(e) { alert(e.message); }
  };

  const Row = ({ a }) => (
    <tr>
      <td style={{fontWeight:500}}>{a.staff_name}</td>
      <td>
        <span className={`badge ${TYPE_COLOR[a.absence_type_name]||'badge-gray'}`}>
          {a.absence_type_name}
        </span>
      </td>
      <td style={{fontSize:13}}>{fmtDate(a.start_date)}</td>
      <td style={{fontSize:13}}>{fmtDate(a.actual_end_date||a.expected_end_date)}</td>
      <td style={{fontSize:13,color:'#8a96a8'}}>{daysBetween(a.start_date, a.actual_end_date||a.expected_end_date)}j</td>
      <td>
        <span className={`badge ${a.is_planned?'badge-navy':'badge-amber'}`}>
          {a.is_planned?'Planifiée':'Imprévue'}
        </span>
      </td>
      <td style={{textAlign:'right'}}>
        {isManager && <button className="btn btn-danger btn-sm" onClick={()=>remove(a.id)}>Suppr.</button>}
      </td>
    </tr>
  );

  return (
    <div>
      {modal && <AbsenceModal onClose={()=>setModal(false)} onSaved={saved}/>}

      {conflicts && (
        <div className="alert alert-error" role="alert">
          <div style={{fontWeight:600}}>
            {conflicts.staff_name} est encore affecté(e) à {conflicts.list.length} garde(s) pendant cette absence :
          </div>
          <ul style={{paddingLeft:16,margin:'6px 0 10px',lineHeight:1.8}}>
            {conflicts.list.map(c => <li key={c.assignment}>{c.shift_info}{c.error && ` — ${c.error}`}</li>)}
          </ul>
          <button className="btn btn-danger btn-sm" onClick={release} disabled={releasing}>
            {releasing ? 'Retrait…' : 'Retirer de ces gardes'}
          </button>{' '}
          <button className="btn btn-ghost btn-sm" onClick={() => setConflicts(null)} disabled={releasing}>Garder ces affectations</button>
        </div>
      )}

      <div className="page-header" style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between'}}>
        <div>
          <div className="page-title">Absences</div>
          <div className="page-sub">
            <span className="badge badge-red" style={{marginRight:8}}>{active.length} en cours</span>
            {filtered.length} au total
          </div>
        </div>
        {isManager && <button className="btn btn-primary" onClick={()=>setModal(true)}>+ Déclarer une absence</button>}
      </div>

      <div className="card" style={{marginBottom:16}}>
        <input placeholder="Filtrer par soignant…" value={staffFilter} onChange={e=>setStaff(e.target.value)}/>
      </div>

      <div className="card" style={{padding:0}}>
        {loading ? (
          <div style={{padding:24}}>
            {[...Array(5)].map((_,i)=>(
              <div key={i} className="skeleton" style={{height:40,marginBottom:8,borderRadius:6}}/>
            ))}
          </div>
        ) : error ? (
          <div style={{padding:24}} className="alert alert-error">{error}</div>
        ) : (
          <table className="hp-table" style={{width:'100%'}}>
            <thead>
              <tr><th>Soignant</th><th>Type</th><th>Début</th><th>Fin</th><th>Durée</th><th>Nature</th><th></th></tr>
            </thead>
            <tbody>
              {active.length > 0 && (
                <>
                  <tr><td colSpan={7} style={{padding:'10px 14px 4px',fontSize:11,fontWeight:700,color:'#8a96a8',textTransform:'uppercase',letterSpacing:'.6px',borderTop:'1px solid #f0f3f7'}}>En cours ({active.length})</td></tr>
                  {active.map(a => <Row key={a.id} a={a}/>)}
                </>
              )}
              {others.length > 0 && (
                <>
                  <tr><td colSpan={7} style={{padding:'10px 14px 4px',fontSize:11,fontWeight:700,color:'#8a96a8',textTransform:'uppercase',letterSpacing:'.6px',borderTop:'1px solid #f0f3f7'}}>Historique ({others.length})</td></tr>
                  {others.map(a => <Row key={a.id} a={a}/>)}
                </>
              )}
              {filtered.length === 0 && (
                <tr><td colSpan={7} style={{padding:32,textAlign:'center',color:'#8a96a8'}}>Aucune absence trouvée</td></tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
