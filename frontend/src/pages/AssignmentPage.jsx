import { useState, useEffect } from 'react';
import api from '../api/client';
import MoreRows from '../components/MoreRows';
import { dateTime } from '../lib/dates';
import { useAuth } from '../hooks/useAuth';
import Person from '../components/Person';

function AssignmentForm({ onSaved }) {
  const [staffList, setStaffList]   = useState([]);
  const [shiftsList, setShiftsList] = useState([]);
  const [staffId, setStaffId]       = useState('');
  const [shiftId, setShiftId]       = useState('');
  const [saving, setSaving]         = useState(false);
  const [result, setResult]         = useState(null);

  useEffect(() => {
    api.get('/staff/?page_size=2000&is_active=true')
      .then(r => setStaffList(r.data.results || r.data || []));
    api.get('/shifts/?page_size=500')
      .then(r => setShiftsList(r.data.results || r.data || []));
  }, []);

  const selectedShift = shiftsList.find(s => String(s.id) === String(shiftId));
  const selectedStaff = staffList.find(s => String(s.id) === String(staffId));

  const submit = async () => {
    if (!staffId || !shiftId) {
      setResult({ ok:false, message:'Sélectionnez un soignant et une garde.' });
      return;
    }
    setSaving(true); setResult(null);
    try {
      await api.post('/assignments/', { staff: parseInt(staffId), shift: parseInt(shiftId) });
      setResult({ ok:true, message:'Affectation créée avec succès !' });
      setStaffId(''); setShiftId('');
      onSaved();
    } catch(e) {
      setResult({ ok:false, message: e.message, violations: e.raw?.violations });
    } finally { setSaving(false); }
  };

  return (
    <div className="card">
      <div style={{fontSize:15,fontWeight:600,marginBottom:20}}>Créer une affectation</div>
      {result && (
        <div className={`alert ${result.ok ? 'alert-success' : 'alert-error'}`}>
          <div style={{fontWeight:600,marginBottom:result.violations?.length?8:0}}>
            {result.ok ? '✓ ' : '✕ '}{result.message}
          </div>
          {result.violations?.length > 0 && (
            <ul style={{paddingLeft:16,marginTop:6,lineHeight:1.8}}>
              {result.violations.map((v,i) => <li key={i}>{v}</li>)}
            </ul>
          )}
        </div>
      )}
      <div className="grid-form" style={{'--cols':'1fr 1fr',marginBottom:16}}>
        <div>
          <label className="form-label">Soignant</label>
          <select value={staffId} onChange={e=>{setStaffId(e.target.value);setResult(null);}}>
            <option value="">— Sélectionner —</option>
            {staffList.map(s=>(
              <option key={s.id} value={s.id}>
                {s.first_name} {s.last_name} ({(s.roles||[]).join(', ')})
              </option>
            ))}
          </select>
          {selectedStaff && (
            <div style={{marginTop:8,padding:'8px 12px',background:'var(--paper)',borderRadius:6,fontSize:12,color:'var(--muted)'}}>
              <div><b>Service :</b> {selectedStaff.service || 'N/A'}</div>
              <div><b>Contrat :</b> {selectedStaff.active_contract?.type || 'N/A'} ({selectedStaff.active_contract?.workload_percent}%)</div>
            </div>
          )}
        </div>
        <div>
          <label className="form-label">Poste de garde</label>
          <select value={shiftId} onChange={e=>{setShiftId(e.target.value);setResult(null);}}>
            <option value="">— Sélectionner —</option>
            {shiftsList.map(s=>(
              <option key={s.id} value={s.id}>
                {s.service_name} › {dateTime(s.start_datetime)} ({s.shift_type_name})
              </option>
            ))}
          </select>
          {selectedShift && (
            <div style={{marginTop:8,padding:'8px 12px',background:'var(--paper)',borderRadius:6,fontSize:12,color:'var(--muted)'}}>
              <div><b>Unité :</b> {selectedShift.care_unit_name}</div>
              <div><b>Créneau :</b> {dateTime(selectedShift.start_datetime)} → {dateTime(selectedShift.end_datetime)}</div>
              <div><b>Effectif :</b> {selectedShift.assigned_count}/{selectedShift.min_staff} min.</div>
              {selectedShift.required_certifications?.length > 0 && (
                <div><b>Certifs :</b> {selectedShift.required_certifications.map(c=>c.certification_name).join(', ')}</div>
              )}
            </div>
          )}
        </div>
      </div>
      <button className="btn btn-primary" onClick={submit} disabled={saving}>
        {saving ? 'Vérification…' : 'Affecter le soignant'}
      </button>
    </div>
  );
}

export default function AssignmentPage() {
  const [limit, setLimit] = useState(50);
  const { isManager } = useAuth();
  const [items, setItems]   = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const [tick, setTick]     = useState(0);

  const load = () => {
    setLoading(true); setError(null);
    api.get('/assignments/?page_size=500')
      .then(r => { setItems(r.data.results || r.data || []); setLoading(false); })
      .catch(e => { setError(e.message); setLoading(false); });
  };

  useEffect(() => { load(); }, [tick]);

  const remove = async (id) => {
    if (!confirm('Supprimer cette affectation ?')) return;
    try { await api.delete(`/assignments/${id}/`); load(); }
    catch(e) { alert(e.message); }
  };

  return (
    <div>
      <div className="page-header">
        <div className="page-title">Affectations</div>
        <div className="page-sub">9 contraintes dures vérifiées — refus retourne HTTP 409</div>
      </div>

      {isManager && <AssignmentForm onSaved={() => setTick(t=>t+1)} />}

      <div className="card" style={{marginTop:20,padding:0}}>
        <div style={{padding:'16px 24px',borderBottom:'1px solid var(--line)',fontSize:13,fontWeight:600,color:'var(--muted)'}}>
          Affectations enregistrées ({items.length})
        </div>
        {loading ? (
          <div style={{padding:24}}>
            {[...Array(4)].map((_,i)=>(
              <div key={i} className="skeleton" style={{height:44,marginBottom:8,borderRadius:6}}/>
            ))}
          </div>
        ) : error ? (
          <div style={{padding:24}} className="alert alert-error">{error}</div>
        ) : items.length === 0 ? (
          <div style={{padding:32,textAlign:'center',color:'var(--muted)'}}>Aucune affectation</div>
        ) : (
          <><table className="hp-table">
            <thead>
              <tr><th>Soignant</th><th>Service › Unité</th><th>Type</th><th>Créneau</th><th></th></tr>
            </thead>
            <tbody>
              {items.slice(0, limit).map(a => (
                <tr key={a.id}>
                  <td data-label="Soignant"><Person name={a.staff_name}/></td>
                  <td data-label="Unité">
                    <div>{a.shift_info?.service}</div>
                    <div style={{fontSize:12,color:'var(--muted)'}}>{a.shift_info?.care_unit}</div>
                  </td>
                  <td data-label="Type"><span className="badge badge-gray">{a.shift_info?.type}</span></td>
                  <td data-label="Créneau" style={{fontSize:13}}>
                    {a.shift_info ? `${dateTime(a.shift_info.start)} → ${dateTime(a.shift_info.end)}` : '—'}
                  </td>
                  <td style={{textAlign:'right'}}>
                    {isManager && <button className="btn btn-danger btn-sm" onClick={()=>remove(a.id)}>Retirer</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
<MoreRows total={items.length} shown={limit} onMore={() => setLimit(l => l + 100)}/></>
        )}
      </div>
    </div>
  );
}
