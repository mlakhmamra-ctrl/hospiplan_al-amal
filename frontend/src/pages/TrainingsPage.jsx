import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { enrollmentsApi, refApi, sessionsApi, staffApi, trainingsApi } from '../api/endpoints';
import ConflictAlert from '../components/ConflictAlert';
import { useAuth } from '../hooks/useAuth';
import Person from '../components/Person';

const rowsOf = (r) => r.data.results || r.data || [];
const fmt = (d) => new Date(d).toLocaleDateString('fr-FR');
const today = () => new Date().toLocaleDateString('sv-SE');   // AAAA-MM-JJ, heure locale

const SESSION_STATUS = {
  planned:   ['badge-navy', 'Planifiée'],
  completed: ['badge-teal', 'Terminée'],
  cancelled: ['badge-gray', 'Annulée'],
};
const ENROLLMENT_STATUS = {
  requested: ['badge-amber', 'Demande en attente'],
  confirmed: ['badge-navy', 'Inscrit(e)'],
  refused:   ['badge-red', 'Refusée'],
  attended:  ['badge-teal', 'Présent(e)'],
  missed:    ['badge-red', 'Absent(e)'],
};
const Badge = ({ of, value }) => <span className={`badge ${of[value][0]}`}>{of[value][1]}</span>;

function Field({ id, label, children }) {
  return (
    <div className="form-row">
      <label className="form-label" htmlFor={id}>{label}</label>
      {children}
    </div>
  );
}

function FormModal({ title, submit, onClose, onSaved, children }) {
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState(null);
  const save = async (e) => {
    e.preventDefault();
    setSaving(true); setErr(null);
    try { onSaved((await submit()).data); }
    catch (e) { setErr(e.message); setSaving(false); }
  };
  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <form className="modal" onSubmit={save}>
        <div className="modal-title">{title}</div>
        {err && <div className="alert alert-error" role="alert">{err}</div>}
        {children}
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Annuler</button>
          <button className="btn btn-primary" disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer'}</button>
        </div>
      </form>
    </div>
  );
}

function TrainingModal({ training, onClose, onSaved }) {
  const [certs, setCerts] = useState([]);
  const [form, setForm] = useState({
    title: training?.title || '', description: training?.description || '',
    certification: training?.certification || '', validity_months: training?.validity_months || '',
  });
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));
  useEffect(() => { refApi.certifs().then(r => setCerts(rowsOf(r))).catch(() => {}); }, []);

  const submit = () => {
    const data = { ...form, certification: form.certification || null,
      validity_months: (form.certification && form.validity_months) || null };
    return training ? trainingsApi.update(training.id, data) : trainingsApi.create(data);
  };
  return (
    <FormModal title={training ? 'Modifier la formation' : 'Nouvelle formation'} submit={submit} onClose={onClose} onSaved={onSaved}>
      <Field id="tr-title" label="Intitulé"><input id="tr-title" required maxLength={150} value={form.title} onChange={set('title')}/></Field>
      <Field id="tr-desc" label="Description"><textarea id="tr-desc" rows={3} value={form.description} onChange={set('description')}/></Field>
      <Field id="tr-cert" label="Certification délivrée (facultatif)">
        <select id="tr-cert" value={form.certification} onChange={set('certification')}>
          <option value="">— Aucune —</option>
          {certs.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </Field>
      {form.certification && (
        <Field id="tr-valid" label="Validité en mois (vide = permanente)">
          <input id="tr-valid" type="number" min={1} max={600} value={form.validity_months} onChange={set('validity_months')}/>
        </Field>
      )}
    </FormModal>
  );
}

