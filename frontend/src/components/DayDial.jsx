import { useState } from 'react';
import { PERIODS, periodOfHour } from '../lib/dates';

const INNER = 84, OUTER = 142, C = 160;
// Midi en haut, minuit en bas : le cadran suit la course du soleil
const angle = (h) => ((h - 12) / 24) * 2 * Math.PI - Math.PI / 2;
const point = (r, a) => `${(C + r * Math.cos(a)).toFixed(2)} ${(C + r * Math.sin(a)).toFixed(2)}`;

function wedge(h, r) {
  const gap = 0.018, a = angle(h) + gap, b = angle(h + 1) - gap;
  return `M${point(INNER, a)} L${point(r, a)} A${r} ${r} 0 0 1 ${point(r, b)} L${point(INNER, b)} A${INNER} ${INNER} 0 0 0 ${point(INNER, a)}Z`;
}

/** Effectif heure par heure sur un cadran de 24 heures ; `center` remplace les chiffres par un texte fixe. */
export default function DayDial({ hours, center }) {
  const [now] = useState(() => new Date());
  const [active, setActive] = useState(null);
  const current = now.getHours();
  const shown = active ?? current;
  const max = Math.max(...hours, 1);
  const hand = angle(current + now.getMinutes() / 60);

  return (
    <figure className="dial">
      <svg viewBox="0 0 320 320" role="img" aria-label={center ? `De ${center.value} ${center.label}` : `${hours[current]} soignants en poste actuellement`}
        onPointerLeave={() => setActive(null)}>
        {hours.map((n, h) => (
          <g key={h} className={`dial-hour ${!center && h === shown ? 'on' : ''}`} onPointerEnter={() => setActive(h)} onClick={() => setActive(h)}>
            <path d={wedge(h, OUTER)} className="dial-track"/>
            {n > 0 && <path d={wedge(h, INNER + 6 + (OUTER - INNER - 6) * n / max)} className={`p-${periodOfHour(h)}`}/>}
          </g>
        ))}
        <line x1={C + (INNER - 10) * Math.cos(hand)} y1={C + (INNER - 10) * Math.sin(hand)}
          x2={C + (OUTER + 5) * Math.cos(hand)} y2={C + (OUTER + 5) * Math.sin(hand)} className="dial-hand"/>
        {[0, 6, 12, 18].map(h => {
          const a = angle(h);
          return <text key={h} x={C + 153 * Math.cos(a)} y={C + 153 * Math.sin(a) + 4} className="dial-tick">{h}</text>;
        })}
        <text x={C} y={C + 8} className="dial-value">{center ? center.value : hours[shown]}</text>
        <text x={C} y={C + 30} className="dial-label">{center ? center.label : active === null ? 'en poste maintenant' : `de ${shown} h à ${shown + 1} h`}</text>
      </svg>
      <figcaption>
        <ul className="legend">
          {Object.entries(PERIODS).map(([k, p]) => <li key={k}><i className={`swatch p-${k}`}/>{p.label}</li>)}
        </ul>
        {!center && <details>
          <summary>Voir les chiffres</summary>
          <div className="dial-table">{hours.map((n, h) => <span key={h}>{h} h <b>{n}</b></span>)}</div>
        </details>}
      </figcaption>
    </figure>
  );
}
