import { Link } from 'react-router-dom';
import { refApi } from '../api/endpoints';
import DayDial from '../components/DayDial';
import Icon from '../components/Icon';
import { isDemo, useAuth } from '../hooks/useAuth';
import { useFetch } from '../hooks/useFetch';
import { dayLabel, hour, parseDay, periodOfShift, wallDate } from '../lib/dates';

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

/** Soignant : sa prochaine garde, sa semaine, son équipe. */
function PersonalDashboard({ data }) {
  const next = data.my_shifts[0];
  const nextDay = next?.start.slice(0, 10);
  const when = nextDay === data.today ? "aujourd'hui" : next && dayLabel(parseDay(nextDay));
  // Les heures de la prochaine garde, qui peut passer minuit
  const onDuty = next && wallDate(next.start) <= new Date();
  const from = next ? Number(next.start.slice(11, 13)) : 0;
  const length = next ? Math.round((new Date(next.end) - new Date(next.start)) / 3600000) : 0;
  const hours = Array.from({ length: 24 }, (_, h) => ((h - from + 24) % 24 < length ? 1 : 0));

  return (
    <div>
      <section className="hero">
        <div className="hero-text">
          <p className="hero-date">{dayLabel(parseDay(data.today))}</p>
          <h1>{!next ? 'Aucune garde prévue pour vous.' : onDuty ? `Vous êtes de garde jusqu'à ${hour(next.end)}.` : `Votre prochaine garde : ${when}, ${hour(next.start)}.`}</h1>
          {next && <p className="hero-place">{next.care_unit}, {next.service}</p>}
          <dl className="facts">
            <div><dt>Gardes sur 7 jours</dt><dd>{data.week_shifts.length}</dd></div>
            <div><dt>Heures sur 7 jours</dt><dd>{String(data.week_hours).replace('.', ',')} h</dd></div>
            <div><dt>Gardes sur 30 jours</dt><dd>{data.month_count}</dd></div>
          </dl>
          <div className="hero-actions">
            <Link className="btn btn-saffron" to="/gardes">Voir mes gardes</Link>
          </div>
        </div>
        {next && <DayDial hours={hours} center={{ value: hour(next.start), label: `jusqu'à ${hour(next.end)}` }}/>}
      </section>

      <section className="card my-week">
        <h2>Ma semaine</h2>
        <ol>
          {data.week.map(d => {
            const shifts = data.week_shifts.filter(s => s.start.slice(0, 10) === d);
            return (
              <li key={d} className={d === data.today ? 'today' : ''}>
                <span className="my-day">{dayLabel(parseDay(d), { weekday: 'short' })} <b>{parseDay(d).getDate()}</b></span>
                {shifts.map(s => (
                  <Link key={s.id} to={`/gardes?date=${d}`} className={`my-shift edge-${periodOfShift(s)}`}>
                    <b>{hour(s.start)} – {hour(s.end)}</b><span>{s.care_unit}</span>
                  </Link>
                ))}
                {shifts.length === 0 && <span className="my-rest">Repos</span>}
              </li>
            );
          })}
        </ol>
      </section>

      <div className="dash-grid">
        <section className="card">
          <h2>Mes prochaines gardes</h2>
          <ul className="plain">
            {data.my_shifts.map(s => <ShiftRow key={s.id} shift={s}><span className="badge badge-gray">{s.service}</span></ShiftRow>)}
          </ul>
          {!next && <p className="empty">Votre cadre n'a pas encore publié de garde pour vous.</p>}
        </section>
        <section className="card">
          <h2>{onDuty ? 'De garde avec vous' : 'Avec vous à la prochaine garde'}</h2>
          <ul className="plain people">
            {data.team.slice(0, 6).map((name, i) => <li key={i}>{name}</li>)}
          </ul>
          {data.team.length > 6 && <p className="empty">et {data.team.length - 6} autres</p>}
          {data.team.length === 0 && <p className="empty">Personne d'autre pour le moment.</p>}
        </section>
        <section className="card">
          <h2>Mes absences</h2>
          <ul className="plain services">
            {data.absences.map(a => <li key={a.id}><span>{a.type}</span><span>{shortDate(a.start)} – {shortDate(a.end)}</span></li>)}
          </ul>
          {data.absences.length === 0 && <p className="empty">Aucune absence en cours ou à venir.</p>}
        </section>
        <ToFollow data={data} personal/>
      </div>
    </div>
  );
}

function Coverage({ days }) {
  const busiest = Math.max(...days.map(d => d.total), 1);
  return (
    <section className="card">
      <h2>Couverture des 7 prochains jours</h2>
      <ul className="legend">
        <li><i className="swatch s-ok"/>Couvertes</li>
        <li><i className="swatch s-missing"/>À couvrir</li>
      </ul>
      <ul className="coverage">
        {days.map(d => {
          const text = `${d.total - d.uncovered} couvertes sur ${d.total}`;
          return (
            <li key={d.date}>
              <Link to={`/gardes?date=${d.date}`} title={text} aria-label={`${dayLabel(parseDay(d.date))} : ${text}`}>
                <span className="coverage-day">{dayLabel(parseDay(d.date), { weekday: 'short', day: 'numeric' })}</span>
                <span className="coverage-bar">
                  {d.total > d.uncovered && <i className="s-ok" style={{width:`${(d.total - d.uncovered) / busiest * 100}%`}}/>}
                  {d.uncovered > 0 && <i className="s-missing" style={{width:`${d.uncovered / busiest * 100}%`}}/>}
                </span>
                <span className="coverage-count">{d.uncovered > 0 ? `${d.uncovered} à couvrir` : d.total > 0 ? 'Complet' : 'Aucune garde'}</span>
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
  const { isAdmin } = useAuth();
  const own = data.scope === 'service';
  const missing = data.gardes_non_couvertes_7j;
  const lastDay = dayLabel(parseDay(data.coverage[6].date), { weekday: 'long' });
  const headline = missing > 0
    ? `${plural(missing, 'garde', 'gardes')} à couvrir d'ici ${lastDay}.`
    : data.gardes_cette_semaine > 0 ? 'Toutes les gardes sont couvertes cette semaine.' : 'Aucune garde prévue cette semaine.';

  return (
    <div>
      <section className="hero">
        <div className="hero-text">
          <p className="hero-date">{dayLabel(parseDay(data.today))}</p>
          <p className="hero-scope">{own ? data.services.map(s => s.name).join(', ') : "Tout l'hôpital"}</p>
          <h1>{headline}</h1>
          <dl className="facts">
            <div><dt>{own ? 'Dans votre équipe' : 'Soignants actifs'}</dt><dd>{data.total_staff_actif}</dd></div>
            <div><dt>Absents aujourd'hui</dt><dd>{data.absents_aujourd_hui}</dd></div>
            <div><dt>Gardes sur 7 jours</dt><dd>{data.gardes_cette_semaine}</dd></div>
          </dl>
          <div className="hero-actions">
            <Link className="btn btn-saffron" to="/gardes">Ouvrir le calendrier</Link>
            {missing > 0 && <Link className="btn btn-onnight" to="/planning">Remplir automatiquement</Link>}
          </div>
        </div>
        <DayDial hours={data.staff_by_hour}/>
      </section>

      <div className="dash-grid">
        {!own && (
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
        <Coverage days={data.coverage}/>
        <section className="card">
          <h2>Gardes à couvrir en priorité</h2>
          <ul className="plain">
            {data.uncovered.map(s => (
              <ShiftRow key={s.id} shift={s}><span className="badge badge-red">manque {s.missing}</span></ShiftRow>
            ))}
          </ul>
          {data.uncovered.length === 0 && <p className="empty">Rien à couvrir cette semaine.</p>}
        </section>
        {own && (
          <section className="card">
            <h2>Absents de l'équipe aujourd'hui</h2>
            <ul className="plain services">
              {data.absent_staff.map(a => <li key={a.id}><span>{a.name}</span><span className="count">{a.type}, jusqu'au {shortDate(a.end)}</span></li>)}
            </ul>
            {data.absent_staff.length === 0 && <p className="empty">Toute l'équipe est disponible.</p>}
          </section>
        )}
        <div>
          <ToFollow data={data}/>
          {isAdmin && !isDemo && <Link className="btn btn-ghost admin-link" to="/comptes">Gérer les comptes</Link>}
        </div>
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