function SessionModal({ session, trainings, onClose, onSaved }) {
  const [form, setForm] = useState({
    training: session?.training || '', start_date: session?.start_date || '', end_date: session?.end_date || '',
    location: session?.location || '', trainer: session?.trainer || '', capacity: session?.capacity || 10,
  });
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));
  return (
    <FormModal title={session ? 'Modifier la session' : 'Nouvelle session'} onClose={onClose} onSaved={onSaved}
      submit={() => session ? sessionsApi.update(session.id, form) : sessionsApi.create(form)}>
      <Field id="se-training" label="Formation">
        <select id="se-training" required value={form.training} onChange={set('training')}>
          <option value="">— Sélectionner —</option>
          {trainings.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
        </select>
      </Field>
      <div className="grid-form" style={{'--cols':'1fr 1fr'}}>
        <Field id="se-start" label="Début"><input id="se-start" type="date" required value={form.start_date} onChange={set('start_date')}/></Field>
        <Field id="se-end" label="Fin"><input id="se-end" type="date" required min={form.start_date} value={form.end_date} onChange={set('end_date')}/></Field>
        <Field id="se-place" label="Lieu"><input id="se-place" maxLength={150} value={form.location} onChange={set('location')}/></Field>
        <Field id="se-cap" label="Places"><input id="se-cap" type="number" required min={1} max={1000} value={form.capacity} onChange={set('capacity')}/></Field>
      </div>
      <Field id="se-trainer" label="Formateur"><input id="se-trainer" maxLength={150} value={form.trainer} onChange={set('trainer')}/></Field>
    </FormModal>
  );
}

/** Inscriptions d'une session, pour les cadres et administrateurs. */
function SessionPanel({ session, onChanged, onClose }) {
  const [rows, setRows]     = useState([]);
  const [staff, setStaff]   = useState([]);
  const [picked, setPicked] = useState('');
  const [absent, setAbsent] = useState([]);   // inscriptions décochées à la clôture
  const [error, setError]   = useState(null);
  const [busy, setBusy]     = useState(false);
  const planned  = session.status === 'planned';
  const finished = planned && session.end_date <= today();

  const load = useCallback(() => enrollmentsApi.list(session.id)
    .then(r => setRows(rowsOf(r))).catch(e => setError(e.message)), [session.id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (planned) staffApi.list({ is_active: true }).then(r => setStaff(rowsOf(r))).catch(e => setError(e.message));
  }, [planned]);

  const run = async (action, name) => {
    setBusy(true); setError(null);
    try { onChanged((await action()).data?.conflicts, name); await load(); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  const add = (e) => {
    e.preventDefault();
    const person = staff.find(s => String(s.id) === picked);
    run(() => enrollmentsApi.create({ session: session.id, staff: picked }), `${person.first_name} ${person.last_name}`);
    setPicked('');
  };
  const confirmed = rows.filter(r => r.status === 'confirmed');
  const complete = () => {
    const present = confirmed.filter(r => !absent.includes(r.id)).map(r => r.id);
    if (confirm(`Clôturer la session avec ${present.length} présent(s) sur ${confirmed.length} ? Cette action est définitive.`))
      run(() => sessionsApi.complete(session.id, present));
  };
  const taken = new Set(rows.map(r => r.staff));

  return (
    <div className="card" style={{marginBottom:16}} aria-label="Inscriptions">
      <div style={{display:'flex',justifyContent:'space-between',marginBottom:14}}>
        <div>
          <div style={{fontWeight:600}}>{session.training_title}</div>
          <div className="page-sub">{fmt(session.start_date)} → {fmt(session.end_date)} · {session.confirmed_count}/{session.capacity} places</div>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={onClose}>Fermer</button>
      </div>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {planned && (
        <form onSubmit={add} style={{display:'flex',gap:10,marginBottom:14}}>
          <select aria-label="Soignant à inscrire" required value={picked} onChange={e => setPicked(e.target.value)}>
            <option value="">— Soignant à inscrire —</option>
            {staff.filter(s => !taken.has(s.id)).map(s => <option key={s.id} value={s.id}>{s.first_name} {s.last_name}</option>)}
          </select>
          <button className="btn btn-primary" disabled={busy}>Inscrire</button>
        </form>
      )}
      <table className="hp-table">
        <thead><tr>{finished && <th>Présent</th>}<th>Soignant</th><th>Statut</th><th></th></tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.id}>
              {finished && (
                <td data-label="Présent">{r.status === 'confirmed' && (
                  <input type="checkbox" style={{width:'auto'}} aria-label={`${r.staff_name} présent(e)`}
                    checked={!absent.includes(r.id)}
                    onChange={() => setAbsent(a => a.includes(r.id) ? a.filter(x => x !== r.id) : [...a, r.id])}/>
                )}</td>
              )}
              <td data-label="Soignant"><Person name={r.staff_name}/></td>
              <td data-label="Statut"><Badge of={ENROLLMENT_STATUS} value={r.status}/></td>
              <td style={{textAlign:'right'}}>
                {planned && ['requested', 'refused'].includes(r.status) && (
                  <button className="btn btn-primary btn-sm" disabled={busy}
                    onClick={() => run(() => enrollmentsApi.confirm(r.id), r.staff_name)}>Accepter</button>
                )}{' '}
                {planned && r.status === 'requested' && (
                  <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => run(() => enrollmentsApi.refuse(r.id))}>Refuser</button>
                )}
                {planned && r.status === 'confirmed' && (
                  <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => run(() => enrollmentsApi.remove(r.id))}>Désinscrire</button>
                )}
                {r.status === 'attended' && <Link to={`/attestations/${r.id}`}>Attestation</Link>}
              </td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={4} style={{textAlign:'center',padding:24,color:'var(--muted)'}}>Aucune inscription</td></tr>}
        </tbody>
      </table>
      {planned && (
        <div className="form-actions">
          <button className="btn btn-danger" disabled={busy}
            onClick={() => confirm('Annuler cette session ? Les soignants redeviendront disponibles.') && run(() => sessionsApi.cancel(session.id))}>
            Annuler la session
          </button>
          {finished && <button className="btn btn-primary" disabled={busy} onClick={complete}>Clôturer et délivrer les attestations</button>}
        </div>
      )}
    </div>
  );
}

