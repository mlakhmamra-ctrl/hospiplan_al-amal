import { Link } from 'react-router-dom';
import { Face, Moment } from '../components/drawings';
import Icon from '../components/Icon';
import Person from '../components/Person';
import { isDemo, useAuth } from '../hooks/useAuth';
import { dayLabel, hour, parseDay, periodOfShift, wallDate } from '../lib/dates';

const short = (iso) => dayLabel(parseDay(iso), { day: 'numeric', month: 'long' });
const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

/** Soignant : quand il travaille, avec qui, et ce qu'il doit faire. */
export default function PersonalHome({ data }) {
  const { user } = useAuth();
  const next = data.my_shifts[0];
  const nextDay = next?.start.slice(0, 10);
  const onDuty = next && wallDate(next.start) <= new Date();
  const when = nextDay === data.today ? "aujourd'hui" : next && dayLabel(parseDay(nextDay), { weekday: 'long', day: 'numeric', month: 'long' });
  const todo = [
    [data.certifications_expired, 'certification expirée', 'certifications expirées', '/certifications?statut=expired', 'alert'],
    [data.certifications_soon, 'certification à renouveler bientôt', 'certifications à renouveler bientôt', '/certifications?statut=soon', 'badge'],
    [isDemo ? 0 : data.training_requests, 'demande de formation en attente', 'demandes de formation en attente', '/formations', 'book'],
  ].filter(([n]) => n > 0);

  return (
    <div className="home">
      <section className="hero">
        <Face mood={0} className="sway"/>
        <div>
          <p>Bonjour {user.staff_name?.split(' ')[0] || user.username} !</p>
          <h1>{!next ? 'Aucune garde prévue ces 30 prochains jours.' : onDuty ? `Vous travaillez jusqu'à ${hour(next.end)}.` : `Prochaine garde : ${when}, à ${hour(next.start)}.`}</h1>
          <p>{next ? <>Unité <b>{next.care_unit}</b>, de {hour(next.start)} à {hour(next.end)}.</> : 'Profitez-en pour vous reposer.'}</p>
          <Link className="btn btn-primary" to="/gardes">Voir toutes mes gardes</Link>
        </div>
      </section>

      <h2>Ma semaine</h2>
      <p className="home-sub">{data.week_shifts.length ? `${plural(data.week_shifts.length, 'garde', 'gardes')}, ${data.week_hours} heures de travail. La maison : jour de repos.` : 'Que du repos cette semaine.'}</p>
      <div className="week">
        {data.week.map(day => {
          const mine = data.week_shifts.filter(s => s.start.startsWith(day));
          return (
            <div key={day} className={`tile-day ${mine.length ? 'working' : ''}`}>
              <b className="first-cap">{day === data.duty_day ? "Aujourd'hui" : dayLabel(parseDay(day), { weekday: 'long' })}</b>
              <Moment period={mine[0] && periodOfShift(mine[0])}/>
              {mine.length === 0 && <span>Repos</span>}
              {mine.map(s => <span key={s.id}><strong>{hour(s.start)} à {hour(s.end)}</strong><br/>{s.care_unit}</span>)}
            </div>
          );
        })}
      </div>

      <div className="home-pair">
        <section>
          <h2>{onDuty ? 'Avec vous en ce moment' : 'Avec vous à la prochaine garde'}</h2>
          <ul className="plain crew-list">{data.team.map((n, i) => <li key={i}><Person name={n}/></li>)}</ul>
          {data.team.length === 0 && <p className="empty">Personne d'autre pour le moment.</p>}
        </section>
        <section>
          <h2>À ne pas oublier</h2>
          <ul className="plain">
            {todo.map(([n, one, many, to, icon]) => <li key={to}><Link className="task" to={to}><Icon name={icon}/><span>{plural(n, one, many)}</span></Link></li>)}
            {data.absences.map(a => <li key={a.id} className="task"><Icon name="away"/><span>{a.type}, du {short(a.start)} au {short(a.end)}</span></li>)}
          </ul>
          {todo.length + data.absences.length === 0 && <p className="empty">Rien, tout est à jour. Bravo !</p>}
        </section>
      </div>
    </div>
  );
}
