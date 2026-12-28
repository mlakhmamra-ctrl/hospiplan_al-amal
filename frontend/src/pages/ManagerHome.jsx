import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { assignmentsApi, refApi, shiftsApi } from '../api/endpoints';
import { Crowd, Face, Weather } from '../components/drawings';
import { useAuth } from '../hooks/useAuth';
import { useFetch } from '../hooks/useFetch';
import { addDays, dayLabel, hour, isoDay, parseDay, wallDate } from '../lib/dates';
import { groupBy, isShort, moodOf, people, sum } from '../lib/report';

const FIRST = 6;
const capital = (s) => s[0].toUpperCase() + s.slice(1);
const inService = (name) => `${name === 'Urgences' ? 'aux' : 'en'} ${name}`;
const missingIn = (shifts) => sum(shifts, s => s.min - s.assigned);

function dayName(day, today) {
  if (day === today) return "aujourd'hui";
  return day === isoDay(addDays(parseDay(today), 1)) ? 'demain' : dayLabel(parseDay(day), { weekday: 'long' });
}
function when(shift, today) {
  const day = shift.start.slice(0, 10), start = Number(shift.start.slice(11, 13));
  const name = day === today && start >= 18 ? 'ce soir' : dayName(day, today);
  return `${name}, de ${hour(shift.start)} à ${(start + shift.hours) % 24} h`;
}

