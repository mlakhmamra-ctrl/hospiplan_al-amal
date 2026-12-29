import { useEffect, useState } from 'react';
import { assignmentsApi } from '../api/endpoints';
import { addDays, dayLabel, hour, isoDay, PERIODS, periodOfShift, wallDate } from '../lib/dates';
import { rowsOf } from '../lib/rows';
import Icon from './Icon';
import Person from './Person';

/** Détail d'une garde : équipe, horaires et certifications. */
function ShiftDetail({ shift, onClose, onRemove }) {
  const [team, setTeam]   = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    assignmentsApi.list({ shift: shift.id })
      .then(r => setTeam(rowsOf(r.data).filter(a => a.shift === shift.id)))
      .catch(e => setError(e.message));
    const esc = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [shift.id, onClose]);

  const period = periodOfShift(shift);
  const missing = shift.min_staff - shift.assigned_count;
  return (
    <div className="modal-overlay sheet-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={shift.care_unit_name}>
        <button className="icon-btn modal-close" onClick={onClose} aria-label="Fermer" autoFocus><Icon name="close"/></button>
        <span className={`period-tag edge-${period}`}><Icon name={PERIODS[period].icon} size={16}/>{shift.shift_type_name}</span>
        <div className="modal-title">{shift.care_unit_name}</div>
        <p className="page-sub">{shift.service_name} · {dayLabel(wallDate(shift.start_datetime))}, de {hour(shift.start_datetime)} à {hour(shift.end_datetime)}</p>
        <p style={{margin:'14px 0'}}>
          <span className={`badge ${missing > 0 ? 'badge-red' : 'badge-teal'}`}>{missing > 0 ? `Manque ${missing}` : 'Couverte'}</span>{' '}
          {shift.assigned_count} affecté(s), minimum {shift.min_staff}{shift.max_staff ? `, maximum ${shift.max_staff}` : ''}
        </p>
        {shift.required_certifications?.length > 0 && (
          <p style={{marginBottom:14}}>Certifications exigées : {shift.required_certifications.map(c => c.certification_name).join(', ')}</p>
        )}
        <h2>Équipe</h2>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        {!team && !error && <div className="skeleton" style={{height:60}}/>}
        {team?.length === 0 && <p className="empty">Personne n'est encore affecté.</p>}
        <ul className="team">{team?.map(a => <li key={a.id}><Person name={a.staff_name}/></li>)}</ul>
        {onRemove && (
          <div className="form-actions"><button className="btn btn-danger" onClick={() => onRemove(shift.id)}>Supprimer la garde</button></div>
        )}
      </div>
    </div>
  );
}

function Chip({ shift, mine, onOpen }) {
  const period = periodOfShift(shift);
  const missing = shift.assigned_count < shift.min_staff;
  return (
    <button className={`chip edge-${period} ${missing ? 'missing' : ''} ${mine ? 'mine' : ''}`} onClick={() => onOpen(shift)}
      aria-label={`${shift.care_unit_name}, ${shift.shift_type_name}, ${shift.assigned_count} sur ${shift.min_staff}${mine ? ', ma garde' : ''}`}>
      <Icon name={PERIODS[period].icon} size={15}/>
      <span className="chip-hour">{hour(shift.start_datetime)}<em> – {hour(shift.end_datetime)}</em></span>
      <span className="chip-count">{shift.assigned_count}/{shift.min_staff}</span>
    </button>
  );
}

export default function ShiftCalendar({ monday, day, onDay, shifts, mine, onRemove, canRemove }) {
  const [openId, setOpenId] = useState(null);
  const [close] = useState(() => () => setOpenId(null));
  const days = [...Array(7)].map((_, i) => addDays(monday, i));
  const today = isoDay(new Date());
  const open = shifts.find(s => s.id === openId);

  // unité -> jour -> gardes
  const units = new Map();
  for (const s of shifts) {
    const key = s.care_unit;
    if (!units.has(key)) units.set(key, { name: s.care_unit_name, service: s.service_name, days: {} });
    (units.get(key).days[s.start_datetime.slice(0, 10)] ??= []).push(s);
  }
  const rows = [...units.entries()].sort(([, a], [, b]) => a.service.localeCompare(b.service) || a.name.localeCompare(b.name));
  const missingOn = (d) => shifts.filter(s => s.start_datetime.startsWith(d) && s.assigned_count < s.min_staff).length;

  return (
    <>
      {open && <ShiftDetail shift={open} onClose={close} onRemove={canRemove(open) ? onRemove : null}/>}
      <div className="calendar" role="table" aria-label="Gardes de la semaine">
        <div className="cal-row cal-head" role="row">
          <div role="columnheader" className="cal-unit">Unité</div>
          {days.map(d => {
            const iso = isoDay(d), n = missingOn(iso);
            return (
              <div role="columnheader" key={iso} className={iso === day ? 'selected' : ''}>
                <button className={`cal-day ${iso === today ? 'today' : ''}`} onClick={() => onDay(iso)} aria-pressed={iso === day}>
                  <span>{dayLabel(d, { weekday: 'short' })}</span><b>{d.getDate()}</b>
                  {n > 0 && <i aria-label={`${n} à couvrir`}>{n}</i>}
                </button>
              </div>
            );
          })}
        </div>
        {rows.map(([id, unit]) => (
          <div className="cal-row" role="row" key={id}>
            <div role="rowheader" className="cal-unit"><b>{unit.name}</b><small>{unit.service}</small></div>
            {days.map(d => {
              const iso = isoDay(d);
              return (
                <div role="cell" key={iso} className={`cal-cell ${iso === day ? 'selected' : ''} ${iso === today ? 'today' : ''}`}>
                  {(unit.days[iso] || []).map(s => <Chip key={s.id} shift={s} mine={mine.has(s.id)} onOpen={() => setOpenId(s.id)}/>)}
                </div>
              );
            })}
          </div>
        ))}
        {rows.length === 0 && <p className="empty" style={{padding:32,textAlign:'center'}}>Aucune garde cette semaine.</p>}
      </div>
    </>
  );
}
