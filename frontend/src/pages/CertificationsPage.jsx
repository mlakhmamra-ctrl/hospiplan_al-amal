import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../api/client';
import { refApi, staffCertsApi } from '../api/endpoints';
import MoreRows from '../components/MoreRows';
import { useAuth } from '../hooks/useAuth';
import TeamToggle from '../components/TeamToggle';
import { useTeam } from '../hooks/useTeam';
import Person from '../components/Person';

const fmtDate = (d) => {
  if(!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR');
};

const DAY = 86400000;
const SOON_DAYS = 60;
const isoDate = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().split('T')[0];

// Une certification n'est plus valable le jour même de son expiration (règle du planning)
const certStatus = (sc) => {
  if (!sc.expiration_date) return 'valid';
  const today = isoDate(new Date());
  if (sc.expiration_date <= today) return 'expired';
  return (new Date(sc.expiration_date) - new Date(today)) / DAY <= SOON_DAYS ? 'soon' : 'valid';
};
const STATUS = {
  valid:   ['badge-teal', 'Valide'],
  soon:    ['badge-amber', 'Expire bientôt'],
  expired: ['badge-red', 'Expirée'],
};

function CertModal({ renew, onClose, onSaved }) {
  const [staffList, setStaffList] = useState([]);
  const [certList, setCertList]   = useState([]);
  const [form, setForm] = useState({
    staff: renew?.staff || '', certification: renew?.certification || '',
    obtained_date: isoDate(new Date()), expiration_date: ''
  });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState(null);

  useEffect(() => {
    if (renew) return;
    api.get('/staff/?page_size=2000&is_active=true').then(r => setStaffList(r.data.results || r.data || []));
    refApi.certifs().then(r => setCertList(r.data.results || r.data || []));
  }, [renew]);

  const save = async () => {
    if(!form.staff || !form.certification || !form.obtained_date) {
      setErr("Soignant, certification et date d'obtention requis."); return;
    }
    setSaving(true); setErr(null);
    try {
      const dates = { obtained_date: form.obtained_date, expiration_date: form.expiration_date || null };
      if (renew) await staffCertsApi.update(renew.id, dates);
      else await staffCertsApi.create({ staff: form.staff, certification: form.certification, ...dates });
      onSaved();
    } catch(e) {
      setErr(e.message);
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-title">{renew ? 'Renouveler après formation' : 'Attribuer une certification'}</div>
        {err && <div className="alert alert-error">{err}</div>}
        
        {renew ? (
          <div className="alert alert-info">{renew.staff_name} — {renew.certification_name}</div>
        ) : (
          <>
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
          </>
        )}

        <div className="grid-form" style={{'--cols':'1fr 1fr'}}>
          <div className="form-row">
            <label className="form-label">Date d'obtention</label>
            <input type="date" value={form.obtained_date} onChange={e => setForm({...form, obtained_date: e.target.value})}/>
          </div>
          <div className="form-row">
            <label className="form-label">Expiration (facultatif)</label>
            <input type="date" value={form.expiration_date} onChange={e => setForm({...form, expiration_date: e.target.value})}/>
          </div>
        </div>

        <div className="form-actions">
          <button className="btn btn-ghost" onClick={onClose}>Annuler</button>
          <button className="btn btn-primary" onClick={save} disabled={saving}>
            {saving ? 'Enregistrement…' : renew ? 'Renouveler' : 'Attribuer'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function CertificationsPage() {
  const scope = useTeam();
  const { query } = scope;
  const [limit, setLimit] = useState(50);
  const { isManager } = useAuth();
  const [modal, setModal] = useState(null);   // 'new' ou la certification à renouveler
  const [certs, setCerts] = useState([]);
  const [staffCerts, setStaffCerts] = useState([]);
  const [search, setSearch] = useState('');
  const [params] = useSearchParams();
  const [status, setStatus] = useState(() => params.get('statut') in STATUS ? params.get('statut') : '');
  const [newCert, setNewCert] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(() => Promise.all([refApi.certifs(), staffCertsApi.list(query)])
    .then(([ref, owned]) => {
      setCerts(ref.data.results || ref.data || []);
      setStaffCerts(owned.data.results || owned.data || []);
      setError(null);
    })
    .catch(e => setError(e.message))
    .finally(() => setLoading(false)), [query]);

  useEffect(() => { load(); }, [load]);

  const remove = async (sc) => {
    if (!confirm(`Retirer « ${sc.certification_name} » à ${sc.staff_name} ?`)) return;
    try { await staffCertsApi.remove(sc.id); load(); }
    catch (e) { setError(e.message); }
  };

  const addCert = async (e) => {
    e.preventDefault();
    try { await refApi.addCertif(newCert.trim()); setNewCert(''); load(); }
    catch (e) { setError(e.message); }
  };

  const rows = staffCerts.map(sc => ({ ...sc, status: certStatus(sc) }));
  const count = (s) => rows.filter(r => r.status === s).length;
  const shown = rows.filter(r =>
    (!status || r.status === status) &&
    `${r.staff_name} ${r.certification_name}`.toLowerCase().includes(search.toLowerCase()));

  return (
    <div>
      {modal && (
        <CertModal renew={modal === 'new' ? null : modal} onClose={() => setModal(null)}
          onSaved={() => { setModal(null); load(); }}/>
      )}

      <div className="page-header">
        <div>
          <div className="page-title">{isManager ? 'Certifications' : 'Mes certifications'}</div>
          <div className="page-sub">{count('expired')} expirée(s), {count('soon')} à renouveler sous {SOON_DAYS} jours</div>
        </div>
        {isManager && <button className="btn btn-primary" onClick={() => setModal('new')}>+ Attribuer</button>}
      </div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <TeamToggle {...scope}/>

      <div className="card" style={{marginBottom:16, display:'grid', gridTemplateColumns:'2fr 1fr', gap:12}}>
        <input aria-label="Rechercher" placeholder="Rechercher un soignant ou une certification…"
          value={search} onChange={e => setSearch(e.target.value)}/>
        <select aria-label="Statut" value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">Tous les statuts</option>
          {Object.entries(STATUS).map(([k, [, label]]) => <option key={k} value={k}>{label}</option>)}
        </select>
      </div>

      <div className="card" style={{padding:0}}>
        {loading ? (
          <div className="skeleton" style={{height:100}} />
        ) : (
          <><table className="hp-table">
            <thead>
              <tr><th>Soignant</th><th>Certification</th><th>Obtenue le</th><th>Expire le</th><th>Statut</th><th></th></tr>
            </thead>
            <tbody>
              {shown.slice(0, limit).map(sc => (
                <tr key={sc.id}>
                  <td data-label="Soignant"><Person name={sc.staff_name}/></td>
                  <td data-label="Certification">{sc.certification_name}</td>
                  <td data-label="Obtenue le">{fmtDate(sc.obtained_date)}</td>
                  <td data-label="Expire le">{fmtDate(sc.expiration_date)}</td>
                  <td data-label="Statut"><span className={`badge ${STATUS[sc.status][0]}`}>{STATUS[sc.status][1]}</span></td>
                  <td style={{textAlign:'right', whiteSpace:'nowrap'}}>
                    {isManager && (
                      <>
                        <button className="btn btn-ghost btn-sm" onClick={() => setModal(sc)}>Renouveler</button>{' '}
                        <button className="btn btn-danger btn-sm" onClick={() => remove(sc)}>Retirer</button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
              {shown.length === 0 && <tr><td colSpan="6" style={{textAlign:'center', padding:32, color:'var(--muted)'}}>Aucune certification trouvée</td></tr>}
            </tbody>
          </table>
<MoreRows total={shown.length} shown={limit} onMore={() => setLimit(l => l + 100)}/></>
        )}
      </div>

      <div className="card" style={{marginTop:24}}>
        <div className="card-title" style={{marginBottom:16}}>Référentiel des certifications</div>
        <div className="tag-row">
          {certs.map(c => (
            <span key={c.id} className="badge badge-gray" style={{padding:'6px 12px'}}>{c.name}</span>
          ))}
        </div>
        {isManager && (
          <form onSubmit={addCert} style={{display:'flex', gap:10, marginTop:16}}>
            <input aria-label="Nouvelle certification" placeholder="Nouvelle certification…" required maxLength={150}
              value={newCert} onChange={e => setNewCert(e.target.value)}/>
            <button className="btn btn-ghost">Ajouter</button>
          </form>
        )}
      </div>
    </div>
  );
}
