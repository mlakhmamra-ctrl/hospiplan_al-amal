import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../api/client';
import { refApi } from '../api/endpoints';
import Icon from '../components/Icon';
import ShiftCalendar from '../components/ShiftCalendar';
import { useAuth } from '../hooks/useAuth';
import { addDays, dateTime, dayLabel, isoDay, mondayOf, parseDay, PERIODS } from '../lib/dates';

const MINE = 'mes-gardes';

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
        <div className="grid-form" style={{'--cols':'1fr 1fr'}}>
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
  const { user, isManager } = useAuth();
  const [params, setParams] = useSearchParams();
  const [modal, setModal]     = useState(false);
  const [units, setUnits]     = useState([]);
  const [items, setItems]     = useState(null);
  const [mine, setMine]       = useState(new Set());
  const [error, setError]     = useState(null);
  const [version, setVersion] = useState(0);

  // La semaine, le service et la vue sont dans l'adresse : on peut les partager
  const day = /^\d{4}-\d{2}-\d{2}$/.test(params.get('date')) ? params.get('date') : isoDay(new Date());
  // Au départ : ses propres gardes pour un soignant, son service pour un cadre
  const home = isManager ? (user.services?.length === 1 ? user.services[0] : '') : MINE;
  const service = params.get('service') ?? home;
  const list = params.get('vue') === 'liste';
  const from = isoDay(mondayOf(parseDay(day)));
  const to = isoDay(addDays(parseDay(from), 6));
  const update = (changes) => setParams(p => {
    for (const [k, v] of Object.entries(changes)) { if (v || k === 'service') p.set(k, v); else p.delete(k); }
    return p;
  }, { replace: true });
  const move = (n) => update({ date: isoDay(addDays(parseDay(day), n)) });

  useEffect(() => {
    let ignore = false;
    const filter = service === MINE ? { staff: user.staff } : { service: service || undefined };
    api.get('/shifts/', { params: { from_date: from, to_date: to, ...filter } })
      .then(r => {
        if (ignore) return;
        setItems((r.data.results || r.data).filter(s =>
          s.start_datetime.slice(0, 10) >= from && s.start_datetime.slice(0, 10) <= to && (!service || service === MINE || s.service_name === service)));
        setError(null);
      })
      .catch(e => { if (!ignore) setError(e.message); });
    return () => { ignore = true; };
  }, [from, to, service, version, user.staff]);

  useEffect(() => {
    refApi.services().then(r => setUnits(r.data.results || r.data)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!user.staff) return;
    api.get('/shifts/', { params: { from_date: from, to_date: to, staff: user.staff } })
      .then(r => setMine(new Set((r.data.results || r.data).map(s => s.id)))).catch(() => {});
  }, [from, to, user.staff]);

  const remove = async (id) => {
    if (!confirm('Supprimer ce poste de garde ?')) return;
    try { await api.delete(`/shifts/${id}/`); setVersion(v => v + 1); }
    catch (e) { setError(e.message); }
  };

  const monday = parseDay(from);
  const missing = (items || []).filter(s => s.assigned_count < s.min_staff).length;

  return (
    <div>
      {modal && <ShiftModal onClose={() => setModal(false)} onSaved={() => { setModal(false); setVersion(v => v + 1); }}/>}

      <div className="page-header">
        <div className="date-tile" aria-hidden="true"><small>{dayLabel(parseDay(day), { month: 'short' })}</small><b>{parseDay(day).getDate()}</b></div>
        <div className="grow">
          <div className="page-title">{service === MINE ? 'Mes gardes' : 'Gardes'}</div>
          <div className="page-sub">
            Du {dayLabel(monday, { day: 'numeric', month: 'long' })} au {dayLabel(parseDay(to), { day: 'numeric', month: 'long', year: 'numeric' })}
            {items && ` · ${items.length} ${items.length > 1 ? 'gardes' : 'garde'}${isManager ? `, ${missing} à couvrir` : ''}`}
          </div>
        </div>
        {isManager && <button className="btn btn-primary" onClick={() => setModal(true)}>+ Nouvelle garde</button>}
      </div>

      <div className="toolbar">
        <div className="week-nav">
          <button className="icon-btn" onClick={() => move(-7)} aria-label="Semaine précédente"><Icon name="left"/></button>
          <button className="btn btn-ghost" onClick={() => update({ date: null })}>Aujourd'hui</button>
          <button className="icon-btn" onClick={() => move(7)} aria-label="Semaine suivante"><Icon name="right"/></button>
        </div>
        <input type="date" aria-label="Aller à une date" value={day} onChange={e => e.target.value && update({ date: e.target.value })}/>
        <select aria-label="Service" value={service} onChange={e => update({ service: e.target.value })}>
          {!isManager && <option value={MINE}>Mes gardes</option>}
          <option value="">Tous les services</option>
          {units.map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
        </select>
        <div className="segmented" role="group" aria-label="Affichage">
          <button aria-pressed={!list} onClick={() => update({ vue: null })}>Calendrier</button>
          <button aria-pressed={list} onClick={() => update({ vue: 'liste' })}>Liste</button>
        </div>
      </div>

      <ul className="legend">
        {Object.entries(PERIODS).map(([k, p]) => <li key={k}><i className={`swatch p-${k}`}/>{p.label}</li>)}
        <li><i className="swatch s-missing"/>Effectif insuffisant</li>
        {user.staff && <li><i className="swatch s-mine"/>Mes gardes</li>}
      </ul>

      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {!items && !error && <div className="skeleton" style={{height:360}}/>}
      {items && !list && (
        <ShiftCalendar monday={monday} day={day} onDay={(d) => update({ date: d })} shifts={items} mine={mine}
          onRemove={isManager ? remove : null}/>
      )}
      {items && list && (
        <div className="card" style={{padding:0}}>
          <table className="hp-table">
            <thead>
              <tr><th>Service › Unité</th><th>Type</th><th>Début</th><th>Fin</th><th>Effectif</th><th></th></tr>
            </thead>
            <tbody>
              {items.map(s => {
                const covered = s.assigned_count >= s.min_staff;
                return (
                  <tr key={s.id}>
                    <td data-label="Unité">
                      <div style={{fontWeight:500}}>{s.service_name}</div>
                      <div style={{fontSize:12,color:'var(--muted)'}}>{s.care_unit_name}</div>
                    </td>
                    <td data-label="Type">
                      <span className={`badge ${s.is_night?'badge-night':s.is_weekend?'badge-amber':'badge-gray'}`}>
                        {s.shift_type_name}
                      </span>
                      {s.required_certifications?.length > 0 && (
                        <div style={{fontSize:12,color:'var(--muted)',marginTop:4}}>
                          ★ {s.required_certifications.map(c => c.certification_name).join(', ')}
                        </div>
                      )}
                    </td>
                    <td data-label="Début" style={{fontSize:13}}>{dateTime(s.start_datetime)}</td>
                    <td data-label="Fin" style={{fontSize:13}}>{dateTime(s.end_datetime)}</td>
                    <td data-label="Effectif">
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
              {items.length === 0 && <tr><td colSpan={6} className="empty">Aucune garde cette semaine.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
