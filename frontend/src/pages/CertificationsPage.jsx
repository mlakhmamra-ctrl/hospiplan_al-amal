import { useState, useEffect } from 'react';
import api from '../api/client';
import { refApi } from '../api/endpoints';

const fmtDate = (d) => {
  if(!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR');
};

function AssignCertModal({ onClose, onSaved }) {
  const [staffList, setStaffList] = useState([]);
  const [certList, setCertList]   = useState([]);
  const [form, setForm] = useState({
    staff: '', certification: '', obtained_date: new Date().toISOString().split('T')[0], expiration_date: ''
  });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState(null);

  useEffect(() => {
    api.get('/staff/?page_size=2000&is_active=true').then(r => setStaffList(r.data.results || r.data || []));
    refApi.certifs().then(r => setCertList(r.data.results || r.data || []));
  }, []);

  const save = async () => {
    if(!form.staff || !form.certification || !form.obtained_date) {
      setErr("Soignant, certification et date d'obtention requis."); return;
    }
    setSaving(true); setErr(null);
    try {
      await refApi.assign(form);
      onSaved();
    } catch(e) {
      setErr(e.message);
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-title">Attribuer une certification</div>
        {err && <div className="alert alert-error">{err}</div>}
        
        <div className="form-row">
          <label className="form-label">Soignant</label>
          <select value={form.staff} onChange={e => setForm({...form, staff: e.target.value})}>
            <option value="">— Sélectionner —</option>
            {staffList.map(s => <option key={s.id} value={s.id}>{s.first_name} {s.last_name}</option>)}
          </select>
        </div>

        <div className="form-row">
          <label className="form-label">Certification</label>
          <select value={form.certification} onChange={e => setForm({...form, certification: e.target.value})}>
            <option value="">— Sélectionner —</option>
            {certList.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>

        <div style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:14}}>
          <div className="form-row">
            <label className="form-label">Date d'obtention</label>
            <input type="date" value={form.obtained_date} onChange={e => setForm({...form, obtained_date: e.target.value})}/>
          </div>
          <div className="form-row">
            <label className="form-label">Date d'expiration</label>
            <input type="date" value={form.expiration_date} onChange={e => setForm({...form, expiration_date: e.target.value})}/>
          </div>
        </div>

        <div className="form-actions">
          <button className="btn btn-ghost" onClick={onClose}>Annuler</button>
          <button className="btn btn-primary" onClick={save} disabled={saving}>
            {saving ? 'Enregistrement…' : 'Attribuer'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function CertificationsPage() {
  const [modal, setModal] = useState(false);
  const [certs, setCerts] = useState([]);
  const [staffCerts, setStaffCerts] = useState([]); // In a real app we'd have a specific endpoint, or fetch per staff
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const r = await refApi.certifs();
      setCerts(r.data.results || r.data || []);
      
      // On récupère directement la liste des habilitations via l'endpoint dédié
      const res = await api.get('/staff-certifications/?page_size=2000');
      // On gère les deux cas de DRF : paginé (results) ou non paginé (data)
      const certs_data = res.data.results ? res.data.results : (Array.isArray(res.data) ? res.data : []);
      
      setStaffCerts(certs_data);
    } catch(e) { console.error(e); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  return (
    <div>
      {modal && <AssignCertModal onClose={() => setModal(false)} onSaved={() => { setModal(false); load(); }} />}
      
      <div className="page-header" style={{display:'flex', alignItems:'center', justifyContent:'space-between'}}>
        <div>
          <div className="page-title">Certifications</div>
          <div className="page-sub">Gestion des habilitations soignants</div>
        </div>
        <button className="btn btn-primary" onClick={() => setModal(true)}>+ Attribuer</button>
      </div>

      <div className="card" style={{padding:0}}>
        <div style={{padding:'16px 24px', borderBottom:'1px solid #f0f3f7', fontWeight:600, color:'#6b7a8d'}}>
          Historique des habilitations
        </div>
        {loading ? (
          <div style={{padding:24}} className="skeleton" style={{height:100}} />
        ) : (
          <table className="hp-table">
            <thead>
              <tr><th>Soignant</th><th>Certification</th><th>Obtenue le</th><th>Expire le</th><th>Statut</th></tr>
            </thead>
            <tbody>
              {staffCerts.map((sc, i) => {
                const isExpired = sc.expiration_date && new Date(sc.expiration_date) < new Date();
                return (
                  <tr key={i}>
                    <td style={{fontWeight:500}}>{sc.staff_name}</td>
                    <td>{sc.certification_name}</td>
                    <td>{fmtDate(sc.obtained_date)}</td>
                    <td>{fmtDate(sc.expiration_date)}</td>
                    <td>
                      <span className={`badge ${isExpired ? 'badge-red' : 'badge-teal'}`}>
                        {isExpired ? 'Expirée' : 'Valide'}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {staffCerts.length === 0 && <tr><td colSpan="5" style={{textAlign:'center', padding:32, color:'#8a96a8'}}>Aucune certification attribuée</td></tr>}
            </tbody>
          </table>
        )}
      </div>

      <div className="card" style={{marginTop:24}}>
        <div className="card-title" style={{marginBottom:16}}>Référentiel des certifications</div>
        <div className="tag-row">
          {certs.map(c => (
            <span key={c.id} className="badge badge-gray" style={{padding:'6px 12px'}}>{c.name}</span>
          ))}
        </div>
      </div>
    </div>
  );
}
