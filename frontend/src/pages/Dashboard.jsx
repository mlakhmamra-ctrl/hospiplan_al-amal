import { Link } from 'react-router-dom';
import { refApi } from '../api/endpoints';
import Icon from '../components/Icon';
import { Avatar } from '../components/Person';
import Timeline from '../components/Timeline';
import { isDemo, useAuth } from '../hooks/useAuth';
import { useFetch } from '../hooks/useFetch';
import { dayLabel, hour, hoursOn, parseDay, PERIODS, periodOfShift, wallDate } from '../lib/dates';

const CRITICALITY = { 1: ['badge-gray', 'Normal'], 2: ['badge-amber', 'Élevé'], 3: ['badge-red', 'Critique'] };
const shortDate = (iso) => dayLabel(parseDay(iso), { day: 'numeric', month: 'long' });
const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

function Task({ to, icon, tone, count, children }) {
  return (
    <li>
      <Link to={to} className="task">
        <span className={`task-icon ${tone}`}><Icon name={icon}/></span>
        <span><b>{count}</b> {children}</span>
        <Icon name="right" size={18}/>
      </Link>
    </li>
  );
}

function ShiftRow({ shift, children }) {
  return (
    <li>
      <Link className={`shift-row edge-${periodOfShift(shift)}`} to={`/gardes?date=${shift.start.slice(0, 10)}`}>
        <span>
          <b>{shift.care_unit}</b>
          <small>{dayLabel(parseDay(shift.start.slice(0, 10)))}, {hour(shift.start)}</small>
        </span>
        {children}
      </Link>
    </li>
  );
}

function ToFollow({ data, personal }) {
  const { certifications_expired: expired, certifications_soon: soon } = data;
  const requests = isDemo ? 0 : data.training_requests;
  return (
    <section className="card">
      <h2>À suivre</h2>
      <ul className="plain">
        {expired > 0 && <Task to="/certifications?statut=expired" icon="alert" tone="bad" count={expired}>{expired > 1 ? 'certifications expirées' : 'certification expirée'}</Task>}
        {soon > 0 && <Task to="/certifications?statut=soon" icon="badge" tone="warn" count={soon}>{soon > 1 ? 'certifications expirent' : 'certification expire'} sous 60 jours</Task>}
        {requests > 0 && <Task to="/formations" icon="book" tone="info" count={requests}>{requests > 1 ? 'demandes' : 'demande'} de formation {personal ? 'en attente de réponse' : 'à traiter'}</Task>}
      </ul>
      {expired + soon + requests === 0 && <p className="empty">Tout est à jour.</p>}
    </section>
  );
}

function Stat({ icon, label, value, hint, to, tone = '' }) {
  return (
    <Link to={to} className={`stat ${tone}`}>
      <span className="stat-top">{label}<Icon name={icon} size={18}/></span>
      <b>{value}</b>
      <small>{hint}</small>
    </Link>
  );
}

function PeriodLegend({ missing }) {
  return (
    <ul className="legend">
      {Object.entries(PERIODS).map(([k, p]) => <li key={k}><i className={`swatch p-${k}`}/>{p.label}</li>)}
      {missing && <li><i className="swatch s-missing"/>À couvrir</li>}
    </ul>
  );
}

const DayTitle = ({ today, children }) => (
  <div className="page-header">
    <div className="date-tile" aria-hidden="true"><small>{dayLabel(parseDay(today), { month: 'short' })}</small><b>{parseDay(today).getDate()}</b></div>
    {children}
  </div>
);

