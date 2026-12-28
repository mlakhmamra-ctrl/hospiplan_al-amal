import { Link } from 'react-router-dom';
import { refApi } from '../api/endpoints';
import DayDial from '../components/DayDial';
import Icon from '../components/Icon';
import { isDemo, useAuth } from '../hooks/useAuth';
import { useFetch } from '../hooks/useFetch';
import { dayLabel, hour, parseDay, periodOfShift, wallDate } from '../lib/dates';

const CRITICALITY = { 1: ['badge-gray', 'Normal'], 2: ['badge-amber', 'Élevé'], 3: ['badge-red', 'Critique'] };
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

export default function Dashboard() {
  const { data, loading, error } = useFetch(() => refApi.dashboard());
  const { user, isManager } = useAuth();

  if (loading) return <div className="skeleton" style={{height:380}}/>;
  if (error) return <div className="alert alert-error" role="alert">Impossible de charger le tableau de bord : {error}</div>;

  const missing = data.gardes_non_couvertes_7j;
  const next = data.my_shifts.find(s => wallDate(s.end) > new Date());
  const headline = !isManager
    ? (next ? `Votre prochaine garde : ${dayLabel(parseDay(next.start.slice(0, 10)))}, ${hour(next.start)}.` : 'Aucune garde prévue pour vous.')
    : missing === 0
      ? 'Toutes les gardes sont couvertes cette semaine.'
      : `${plural(missing, 'garde', 'gardes')} à couvrir d'ici ${dayLabel(parseDay(data.coverage[6].date), { weekday: 'long' })}.`;
  const busiest = Math.max(...data.coverage.map(d => d.total), 1);

  return (
    <div>
      <section className="hero">
        <div className="hero-text">
          <p className="hero-date">{dayLabel(parseDay(data.today))}</p>
          <h1>{headline}</h1>
          <dl className="facts">
            <div><dt>Soignants actifs</dt><dd>{data.total_staff_actif}</dd></div>
            <div><dt>Absents aujourd'hui</dt><dd>{data.absents_aujourd_hui}</dd></div>
            <div><dt>Gardes sur 7 jours</dt><dd>{data.gardes_cette_semaine}</dd></div>
          </dl>
          <div className="hero-actions">
            <Link className="btn btn-saffron" to="/gardes">Ouvrir le calendrier</Link>
            {isManager && missing > 0 && <Link className="btn btn-onnight" to="/planning">Remplir automatiquement</Link>}
          </div>
        </div>
        <DayDial hours={data.staff_by_hour}/>
      </section>

      <div className="dash-grid">
        <section className="card">
          <h2>Couverture des 7 prochains jours</h2>
          <ul className="legend">
            <li><i className="swatch s-ok"/>Couvertes</li>
            <li><i className="swatch s-missing"/>À couvrir</li>
          </ul>
          <ul className="coverage">
            {data.coverage.map(d => {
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

        <section className="card">
          {user.staff ? (
            <>
              <h2>Mes prochaines gardes</h2>
              <ul className="plain">
                {data.my_shifts.map(s => <ShiftRow key={s.id} shift={s}><span className="badge badge-gray">{s.shift_type}</span></ShiftRow>)}
              </ul>
              {data.my_shifts.length === 0 && <p className="empty">Aucune garde prévue pour vous.</p>}
            </>
          ) : (
            <>
              <h2>Gardes à couvrir en priorité</h2>
              <ul className="plain">
                {data.uncovered.map(s => (
                  <ShiftRow key={s.id} shift={s}><span className="badge badge-red">manque {s.missing}</span></ShiftRow>
                ))}
              </ul>
              {data.uncovered.length === 0 && <p className="empty">Rien à couvrir cette semaine.</p>}
            </>
          )}
        </section>

        <section className="card">
          <h2>À suivre</h2>
          <ul className="plain">
            {data.certifications_expired > 0 && <Task to="/certifications?statut=expired" icon="alert" tone="bad" count={data.certifications_expired}>{data.certifications_expired > 1 ? 'certifications expirées' : 'certification expirée'}</Task>}
            {data.certifications_soon > 0 && <Task to="/certifications?statut=soon" icon="badge" tone="warn" count={data.certifications_soon}>{data.certifications_soon > 1 ? 'certifications expirent' : 'certification expire'} sous 60 jours</Task>}
            {!isDemo && data.training_requests > 0 && <Task to="/formations" icon="book" tone="info" count={data.training_requests}>{data.training_requests > 1 ? 'demandes' : 'demande'} de formation en attente</Task>}
          </ul>
          {data.certifications_expired + data.certifications_soon + data.training_requests === 0 && <p className="empty">Tout est à jour.</p>}
        </section>

        <section className="card">
          <h2>Services</h2>
          <ul className="plain services">
            {data.services.map(s => (
              <li key={s.id}>
                <Link to={`/gardes?service=${encodeURIComponent(s.name)}`}>{s.name}</Link>
                <span className={`badge ${CRITICALITY[s.criticality_level][0]}`}>{CRITICALITY[s.criticality_level][1]}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
