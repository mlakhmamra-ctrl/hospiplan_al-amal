import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { refApi, staffCertsApi } from '../api/endpoints';
import FormModal, { Field, SelectField } from '../components/FormModal';
import ListCard from '../components/ListCard';
import Person from '../components/Person';
import TeamToggle from '../components/TeamToggle';
import { useAuth } from '../hooks/useAuth';
import { useFetch } from '../hooks/useFetch';
import { useForm } from '../hooks/useForm';
import { useEditableStaff, useTeam } from '../hooks/useTeam';
import { certStatus, SOON_DAYS } from '../lib/certifications';
import { shortDate, today } from '../lib/dates';
import { matches, rowsOf } from '../lib/rows';

const STATUS = {
  valid:   ['badge-teal', 'Valide'],
  soon:    ['badge-amber', 'Expire bientôt'],
  expired: ['badge-red', 'Expirée'],
};

function CertModal({ renew, staff, certifications, onClose, onSaved }) {
  const { form, bind } = useForm({ staff: '', certification: '', obtained_date: today(), expiration_date: '' });
  const submit = () => {
    const dates = { obtained_date: form.obtained_date, expiration_date: form.expiration_date || null };
    return renew ? staffCertsApi.update(renew.id, dates) : staffCertsApi.create({ ...form, ...dates });
  };
  return (
    <FormModal title={renew ? 'Renouveler après formation' : 'Attribuer une certification'} action={renew ? 'Renouveler' : 'Attribuer'}
      submit={submit} onClose={onClose} onSaved={onSaved}>
      {renew ? <div className="alert alert-info">{renew.staff_name} — {renew.certification_name}</div> : (
        <>
          <SelectField id="ce-staff" label="Soignant" required options={staff} {...bind('staff')}/>
          <SelectField id="ce-cert" label="Certification" required options={certifications} {...bind('certification')}/>
        </>
      )}
      <div className="grid-form" style={{ '--cols': '1fr 1fr' }}>
        <Field id="ce-from" label="Date d'obtention"><input id="ce-from" type="date" required {...bind('obtained_date')}/></Field>
        <Field id="ce-to" label="Expiration (facultatif)"><input id="ce-to" type="date" min={form.obtained_date} {...bind('expiration_date')}/></Field>
      </div>
    </FormModal>
  );
}

export default function CertificationsPage() {
  const { isManager } = useAuth();
  const { params: teamParams, ...scope } = useTeam();
  const { staff, canEdit } = useEditableStaff();
  const catalogue = useFetch(() => refApi.certifs());
  const owned = useFetch(() => staffCertsApi.list(teamParams), scope.team);
  const [params] = useSearchParams();
  const [status, setStatus] = useState(() => (params.get('statut') in STATUS ? params.get('statut') : ''));
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(50);
  const [modal, setModal] = useState(null);   // 'new' ou la certification à renouveler
  const [newCert, setNewCert] = useState('');
  const [error, setError] = useState(null);
  const certs = rowsOf(catalogue.data);

  const remove = async (sc) => {
    if (!confirm(`Retirer « ${sc.certification_name} » à ${sc.staff_name} ?`)) return;
    try { await staffCertsApi.remove(sc.id); setError(null); owned.reload(); }
    catch (e) { setError(e.message); }
  };
  const addCert = async (e) => {
    e.preventDefault();
    try { await refApi.addCertif(newCert.trim()); setNewCert(''); setError(null); catalogue.reload(); }
    catch (err) { setError(err.message); }
  };

  const rows = rowsOf(owned.data).map(sc => ({ ...sc, status: certStatus(sc) }));
  const count = (s) => rows.filter(r => r.status === s).length;
  const shown = rows.filter(r =>
    (!status || r.status === status) &&
    matches(`${r.staff_name} ${r.certification_name}`, search));

  return (
    <div>
      {modal && (
        <CertModal renew={modal === 'new' ? null : modal} staff={staff} certifications={certs} onClose={() => setModal(null)}
          onSaved={() => { setModal(null); owned.reload(); }}/>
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

      <ListCard loading={owned.loading && !owned.data} error={owned.error} total={shown.length} shown={limit}
        onMore={() => setLimit(l => l + 100)} empty="Aucune certification trouvée">
        <table className="hp-table">
            <thead>
              <tr><th>Soignant</th><th>Certification</th><th>Obtenue le</th><th>Expire le</th><th>Statut</th><th></th></tr>
            </thead>
            <tbody>
              {shown.slice(0, limit).map(sc => (
                <tr key={sc.id}>
                  <td data-label="Soignant"><Person name={sc.staff_name}/></td>
                  <td data-label="Certification">{sc.certification_name}</td>
                  <td data-label="Obtenue le">{shortDate(sc.obtained_date)}</td>
                  <td data-label="Expire le">{shortDate(sc.expiration_date)}</td>
                  <td data-label="Statut"><span className={`badge ${STATUS[sc.status][0]}`}>{STATUS[sc.status][1]}</span></td>
                  <td style={{textAlign:'right', whiteSpace:'nowrap'}}>
                    {canEdit(sc.staff) && (
                      <>
                        <button className="btn btn-ghost btn-sm" onClick={() => setModal(sc)}>Renouveler</button>{' '}
                        <button className="btn btn-danger btn-sm" onClick={() => remove(sc)}>Retirer</button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
        </table>
      </ListCard>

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