/** Soignant : sa prochaine garde, sa semaine, son équipe. */
function PersonalDashboard({ data }) {
  const { user } = useAuth();
  const next = data.my_shifts[0];
  const nextDay = next?.start.slice(0, 10);
  const when = nextDay === data.today ? "Aujourd'hui" : next && dayLabel(parseDay(nextDay));
  const onDuty = next && wallDate(next.start) <= new Date();
  const week = data.week.map(d => ({
    key: d, label: dayLabel(parseDay(d), { weekday: 'long' }), sub: dayLabel(parseDay(d), { day: 'numeric', month: 'long' }),
    current: d === data.duty_day, empty: 'Repos',
    bars: data.week_shifts.flatMap(s => {
      const at = hoursOn(d, s.start, s.end);
      return at ? [{
        ...at, id: s.id, period: periodOfShift(s), text: s.care_unit, to_: `/gardes?date=${s.start.slice(0, 10)}`,
        title: `${s.care_unit}, de ${hour(s.start)} à ${hour(s.end)}`,
      }] : [];
    }),
  }));

  return (
    <div>
      <DayTitle today={data.today}>
        <div className="grow">
          <h1 className="page-title">Bonjour {user.staff_name?.split(' ')[0] || user.username}</h1>
          <p className="page-sub first-cap">{dayLabel(parseDay(data.today))}</p>
        </div>
        <Link className="btn btn-primary" to="/gardes">Voir mes gardes</Link>
      </DayTitle>

      <div className="next-grid">
        <section className={`card next-shift ${next ? `edge-${periodOfShift(next)}` : ''}`}>
          <p className="next-kicker">{!next ? 'Prochaine garde' : onDuty ? <><i className="live"/>Vous êtes de garde</> : 'Prochaine garde'}</p>
          {next ? (
            <>
              <p className="next-hours">{hour(next.start)} <span>→</span> {hour(next.end)}</p>
              <p className="first-cap"><b>{when}</b> · {next.care_unit}, {next.service}</p>
              {data.team.length > 0 && (
                <div className="crew">
                  <span className="crew-faces">{data.team.slice(0, 5).map((n, i) => <span key={i} title={n}><Avatar name={n}/></span>)}</span>
                  <span>avec {data.team.slice(0, 2).join(', ')}{data.team.length > 2 && ` et ${plural(data.team.length - 2, 'autre', 'autres')}`}</span>
                </div>
              )}
            </>
          ) : <p className="empty">Aucune garde prévue pour vous dans les 30 jours.</p>}
        </section>
        <Stat icon="calendar" label="Gardes sur 7 jours" value={data.week_shifts.length} hint={`${data.month_count} sur 30 jours`} to="/gardes"/>
        <Stat icon="clock" label="Heures sur 7 jours" value={`${String(data.week_hours).replace('.', ',')} h`} hint="gardes planifiées" to="/gardes"/>
      </div>

      <section className="card">
        <div className="card-head"><h2>Ma semaine</h2><PeriodLegend/></div>
        <Timeline rows={week} label="Jour"/>
      </section>

      <div className="dash-grid">
        <section className="card">
          <h2>Mes absences</h2>
          <ul className="plain services">
            {data.absences.map(a => <li key={a.id}><span>{a.type}</span><span className="count">{shortDate(a.start)} – {shortDate(a.end)}</span></li>)}
          </ul>
          {data.absences.length === 0 && <p className="empty">Aucune absence en cours ou à venir.</p>}
        </section>
        <ToFollow data={data} personal/>
      </div>
    </div>
  );
}

