import { useState, useEffect } from 'react';
import api from '../api/client';
import MoreRows from '../components/MoreRows';
import { useAuth } from '../hooks/useAuth';
import { useSearchParams } from 'react-router-dom';
import Person from '../components/Person';
import TeamToggle from '../components/TeamToggle';
import { useTeam } from '../hooks/useTeam';

const ROLE_COLOR = {
  'Medecin':'badge-teal','IDE':'badge-navy','Aide-Soignant':'badge-amber',
  'Sage-Femme':'badge-teal','Cadre de Sante':'badge-navy','Formateur':'badge-gray',
};

function StaffModal({ staff, onClose, onSaved }) {
  const [roles, setRoles]         = useState([]);
  const [services, setServices]   = useState([]);
  const [contracts, setContracts] = useState([]);

  const [form, setForm] = useState(staff ? {
    first_name: staff.first_name, last_name: staff.last_name,
    email: staff.email, phone: staff.phone || '',
    hire_date: staff.hire_date, is_active: staff.is_active
  } : {
    first_name:'', last_name:'', email:'', phone:'',
    hire_date:'', is_active:true,
    role_id:'', service_id:'', contract_type_id:'', workload_percent:100
  });

  const [saving, setSaving] = useState(false);
  const [err, setErr]       = useState(null);

  useEffect(() => {
    api.get('/roles/').then(r => setRoles(r.data.results || r.data || []));
    api.get('/services/').then(r => setServices(r.data.results || r.data || []));
    api.get('/contract-types/').then(r => setContracts(r.data.results || r.data || []));
  }, []);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const save = async () => {
    if (!form.first_name || !form.last_name || !form.email || !form.hire_date) {
      setErr('Prénom, nom, email et date d\'embauche sont obligatoires.'); return;
    }
    setSaving(true); setErr(null);
    try {
      let staffObj;
      if (staff?.id) {
        const res = await api.patch(`/staff/${staff.id}/`, {
          first_name: form.first_name, last_name: form.last_name,
          email: form.email, phone: form.phone,
          hire_date: form.hire_date, is_active: form.is_active
        });
        staffObj = res.data;
      } else {
        const res = await api.post('/staff/', {
          first_name: form.first_name, last_name: form.last_name,
          email: form.email, phone: form.phone,
          hire_date: form.hire_date, is_active: form.is_active
        });
        staffObj = res.data;
        const sid = staffObj.id;
        const failed = [];

        // Créer le rôle
        if (form.role_id) {
          await api.post('/staff-roles/', { staff: sid, role: parseInt(form.role_id) })
            .catch(() => failed.push('le rôle'));
        }
        // Créer le contrat
        if (form.contract_type_id) {
          await api.post('/contracts/', {
            staff: sid,
            contract_type: parseInt(form.contract_type_id),
            start_date: form.hire_date,
            workload_percent: parseInt(form.workload_percent) || 100
          }).catch(() => failed.push('le contrat'));
        }
        // Créer l'affectation au service
        if (form.service_id) {
          await api.post('/service-assignments/', {
            staff: sid,
            service: parseInt(form.service_id),
            start_date: form.hire_date
          }).catch(() => failed.push('le service'));
        }
        if (failed.length) {
          alert(`Soignant créé, mais impossible d'enregistrer : ${failed.join(', ')}.`);
        }
      }
      onSaved();
    } catch(e) {
      setErr(e.message || 'Erreur');
      setSaving(false);
    }
  };

  const isNew = !staff?.id;

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-title">{isNew ? 'Nouveau soignant' : 'Modifier le soignant'}</div>
        {err && <div className="alert alert-error">{err}</div>}

        <div className="grid-form" style={{'--cols':'1fr 1fr'}}>
          <div className="form-row">
            <label className="form-label">Prénom *</label>
            <input value={form.first_name} onChange={e=>set('first_name',e.target.value)} placeholder="Prénom"/>
          </div>
          <div className="form-row">
            <label className="form-label">Nom *</label>
            <input value={form.last_name} onChange={e=>set('last_name',e.target.value)} placeholder="Nom"/>
          </div>
        </div>

        <div className="form-row">
          <label className="form-label">Email *</label>
          <input type="email" value={form.email} onChange={e=>set('email',e.target.value)} placeholder="email@hospi.ma"/>
        </div>

        <div className="grid-form" style={{'--cols':'1fr 1fr'}}>
          <div className="form-row">
            <label className="form-label">Téléphone</label>
            <input value={form.phone||''} onChange={e=>set('phone',e.target.value)} placeholder="0661000000"/>
          </div>
          <div className="form-row">
            <label className="form-label">Date d'embauche *</label>
            <input type="date" value={form.hire_date||''} onChange={e=>set('hire_date',e.target.value)}/>
          </div>
        </div>

        {isNew && (
          <>
            <div style={{margin:'14px 0 8px',borderTop:'1px solid var(--line)',paddingTop:14,
              fontSize:12,fontWeight:700,color:'var(--muted)',textTransform:'uppercase',letterSpacing:'.5px'}}>
              Affectation initiale
            </div>
            <div className="grid-form" style={{'--cols':'1fr 1fr'}}>
              <div className="form-row">
                <label className="form-label">Rôle</label>
                <select value={form.role_id} onChange={e=>set('role_id',e.target.value)}>
                  <option value="">— Aucun —</option>
                  {roles.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </div>
              <div className="form-row">
                <label className="form-label">Service</label>
                <select value={form.service_id} onChange={e=>set('service_id',e.target.value)}>
                  <option value="">— Aucun —</option>
                  {services.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div className="form-row">
                <label className="form-label">Type de contrat</label>
                <select value={form.contract_type_id} onChange={e=>set('contract_type_id',e.target.value)}>
                  <option value="">— Aucun —</option>
                  {contracts.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="form-row">
                <label className="form-label">Temps de travail (%)</label>
                <input type="number" min={1} max={100} value={form.workload_percent}
                  onChange={e=>set('workload_percent',e.target.value)}/>
              </div>
            </div>
          </>
        )}

        <div className="form-row" style={{display:'flex',alignItems:'center',gap:10,marginTop:8}}>
          <input type="checkbox" id="is_active" checked={form.is_active}
            onChange={e=>set('is_active',e.target.checked)} style={{width:'auto'}}/>
          <label htmlFor="is_active" style={{fontSize:13.5,cursor:'pointer'}}>Soignant actif</label>
        </div>

        <div className="form-actions">
          <button className="btn btn-ghost" onClick={onClose}>Annuler</button>
          <button className="btn btn-primary" onClick={save} disabled={saving}>
            {saving ? 'Sauvegarde…' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function StaffPage() {
  const scope = useTeam();
  const { query } = scope;
  const [limit, setLimit] = useState(50);
  const { isAdmin } = useAuth();
  // La recherche Ctrl+K ouvre la page avec ?q=nom
  const [params, setParams]   = useSearchParams();
  const filter = params.get('q') || '';
  const setFilter = (q) => setParams(q ? { q } : {}, { replace: true });
  const [modal, setModal]     = useState(null);
  const [items, setItems]     = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);

  const load = () => {
    setLoading(true);
    api.get(`/staff/?page_size=2000${query}`)
      .then(res => {
        const d = res.data;
        setItems(Array.isArray(d) ? d : (d.results || []));
        setLoading(false);
      })
      .catch(e => { setError(e.message); setLoading(false); });
  };

  useEffect(() => { load(); }, [query]);   // eslint-disable-line react-hooks/exhaustive-deps

  const filtered = items.filter(s =>
    !filter ||
    `${s.first_name} ${s.last_name} ${s.email}`.toLowerCase().includes(filter.toLowerCase())
  );

  const remove = async (id) => {
    if (!confirm('Supprimer ce soignant ?')) return;
    try { await api.delete(`/staff/${id}/`); load(); }
    catch(e) { alert(e.message); }
  };

  return (
    <div>
      {modal && (
        <StaffModal
          staff={modal === 'new' ? null : modal}
          onClose={() => setModal(null)}
          onSaved={() => { setModal(null); load(); }}
        />
      )}
      <div className="page-header">
        <div>
          <div className="page-title">Soignants</div>
          <div className="page-sub">{filtered.length} soignants trouvés</div>
        </div>
        {isAdmin && <button className="btn btn-primary" onClick={() => setModal('new')}>+ Nouveau soignant</button>}
      </div>
      <TeamToggle {...scope}/>

      <div className="card" style={{marginBottom:16}}>
        <input placeholder="Rechercher par nom, prénom ou email…"
          value={filter} onChange={e => setFilter(e.target.value)}/>
      </div>

      <div className="card" style={{padding:0}}>
        {loading ? (
          <div style={{padding:24}}>
            {[...Array(5)].map((_,i)=>(
              <div key={i} className="skeleton" style={{height:40,marginBottom:10,borderRadius:6}}/>
            ))}
          </div>
        ) : error ? (
          <div style={{padding:24}} className="alert alert-error">{error}</div>
        ) : filtered.length === 0 ? (
          <div style={{padding:32,textAlign:'center',color:'var(--muted)'}}>Aucun soignant trouvé</div>
        ) : (
          <><table className="hp-table">
            <thead>
              <tr><th>Soignant</th><th>Rôles</th><th>Service</th><th>Contrat</th><th>Statut</th><th></th></tr>
            </thead>
            <tbody>
              {filtered.slice(0, limit).map(s => (
                <tr key={s.id}>
                  <td data-label="Soignant">
                    <Person name={`${s.first_name} ${s.last_name}`} sub={s.email}/>
                  </td>
                  <td data-label="Rôles">
                    <div className="tag-row">
                      {(s.roles||[]).length > 0
                        ? (s.roles||[]).map(r => (
                            <span key={r} className={`badge ${ROLE_COLOR[r]||'badge-gray'}`}>{r}</span>
                          ))
                        : <span style={{color:'var(--muted)',fontSize:12}}>—</span>
                      }
                    </div>
                  </td>
                  <td data-label="Service" style={{color:'var(--muted)',fontSize:13}}>{s.service || '—'}</td>
                  <td data-label="Contrat">
                    {s.active_contract
                      ? <span>{s.active_contract.type} <span style={{color:'var(--muted)',fontSize:12}}>({s.active_contract.workload_percent}%)</span></span>
                      : <span style={{color:'var(--muted)',fontSize:12}}>—</span>}
                  </td>
                  <td data-label="Statut">
                    <span className={`badge ${s.is_active ? 'badge-teal' : 'badge-red'}`}>
                      {s.is_active ? 'Actif' : 'Inactif'}
                    </span>
                  </td>
                  <td style={{textAlign:'right'}}>
                    {isAdmin && (
                      <>
                        <button className="btn btn-ghost btn-sm" onClick={() => setModal(s)}>Éditer</button>
                        {' '}
                        <button className="btn btn-danger btn-sm" onClick={() => remove(s.id)}>Suppr.</button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
<MoreRows total={filtered.length} shown={limit} onMore={() => setLimit(l => l + 100)}/></>
        )}
      </div>
    </div>
  );
}