import { Link } from 'react-router-dom';
import { Band, Kpi } from '../components/Band';
import { Columns, Donut, Legend, Tile } from '../components/charts';
import Icon from '../components/Icon';
import Person from '../components/Person';
import Timeline from '../components/Timeline';
import { isDemo, useAuth } from '../hooks/useAuth';
import { dayLabel, hour, hoursOn, isoDay, mondayOf, parseDay, PERIODS, periodOfShift, wallDate } from '../lib/dates';
import { groupBy, number, sum } from '../lib/report';

const short = (iso) => dayLabel(parseDay(iso), { day: 'numeric', month: 'short' });
const hoursOf = (s) => (new Date(s.end) - new Date(s.start)) / 3600000;
const LEGEND = Object.entries(PERIODS).map(([k, p]) => [p.label, `var(--${k})`]);

/** Soignant : uniquement ses gardes, son équipe et son dossier. */
export default function PersonalReport({ data }) {
  const { user } = useAuth();
  const next = data.my_shifts[0];
  const nextDay = next?.start.slice(0, 10);
  const when = nextDay === data.today ? "aujourd'hui" : next && dayLabel(parseDay(nextDay), { weekday: 'long', day: 'numeric', month: 'long' });
  const onDuty = next && wallDate(next.start) <= new Date();
  const month = data.month_shifts.map(s => ({ ...s, period: periodOfShift(s) }));
  const byPeriod = groupBy(month, s => s.period);
  const weeks = [...groupBy(month, s => isoDay(mondayOf(parseDay(s.start.slice(0, 10)))))].map(([key, list]) => ({
    key, label: short(key), title: `Semaine du ${short(key)}`, note: `${number(sum(list, hoursOf))} h`,
    parts: Object.entries(PERIODS).reverse().map(([k, p]) => ({ name: `h ${p.label.toLowerCase()}`, value: sum(list.filter(s => s.period === k), hoursOf), color: `var(--${k})` })),
  }));
  const week = data.week.map(d => ({
    key: d, label: dayLabel(parseDay(d), { weekday: 'long' }), sub: dayLabel(parseDay(d), { day: 'numeric', month: 'long' }),
    current: d === data.duty_day, empty: 'Repos',
    bars: data.week_shifts.flatMap(s => {
      const at = hoursOn(d, s.start, s.end);
      return at ? [{ ...at, id: s.id, period: periodOfShift(s), text: s.care_unit, to_: `/gardes?date=${s.start.slice(0, 10)}`, title: `${s.care_unit}, de ${hour(s.start)} à ${hour(s.end)}` }] : [];
    }),
  }));
  const todo = [
    [data.certifications_expired, 'certification(s) expirée(s)', '/certifications?statut=expired', 'alert'],
    [data.certifications_soon, 'certification(s) à renouveler sous 60 jours', '/certifications?statut=soon', 'badge'],
    [isDemo ? 0 : data.training_requests, 'demande(s) de formation en attente', '/formations', 'book'],
  ].filter(([n]) => n > 0);

  return (
    <div className="report">
      <Band title={`Bonjour ${user.staff_name?.split(' ')[0] || user.username}`} sub={dayLabel(parseDay(data.today))}
        actions={<Link className="btn btn-band" to="/gardes"><Icon name="calendar" size={18}/>Mes gardes</Link>}/>
      <div className="kpis kpis-personal">
        <Kpi label={onDuty ? 'Vous êtes de garde' : 'Prochaine garde'} value={next ? `${hour(next.start)} → ${hour(next.end)}` : 'Aucune'}
          note={next ? `${when}, ${next.care_unit}` : 'dans les 30 jours'}/>
        <Kpi label="Gardes sur 7 jours" value={data.week_shifts.length}/>
        <Kpi label="Heures sur 7 jours" value={number(data.week_hours, 1)} unit="h"/>
        <Kpi label="Gardes sur 30 jours" value={month.length}/>
        <Kpi label="Dont nuits" value={byPeriod.get('night')?.length || 0}/>
      </div>
      <div className="tiles">
        <Tile title="Ma semaine" className="w9" note={<Legend items={LEGEND}/>}><Timeline rows={week} label="Jour"/></Tile>
        <Tile title={onDuty ? 'De garde avec vous' : 'Avec vous à la prochaine garde'} className="w3" note={data.team.length > 0 && number(data.team.length)}>
          <ul className="plain crew-list">{data.team.map((n, i) => <li key={i}><Person name={n}/></li>)}</ul>
          {data.team.length === 0 && <p className="empty">Personne d'autre pour le moment.</p>}
        </Tile>
        <Tile title="Mes heures par semaine" className="w5"><Columns rows={weeks}/>{weeks.length === 0 && <p className="empty">Aucune garde prévue.</p>}</Tile>
        <Tile title="Mes gardes sur 30 jours" className="w4">
          <Donut unit="gardes" rows={Object.entries(PERIODS).map(([key, p]) => ({ key, label: p.label, value: byPeriod.get(key)?.length || 0, color: `var(--${key})` }))}/>
        </Tile>
        <Tile title="Mon dossier" className="w3">
          <ul className="plain">
            {todo.map(([n, text, to, icon]) => <li key={to}><Link className="task" to={to}><Icon name={icon}/><span><b>{n}</b> {text}</span></Link></li>)}
            {data.absences.map(a => <li key={a.id} className="task"><Icon name="away"/><span><b>{a.type}</b>, du {short(a.start)} au {short(a.end)}</span></li>)}
          </ul>
          {todo.length + data.absences.length === 0 && <p className="empty">Tout est à jour, aucune absence prévue.</p>}
        </Tile>
      </div>
    </div>
  );
}