/** Histogramme empilé des 7 jours : couvertes en gris, à couvrir en rouge. */
function Coverage({ days }) {
  const busiest = Math.max(...days.map(d => d.total), 1);
  return (
    <section className="card">
      <div className="card-head">
        <h2>Couverture des 7 prochains jours</h2>
        <ul className="legend">
          <li><i className="swatch s-ok"/>Couvertes</li>
          <li><i className="swatch s-missing"/>À couvrir</li>
        </ul>
      </div>
      <ul className="columns">
        {days.map(d => {
          const text = `${d.total - d.uncovered} couvertes sur ${d.total}`;
          return (
            <li key={d.date}>
              <Link to={`/gardes?date=${d.date}`} title={text} aria-label={`${dayLabel(parseDay(d.date))} : ${text}`}>
                <span className={d.uncovered > 0 ? 'count-bad' : 'count'}>{d.uncovered > 0 ? d.uncovered : d.total > 0 ? <Icon name="check" size={16}/> : '—'}</span>
                <span className="column">
                  {d.uncovered > 0 && <i className="s-missing" style={{ height: `${d.uncovered / busiest * 100}%` }}/>}
                  {d.total > d.uncovered && <i className="s-ok" style={{ height: `${(d.total - d.uncovered) / busiest * 100}%` }}/>}
                </span>
                <span className="column-day">{dayLabel(parseDay(d.date), { weekday: 'short' })} <b>{parseDay(d.date).getDate()}</b></span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Administrateur : tout l'hôpital. Cadre : les services qu'il dirige. */
function ManagerDashboard({ data }) {
  const own = data.scope === 'service';
  const missing = data.gardes_non_couvertes_7j;
  const units = new Map();
  for (const s of data.today_shifts) {
    const key = `${s.service}/${s.care_unit}`;
    if (!units.has(key)) units.set(key, { key, label: s.care_unit, sub: s.service, bars: [] });
    const short = s.min_staff - s.assigned;
    units.get(key).bars.push({
      ...hoursOn(data.duty_day, s.start, s.end), id: s.id, period: periodOfShift(s), missing: short > 0,
      text: short > 0 ? `manque ${short}` : `${s.assigned} en poste`,
      title: `${s.care_unit}, de ${hour(s.start)} à ${hour(s.end)} : ${s.assigned} affecté(s) pour ${s.min_staff} requis`,
      to_: `/gardes?date=${s.start.slice(0, 10)}&service=${encodeURIComponent(s.service)}`,
    });
  }

  return (
    <div>
      <DayTitle today={data.today}>
        <div className="grow">
          <h1 className="page-title">{own ? data.services.map(s => s.name).join(', ') : "Tout l'hôpital"}</h1>
          <p className="page-sub first-cap">{dayLabel(parseDay(data.today))}</p>
        </div>
        <Link className="btn btn-ghost" to="/gardes">Ouvrir le calendrier</Link>
        {missing > 0 && <Link className="btn btn-primary" to="/planning"><Icon name="spark" size={18}/>Remplir automatiquement</Link>}
      </DayTitle>

      <div className="stats">
        <Stat icon={missing > 0 ? 'alert' : 'check'} tone={missing > 0 ? 'bad' : 'good'} label="Gardes à couvrir" value={missing}
          hint={`sur ${data.gardes_cette_semaine} dans les 7 jours`} to="/gardes"/>
        <Stat icon="people" label="En poste maintenant" value={data.on_duty} hint={`${data.total_staff_actif} soignants actifs`} to="/soignants"/>
        <Stat icon="away" label="Absents aujourd'hui" value={data.absents_aujourd_hui} hint={own ? 'dans votre équipe' : 'tous services'} to="/absences"/>
        <Stat icon="badge" label="Certifications expirées" value={data.certifications_expired} hint={`${data.certifications_soon} de plus sous 60 jours`} to="/certifications?statut=expired"/>
      </div>

      <section className="card">
        <div className="card-head"><h2>{data.duty_day === data.today ? "La journée de garde, heure par heure" : 'La garde de nuit en cours'}</h2><PeriodLegend missing/></div>
        <Timeline rows={[...units.values()]} label="Unité" nowIn="all"/>
        {units.size === 0 && <p className="empty">Aucune garde aujourd'hui.</p>}
      </section>

      <div className="dash-grid">
        <Coverage days={data.coverage}/>
        <section className="card">
          <h2>À couvrir en priorité</h2>
          <ul className="plain">
            {data.uncovered.slice(0, 5).map(s => (
              <ShiftRow key={s.id} shift={s}><span className="badge badge-red">manque {s.missing}</span></ShiftRow>
            ))}
          </ul>
          {data.uncovered.length === 0 && <p className="empty">Rien à couvrir cette semaine.</p>}
        </section>
        {own ? (
          <section className="card">
            <h2>Absents de l'équipe aujourd'hui</h2>
            <ul className="plain services">
              {data.absent_staff.map(a => <li key={a.id}><span>{a.name}</span><span className="count">{a.type}, jusqu'au {shortDate(a.end)}</span></li>)}
            </ul>
            {data.absent_staff.length === 0 && <p className="empty">Toute l'équipe est disponible.</p>}
          </section>
        ) : (
          <section className="card">
            <h2>Situation par service</h2>
            <ul className="plain services">
              {data.services.map(s => (
                <li key={s.id}>
                  <span>
                    <Link to={`/gardes?service=${encodeURIComponent(s.name)}`}>{s.name}</Link>{' '}
                    {s.criticality_level > 1 && <span className={`badge ${CRITICALITY[s.criticality_level][0]}`}>{CRITICALITY[s.criticality_level][1]}</span>}
                  </span>
                  <span className={s.uncovered > 0 ? 'count-bad' : 'count'}>
                    {s.total === 0 ? 'Aucune garde' : s.uncovered > 0 ? `${s.uncovered} à couvrir sur ${s.total}` : `${s.total} couvertes`}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <ToFollow data={data}/>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { data, loading, error } = useFetch(() => refApi.dashboard());
  if (loading) return <div className="skeleton" style={{height:380}}/>;
  if (error) return <div className="alert alert-error" role="alert">Impossible de charger le tableau de bord : {error}</div>;
  return data.scope === 'personal' ? <PersonalDashboard data={data}/> : <ManagerDashboard data={data}/>;
}