export default function TrainingsPage() {
  const { user, isManager } = useAuth();
  const [trainings, setTrainings] = useState([]);
  const [sessions, setSessions]   = useState([]);
  const [mine, setMine]           = useState([]);
  const [modal, setModal]         = useState(null);   // { type, item }
  const [openId, setOpenId]       = useState(null);
  const [conflict, setConflict]   = useState(null);
  const [error, setError]         = useState(null);

  const load = useCallback(() => Promise.all([
    trainingsApi.list(), sessionsApi.list(), isManager ? null : enrollmentsApi.list(),
  ]).then(([t, s, e]) => {
    setTrainings(rowsOf(t)); setSessions(rowsOf(s)); if (e) setMine(rowsOf(e));
    setError(null);
  }).catch(e => setError(e.message)), [isManager]);
  useEffect(() => { load(); }, [load]);

  const changed = (conflicts, name) => {
    if (conflicts?.length) setConflict({ key: Date.now(), title: name || 'Session déplacée', list: conflicts });
    load();
  };
  const act = async (action) => {
    try { await action(); load(); } catch (e) { setError(e.message); }
  };
  const open = sessions.find(s => s.id === openId);

  return (
    <div>
      {modal?.type === 'training' && (
        <TrainingModal training={modal.item} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }}/>
      )}
      {modal?.type === 'session' && (
        <SessionModal session={modal.item} trainings={trainings} onClose={() => setModal(null)}
          onSaved={(s) => { setModal(null); changed(s.conflicts); }}/>
      )}

      <div className="page-header">
        <div>
          <div className="page-title">Formations</div>
          <div className="page-sub">Sessions, inscriptions et attestations</div>
        </div>
        {isManager && (
          <div style={{display:'flex',gap:10}}>
            <button className="btn btn-ghost" onClick={() => setModal({ type: 'training' })}>+ Nouvelle formation</button>
            <button className="btn btn-primary" onClick={() => setModal({ type: 'session' })}>+ Nouvelle session</button>
          </div>
        )}
      </div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {conflict && <ConflictAlert key={conflict.key} title={conflict.title} conflicts={conflict.list} onClose={() => setConflict(null)}/>}
      {isManager && open && <SessionPanel key={open.id} session={open} onChanged={changed} onClose={() => setOpenId(null)}/>}

      <div className="card" style={{padding:0}}>
        <table className="hp-table">
          <thead><tr><th>Session</th><th>Dates</th><th>Lieu</th><th>Places</th><th>Statut</th><th></th></tr></thead>
          <tbody>
            {sessions.map(s => {
              const enrollment = mine.find(e => e.session === s.id);
              return (
                <tr key={s.id}>
                  <td data-label="Session">
                    <div style={{fontWeight:500}}>{s.training_title}</div>
                    <div style={{fontSize:12,color:'var(--muted)'}}>
                      {[s.certification_name && `★ ${s.certification_name}`, s.trainer].filter(Boolean).join(' · ')}
                    </div>
                  </td>
                  <td data-label="Dates" style={{fontSize:13}}>{fmt(s.start_date)} → {fmt(s.end_date)}</td>
                  <td data-label="Lieu">{s.location || '—'}</td>
                  <td data-label="Places">
                    {s.confirmed_count}/{s.capacity}
                    {isManager && s.requested_count > 0 && <div><span className="badge badge-amber">{s.requested_count} demande(s)</span></div>}
                  </td>
                  <td data-label="Statut"><Badge of={SESSION_STATUS} value={s.status}/></td>
                  <td style={{textAlign:'right',whiteSpace:'nowrap'}}>
                    {isManager ? (
                      <>
                        {s.status === 'planned' && <button className="btn btn-ghost btn-sm" onClick={() => setModal({ type: 'session', item: s })}>Modifier</button>}{' '}
                        <button className="btn btn-ghost btn-sm" onClick={() => setOpenId(s.id)}>Inscriptions</button>
                      </>
                    ) : enrollment ? (
                      <>
                        <Badge of={ENROLLMENT_STATUS} value={enrollment.status}/>{' '}
                        {enrollment.status === 'requested' && s.status === 'planned' &&
                          <button className="btn btn-ghost btn-sm" onClick={() => act(() => enrollmentsApi.remove(enrollment.id))}>Annuler ma demande</button>}
                        {enrollment.status === 'attended' && <Link to={`/attestations/${enrollment.id}`}>Attestation</Link>}
                      </>
                    ) : s.status === 'planned' && s.start_date > today() && (
                      s.confirmed_count >= s.capacity ? <span className="badge badge-gray">Complète</span> :
                        <button className="btn btn-primary btn-sm" onClick={() => act(() => enrollmentsApi.create({ session: s.id, staff: user.staff }))}>Demander l'inscription</button>
                    )}
                  </td>
                </tr>
              );
            })}
            {sessions.length === 0 && <tr><td colSpan={6} style={{textAlign:'center',padding:32,color:'var(--muted)'}}>Aucune session</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="card" style={{marginTop:24}}>
        <div style={{fontWeight:600,marginBottom:12}}>Catalogue</div>
        {trainings.map(t => (
          <div key={t.id} style={{display:'flex',justifyContent:'space-between',gap:16,padding:'10px 0',borderTop:'1px solid var(--line)'}}>
            <div>
              <div style={{fontWeight:500}}>{t.title}</div>
              <div style={{fontSize:13,color:'var(--muted)'}}>{t.description}</div>
              {t.certification_name && (
                <div style={{fontSize:12,color:'var(--muted)'}}>★ {t.certification_name} — {t.validity_months ? `valable ${t.validity_months} mois` : 'permanente'}</div>
              )}
            </div>
            {isManager && (
              <div style={{whiteSpace:'nowrap'}}>
                <button className="btn btn-ghost btn-sm" onClick={() => setModal({ type: 'training', item: t })}>Modifier</button>{' '}
                <button className="btn btn-danger btn-sm" onClick={() => confirm(`Supprimer « ${t.title} » ?`) && act(() => trainingsApi.remove(t.id))}>Suppr.</button>
              </div>
            )}
          </div>
        ))}
        {trainings.length === 0 && <div style={{color:'var(--muted)'}}>Aucune formation</div>}
      </div>
    </div>
  );
}
