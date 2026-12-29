import { useState } from 'react';
import { assignmentsApi, shiftsApi, staffApi } from '../api/endpoints';
import { SelectField } from '../components/FormModal';
import Icon from '../components/Icon';
import ListCard from '../components/ListCard';
import Person from '../components/Person';
import { useAuth } from '../hooks/useAuth';
import { useFetch } from '../hooks/useFetch';
import { addDays, dateTime, isoDay, mondayOf, parseDay, shortDate, today } from '../lib/dates';
import { matches, personName, rowsOf } from '../lib/rows';

const weekOf = (day) => {
  const monday = mondayOf(parseDay(day));
  return { from_date: isoDay(monday), to_date: isoDay(addDays(monday, 6)) };
};

function AssignmentForm({ shifts, onSaved }) {
  const staff = useFetch(() => staffApi.list({ is_active: true }));
  const [staffId, setStaffId] = useState('');
  const [shiftId, setShiftId] = useState('');
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);
  const people = rowsOf(staff.data);
  const person = people.find(s => String(s.id) === staffId);
  const shift = shifts.find(s => String(s.id) === shiftId);
  const choose = (set) => (e) => { set(e.target.value); setResult(null); };

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true); setResult(null);
    try {
      await assignmentsApi.create({ staff: Number(staffId), shift: Number(shiftId) });
      setResult({ ok: true, messages: ['Affectation enregistrée.'] });
      setStaffId(''); setShiftId('');
      onSaved();
    } catch (err) {
      setResult({ ok: false, messages: err.raw?.violations || [err.message] });
    } finally { setSaving(false); }
  };

  return (
    <form className="card" onSubmit={submit}>
      <h2>Créer une affectation</h2>
      {result && (
        <div className={`alert ${result.ok ? 'alert-success' : 'alert-error'}`} role={result.ok ? 'status' : 'alert'}>
          {!result.ok && <b>Affectation impossible</b>}
          {result.messages.map(m => <p key={m}>{m}</p>)}
        </div>
      )}
      <div className="grid-form" style={{ '--cols': '1fr 1fr', alignItems: 'start' }}>
        <div>
          <SelectField id="as-staff" label="Soignant" required value={staffId} onChange={choose(setStaffId)}
            options={people.map(s => ({ id: s.id, name: `${personName(s)} (${[s.service, ...(s.roles || [])].filter(Boolean).join(', ')})` }))}/>
          {person && <p className="field-note">Contrat : {person.active_contract ? `${person.active_contract.type}, ${person.active_contract.workload_percent} %` : 'aucun'}</p>}
        </div>
        <div>
          <SelectField id="as-shift" label="Garde de la semaine" required value={shiftId} onChange={choose(setShiftId)}
            options={shifts.map(s => ({ id: s.id, name: `${dateTime(s.start_datetime)}, ${s.care_unit_name} (${s.assigned_count}/${s.min_staff})` }))}/>
          {shift && (
            <p className="field-note">
              {shift.service_name}, {shift.shift_type_name} : {shift.assigned_count} affecté(s) pour {shift.min_staff} requis.
              {shift.required_certifications?.length > 0 && ` Certifications exigées : ${shift.required_certifications.map(c => c.certification_name).join(', ')}.`}
            </p>
          )}
        </div>
      </div>
      <button className="btn btn-primary" disabled={saving}>{saving ? 'Vérification…' : 'Affecter le soignant'}</button>
    </form>
  );
}

export default function AssignmentPage() {
  const { canEditService } = useAuth();
  const [day, setDay] = useState(today);
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(50);
  const week = weekOf(day);
  const assignments = useFetch(() => assignmentsApi.list(week), week.from_date);
  const shifts = useFetch(() => shiftsApi.list(week), week.from_date);
  const reload = () => { assignments.reload(); shifts.reload(); };
  const move = (days) => setDay(isoDay(addDays(parseDay(day), days)));

  const remove = async (a) => {
    if (!confirm(`Retirer ${a.staff_name} de cette garde ?`)) return;
    try { await assignmentsApi.remove(a.id); reload(); }
    catch (e) { alert(e.message); }
  };
  const shown = rowsOf(assignments.data).filter(a => matches(`${a.staff_name} ${a.shift_info?.service} ${a.shift_info?.care_unit}`, search))
    .sort((a, b) => (a.shift_info?.start || '').localeCompare(b.shift_info?.start || ''));

  return (
    <div>
      <div className="page-header">
        <div>
          <div className="page-title">Affectations</div>
          <div className="page-sub">Semaine du {shortDate(week.from_date)} au {shortDate(week.to_date)}. Les règles de repos, d'heures et de certification sont vérifiées à chaque ajout.</div>
        </div>
      </div>
      <div className="toolbar">
        <div className="week-nav">
          <button className="icon-btn" onClick={() => move(-7)} aria-label="Semaine précédente"><Icon name="left"/></button>
          <button className="btn btn-ghost" onClick={() => setDay(today())}>Aujourd'hui</button>
          <button className="icon-btn" onClick={() => move(7)} aria-label="Semaine suivante"><Icon name="right"/></button>
        </div>
        <input type="date" aria-label="Aller à une date" value={day} onChange={e => e.target.value && setDay(e.target.value)}/>
        <input aria-label="Rechercher" placeholder="Soignant, service ou unité…" value={search} onChange={e => setSearch(e.target.value)}/>
      </div>

      <AssignmentForm key={week.from_date} shifts={rowsOf(shifts.data).filter(s => canEditService(s.service_name))} onSaved={reload}/>
      <h2 style={{ margin: '24px 0 12px' }}>Affectations de la semaine ({shown.length})</h2>
      <ListCard loading={assignments.loading && !assignments.data} error={assignments.error} total={shown.length} shown={limit}
        onMore={() => setLimit(l => l + 100)} empty="Aucune affectation cette semaine">
        <table className="hp-table">
          <thead><tr><th>Soignant</th><th>Service et unité</th><th>Type</th><th>Début</th><th>Fin</th><th></th></tr></thead>
          <tbody>
            {shown.slice(0, limit).map(a => (
              <tr key={a.id}>
                <td data-label="Soignant"><Person name={a.staff_name}/></td>
                <td data-label="Unité"><div>{a.shift_info?.service}<div className="page-sub">{a.shift_info?.care_unit}</div></div></td>
                <td data-label="Type">{a.shift_info?.type}</td>
                <td data-label="Début">{dateTime(a.shift_info?.start)}</td>
                <td data-label="Fin">{dateTime(a.shift_info?.end)}</td>
                <td style={{ textAlign: 'right' }}>
                  {canEditService(a.shift_info?.service) && <button className="btn btn-danger btn-sm" onClick={() => remove(a)}>Retirer</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ListCard>
    </div>
  );
}
