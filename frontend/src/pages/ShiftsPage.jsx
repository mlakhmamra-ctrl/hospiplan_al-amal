import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { refApi, shiftsApi } from '../api/endpoints';
import FormModal, { CheckField, Field, SelectField } from '../components/FormModal';
import Icon from '../components/Icon';
import ShiftCalendar from '../components/ShiftCalendar';
import { useAuth } from '../hooks/useAuth';
import { useFetch } from '../hooks/useFetch';
import { useForm } from '../hooks/useForm';
import { addDays, dateTime, dayLabel, isoDay, mondayOf, parseDay, PERIODS } from '../lib/dates';
import { rowsOf } from '../lib/rows';

const MINE = 'mes-gardes';

function ShiftModal({ onClose, onSaved }) {
  const { canEditService } = useAuth();
  const units = useFetch(() => refApi.careUnits());
  const types = useFetch(() => refApi.shiftTypes());
  const certifications = useFetch(() => refApi.certifs());
  const { form, set, bind } = useForm({
    care_unit: '', shift_type: '', start_datetime: '', end_datetime: '', min_staff: 1, max_staff: '',
    required_certification_ids: [],
  });
  const required = form.required_certification_ids;
  const toggle = (id) => set('required_certification_ids', required.includes(id) ? required.filter(c => c !== id) : [...required, id]);

  return (
    <FormModal title="Nouveau poste de garde" action="Créer" onClose={onClose} onSaved={onSaved}
      submit={() => shiftsApi.create({ ...form, max_staff: form.max_staff || null })}>
      <SelectField id="sh-unit" label="Unité de soins" required {...bind('care_unit')}
        options={rowsOf(units.data).filter(u => canEditService(u.service_name)).map(u => ({ id: u.id, name: `${u.service_name} › ${u.name}` }))}/>
      <SelectField id="sh-type" label="Type de garde" required options={rowsOf(types.data)} {...bind('shift_type')}/>
      <div className="grid-form" style={{ '--cols': '1fr 1fr' }}>
        <Field id="sh-start" label="Début"><input id="sh-start" type="datetime-local" required {...bind('start_datetime')}/></Field>
        <Field id="sh-end" label="Fin"><input id="sh-end" type="datetime-local" required min={form.start_datetime} {...bind('end_datetime')}/></Field>
        <Field id="sh-min" label="Min. soignants"><input id="sh-min" type="number" required min={1} {...bind('min_staff')}/></Field>
        <Field id="sh-max" label="Max. soignants"><input id="sh-max" type="number" min={form.min_staff || 1} placeholder="illimité" {...bind('max_staff')}/></Field>
      </div>
      <fieldset className="form-section">
        <legend>Certifications exigées</legend>
        {rowsOf(certifications.data).map(c => (
          <CheckField key={c.id} id={`sh-cert-${c.id}`} label={c.name} checked={required.includes(c.id)} onChange={() => toggle(c.id)}/>
        ))}
      </fieldset>
    </FormModal>
  );
}

export default function ShiftsPage() {
  const { user, isManager, canEditService } = useAuth();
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
    shiftsApi.list({ from_date: from, to_date: to, ...filter })
      .then(r => {
        if (ignore) return;
        setItems(rowsOf(r.data).filter(s =>
          s.start_datetime.slice(0, 10) >= from && s.start_datetime.slice(0, 10) <= to && (!service || service === MINE || s.service_name === service)));
        setError(null);
      })
      .catch(e => { if (!ignore) setError(e.message); });
    return () => { ignore = true; };
  }, [from, to, service, version, user.staff]);

  useEffect(() => {
    refApi.services().then(r => setUnits(rowsOf(r.data))).catch(() => {});
  }, []);

  useEffect(() => {
    if (!user.staff) return;
    shiftsApi.list({ from_date: from, to_date: to, staff: user.staff })
      .then(r => setMine(new Set(rowsOf(r.data).map(s => s.id)))).catch(() => {});
  }, [from, to, user.staff]);

  const remove = async (id) => {
    if (!confirm('Supprimer ce poste de garde ?')) return;
    try { await shiftsApi.remove(id); setVersion(v => v + 1); }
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
          onRemove={remove} canRemove={(s) => canEditService(s.service_name)}/>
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
                      {canEditService(s.service_name) && <button className="btn btn-danger btn-sm" onClick={() => remove(s.id)}>Suppr.</button>}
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
