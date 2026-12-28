import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DUTY_START, PERIODS } from '../lib/dates';
import Icon from './Icon';

const HOURS = [0, 3, 6, 9, 12, 15, 18, 21];

// Deux gardes simultanées dans la même ligne sont placées l'une sous l'autre
function lanes(bars) {
  const ends = [];
  return [...bars].sort((a, b) => a.from - b.from).map(bar => {
    let lane = ends.findIndex(end => end <= bar.from);
    if (lane < 0) lane = ends.length;
    ends[lane] = bar.to;
    return { ...bar, lane };
  });
}

/** Frise d'une journée de garde, de 7 h à 7 h : une ligne par unité ou par jour, une barre par garde. */
export default function Timeline({ rows, label, nowIn }) {
  const [now] = useState(() => new Date());
  const position = ((now.getHours() + now.getMinutes() / 60 - DUTY_START + 24) % 24) / 24 * 100;

  return (
    <div className="timeline-scroll">
      <div className="timeline">
        <div className="tl-row tl-head" aria-hidden="true">
          <span className="tl-label">{label}</span>
          <span className="tl-track">{HOURS.map(h => <i key={h} style={{ left: `${h / 24 * 100}%` }}>{(h + DUTY_START) % 24} h</i>)}</span>
        </div>
        {rows.map(row => {
          const bars = lanes(row.bars);
          const count = Math.max(1, ...bars.map(b => b.lane + 1));
          return (
            <div className={`tl-row ${row.current ? 'current' : ''}`} key={row.key}>
              <span className="tl-label"><b>{row.label}</b>{row.sub && <small>{row.sub}</small>}</span>
              <span className="tl-track" style={{ height: count * 32 + 8 }}>
                {bars.map(b => (
                  <Link key={b.id} to={b.to_} title={b.title} aria-label={b.title}
                    className={`tl-bar edge-${b.period} ${b.missing ? 'missing' : ''}`}
                    style={{ left: `${b.from / 24 * 100}%`, width: `${(b.to - b.from) / 24 * 100}%`, top: b.lane * 32 + 6 }}>
                    <Icon name={b.missing ? 'alert' : PERIODS[b.period].icon} size={14}/><span>{b.text}</span>
                  </Link>
                ))}
                {bars.length === 0 && <span className="tl-empty">{row.empty}</span>}
                {(nowIn === 'all' || row.current) && <span className="tl-now" style={{ left: `${position}%` }}/>}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