/** Une place vide : on choisit une personne libre, puis on confirme. */
function Job({ shift, today, open, onOpen, onAdded }) {
  const [free, setFree] = useState(null);
  const [chosen, setChosen] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const panel = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    let current = true;
    shiftsApi.candidates(shift.id)
      .then(r => { if (current) { setFree(r.data); setChosen(null); } })
      .catch(e => { if (current) setError(e.message); });
    panel.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    return () => { current = false; };
  }, [open, shift.id, shift.assigned]);

  const add = async () => {
    setBusy(true); setError(null);
    try { await assignmentsApi.create({ shift: shift.id, staff: chosen.id }); await onAdded(chosen); }
    catch (e) { setError(e.message); }
    setBusy(false);
  };

  return (
    <li className="job">
      <div className="job-who"><b>{shift.service}</b>, {shift.unit}<br/>{capital(when(shift, today))}</div>
      <Crowd present={shift.assigned} needed={shift.min}/>
      <span className="job-lack">Il manque {people(shift.min - shift.assigned)}</span>
      {!open && <button className="btn btn-primary" onClick={onOpen}>Trouver quelqu'un</button>}
      {open && (
        <div className="job-pick" ref={panel}>
          {error && <p className="alert alert-error" role="alert">{error}</p>}
          {!free && !error && <p>Je cherche qui est libre…</p>}
          {free?.length === 0 && <p>Personne n'est libre dans ce service à ce moment-là. <Link to={`/gardes?date=${shift.start.slice(0, 10)}&service=${encodeURIComponent(shift.service)}`}>Ouvrir la garde</Link></p>}
          {free?.length > 0 && !chosen && (
            <><p>Ces personnes sont libres et reposées. Qui choisissez-vous ?</p>
              <div className="job-names">{free.map(p => <button key={p.id} onClick={() => setChosen(p)}><b>{p.name}</b><small>{p.role}</small></button>)}</div></>
          )}
          {chosen && (
            <><p><b>{chosen.name}</b> travaillera {when(shift, today)}, {inService(shift.service)}. C'est bon ?</p>
              <div className="job-names"><button className="btn btn-primary" disabled={busy} onClick={add}>Oui, ajouter</button><button className="btn btn-ghost" disabled={busy} onClick={() => setChosen(null)}>Non, choisir quelqu'un d'autre</button></div></>
          )}
        </div>
      )}
    </li>
  );
}

export default function ManagerHome() {
  const { user } = useAuth();
  const { data, error, reload } = useFetch(() => refApi.report(7));
  const [filter, setFilter] = useState({});
  const [open, setOpen] = useState(null);
  const [all, setAll] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  if (error) return <div className="alert alert-error" role="alert">Impossible de charger la page : {error}</div>;
  if (!data) return <div className="skeleton" style={{ height: 520 }}/>;

  const { today } = data;
  // Une garde déjà finie n'a plus besoin de personne
  const now = new Date();
  const coming = data.shifts.filter(s => wallDate(s.start).getTime() + s.hours * 3600000 > now.getTime());
  const vacant = coming.filter(isShort);
  const total = missingIn(vacant), first = vacant[0];
  // Un cadre d'un seul service voit ses unités
  const place = data.services.length === 1 ? 'unit' : 'service';
  const places = [...groupBy(coming, s => s[place]).keys()].sort((a, b) => a.localeCompare(b));
  const shown = vacant.filter(s => (!filter.day || s.start.startsWith(filter.day)) && (!filter.place || s[place] === filter.place));
  const pick = (key, value) => { setFilter(filter[key] === value ? {} : { [key]: value }); setOpen(null); setAll(false); };
  const added = async (person) => {
    await reload();
    setToast(`${person.name} rejoint l'équipe. Merci !`);
  };
  const title = filter.day ? `Qui manque ${dayName(filter.day, today)} ?`
    : filter.place ? `Qui manque ${place === 'unit' ? `dans l'unité ${filter.place}` : inService(filter.place)} ?` : 'Qui faut-il trouver ?';

  return (
    <div className="home">
      <section className="hero">
        <Face mood={moodOf(total && Math.ceil(total / 2))} className="sway"/>
        <div>
          <p>Bonjour{user.staff_name ? ` ${user.staff_name.split(' ')[0]}` : ''} !</p>
          <h1>{total ? `Ces 7 prochains jours, il manque ${people(total)}.` : 'Tout le monde est là pour les 7 prochains jours !'}</h1>
          <p>{first ? <>Le plus urgent : <b>{when(first, today)}</b>, {inService(first.service)}.</> : 'Rien à faire, vous pouvez souffler.'}</p>
          {first && <button className="btn btn-primary" onClick={() => { setFilter({}); setOpen(first.id); }}>Trouver quelqu'un</button>}
        </div>
      </section>

      <h2>La météo de la semaine</h2>
      <p className="home-sub">Soleil : l'équipe est complète. Nuage : il manque une ou deux personnes. Pluie : il en manque trois ou plus.</p>
      <div className="week">
        {Array.from({ length: 7 }, (_, i) => isoDay(addDays(parseDay(today), i))).map(day => {
          const n = missingIn(vacant.filter(s => s.start.startsWith(day)));
          return (
            <button key={day} className={`tile-day ${n ? 'lacking' : ''}`} aria-pressed={filter.day === day} onClick={() => pick('day', day)}>
              <b>{capital(dayName(day, today))}</b><Weather mood={moodOf(n)}/><span>{n ? `Il manque ${people(n)}` : 'Équipe complète'}</span>
            </button>
          );
        })}
      </div>

      <h2>{place === 'unit' ? 'Comment vont les unités ?' : 'Comment vont les services ?'}</h2>
      <p className="home-sub">Cliquez sur un visage pour voir ce qu'il lui manque.</p>
      <div className="faces">
        {places.map(name => {
          const n = missingIn(vacant.filter(s => s[place] === name));
          return (
            <button key={name} className={`tile-face ${n ? 'lacking' : ''}`} aria-pressed={filter.place === name} onClick={() => pick('place', name)}>
              <Face mood={moodOf(n)}/><b>{name}</b><span>{n === 0 ? 'Tout va bien' : `Il manque ${people(n)}`}</span>
            </button>
          );
        })}
      </div>

      <h2>{title}</h2>
      {shown.length > 0 && <p className="home-sub">Bonhomme bleu : la personne est prévue. Bonhomme en pointillé : la place est vide.</p>}
      {(filter.day || filter.place) && <button className="link-btn" onClick={() => setFilter({})}>Tout revoir</button>}
      {shown.length === 0 && <p className="all-good">{total ? 'Personne ne manque ici. Tout va bien !' : 'Bravo, le planning est complet !'}</p>}
      <ul className="plain">
        {(all ? shown : shown.slice(0, FIRST)).map(s => <Job key={s.id} shift={s} today={today} open={open === s.id} onOpen={() => setOpen(s.id)} onAdded={added}/>)}
      </ul>
      {!all && shown.length > FIRST && <button className="btn btn-ghost" onClick={() => setAll(true)}>Voir les {shown.length - FIRST} autres</button>}
      <p className="home-more">Besoin des chiffres détaillés ? <Link to="/chiffres">Ouvrir la page Chiffres</Link></p>
      <div className="toast" role="status">{toast}</div>
    </div>
  );
}
