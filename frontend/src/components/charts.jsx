import { useState } from 'react';
import { number } from '../lib/report';

/** Info-bulle qui suit le pointeur. */
function useTip() {
  const [tip, setTip] = useState(null);
  const bind = (text) => ({
    onPointerMove: (e) => setTip({ text, x: Math.min(e.clientX, window.innerWidth - 210), y: e.clientY }),
    onPointerLeave: () => setTip(null),
  });
  return [bind, tip && <div className="tip" style={{ left: tip.x + 14, top: tip.y + 14 }}>{tip.text}</div>];
}

const dimmed = (selected, key) => (selected != null && selected !== key ? 'dim' : '');

/** Élément cliquable s'il sert de filtre, simple bloc sinon. */
function Choice({ id, selected, onSelect, className, children, ...rest }) {
  const name = `${className} ${dimmed(selected, id)}`;
  return onSelect
    ? <button className={name} aria-pressed={selected === id} onClick={() => onSelect(id)} {...rest}>{children}</button>
    : <div className={name} {...rest}>{children}</div>;
}

export function Tile({ title, note, className = '', children }) {
  return (
    <section className={`tile ${className}`}>
      <div className="tile-head"><h2>{title}</h2>{note && <span>{note}</span>}</div>
      {children}
    </section>
  );
}

export function Legend({ items }) {
  return <ul className="legend">{items.map(([label, color]) => <li key={label}><i className="swatch" style={{ background: color }}/>{label}</li>)}</ul>;
}

/** Mini-calendrier : rows = [{ key, label, title, value, note, alert }], une case par jour ou par semaine. */
export function DayCards({ rows, byWeek, selected, onSelect }) {
  return (
    <div className={`days ${byWeek ? 'days-week' : ''}`}>
      {rows.map(r => (
        <Choice key={r.key} id={r.key} selected={selected} onSelect={onSelect} className={`day ${r.alert ? 'day-alert' : ''}`} title={r.title}>
          <span className="day-label">{r.label}</span><b>{r.value}</b><small>{r.note}</small>
        </Choice>
      ))}
    </div>
  );
}

/** Courbe d'un taux jusqu'à 100 % : rows = [{ key, label, title, value, detail }], value nul s'il n'y a rien. */
export function RateLine({ rows, selected, onSelect }) {
  const [bind, tip] = useTip();
  const known = rows.map((r, i) => ({ ...r, i })).filter(r => r.value != null);
  if (known.length === 0) return <p className="empty">Aucune garde sur cette période.</p>;
  const low = Math.max(0, Math.min(80, Math.floor((Math.min(...known.map(r => r.value)) - 5) / 20) * 20));
  const x = (i) => (i + 0.5) / rows.length * 100;
  const y = (v) => (100 - v) / (100 - low) * 100;
  const path = known.map(r => `${x(r.i)} ${y(r.value)}`).join(' L');
  const step = Math.ceil(rows.length / 14);
  const worst = known.reduce((a, r) => (r.value < a.value ? r : a));
  return (
    <div className="rate">
      <div className="rate-axis" aria-hidden="true">{[100, (100 + low) / 2, low].map(v => <span key={v}>{number(v)} %</span>)}</div>
      <div className="rate-plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 0H100M0 50H100M0 100H100" className="rate-grid"/>
          <path d={`M${x(known[0].i)} 100 L${path} L${x(known.at(-1).i)} 100Z`} className="rate-fill"/>
          <path d={`M${path}`} className="rate-line"/>
        </svg>
        <div className="rate-points">
          {rows.map(r => (
            <button key={r.key} aria-pressed={selected === r.key} aria-label={`${r.title} : ${r.detail}`} className={dimmed(selected, r.key)}
              onClick={() => onSelect(r.key)} {...bind(<><b>{r.title}</b><span>{r.detail}</span></>)}>
              {r.value != null && <i style={{ top: `${y(r.value)}%` }}>{r.key === worst.key && r.value < 100 && <b>{number(r.value, 1)} %</b>}</i>}
            </button>
          ))}
        </div>
      </div>
      <div className="rate-labels" aria-hidden="true">{rows.map((r, i) => <span key={r.key} className={rows.length > 7 && i % (step * 3) ? 'minor' : ''}>{i % step === 0 ? r.label : ''}</span>)}</div>
      {tip}
    </div>
  );
}

/** Anneau : rows = [{ key, label, value, color }]. */
export function Donut({ rows, unit, selected, onSelect }) {
  const [bind, tip] = useTip();
  const total = rows.reduce((n, r) => n + r.value, 0);
  const arcs = rows.reduce((all, r) => {
    const from = all.length ? all.at(-1).to : 0;
    return [...all, { ...r, from, to: from + (total ? r.value / total * 100 : 0) }];
  }, []);
  return (
    <div className="donut">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        {arcs.filter(a => a.value > 0).map(a => (
          <circle key={a.key} cx="50" cy="50" r="40" pathLength="100" className={dimmed(selected, a.key)} style={{ stroke: a.color }}
            strokeDasharray={`${Math.max(a.to - a.from - 0.6, 0.4)} 100`} strokeDashoffset={-a.from} transform="rotate(-90 50 50)"
            {...bind(`${a.label} : ${number(a.value)} ${unit}`)}/>
        ))}
        <text x="50" y="51" className="donut-total">{number(total)}</text><text x="50" y="62" className="donut-unit">{unit}</text>
      </svg>
      <ul className="plain">
        {rows.map(r => (
          <li key={r.key}>
            <Choice id={r.key} selected={selected} onSelect={onSelect} className="count">
              <i className="swatch" style={{ background: r.color }}/><span>{r.label}</span><b>{number(r.value)}</b><small>{total ? Math.round(r.value / total * 100) : 0} %</small>
            </Choice>
          </li>
        ))}
      </ul>
      {tip}
    </div>
  );
}

// Découpe le rectangle en deux moitiés de poids proche, dans le sens le plus long
function split(rows, x, y, w, h, ratio) {
  if (rows.length < 2) return rows.map(r => ({ ...r, x, y, w, h }));
  const total = rows.reduce((n, r) => n + r.value, 0);
  let cut = 1, part = rows[0].value;
  while (cut < rows.length - 1 && part + rows[cut].value / 2 < total / 2) part += rows[cut++].value;
  const share = part / total, a = rows.slice(0, cut), b = rows.slice(cut);
  return w * ratio >= h
    ? [...split(a, x, y, w * share, h, ratio), ...split(b, x + w * share, y, w * (1 - share), h, ratio)]
    : [...split(a, x, y, w, h * share, ratio), ...split(b, x, y + h * share, w, h * (1 - share), ratio)];
}

/** Carte proportionnelle : rows = [{ key, label, value, note, title }] triées, la surface suit la valeur. */
export function Treemap({ rows, selected, onSelect }) {
  const [bind, tip] = useTip();
  const filled = rows.filter(r => r.value > 0);
  if (filled.length === 0) return <p className="empty">Aucune donnée sur cette période.</p>;
  return (
    <div className="treemap">
      {split(filled, 0, 0, 100, 100, 1.9).map(r => (
        <button key={r.key} aria-pressed={selected === r.key} className={dimmed(selected, r.key)} onClick={() => onSelect(r.key)}
          style={{ left: `${r.x}%`, top: `${r.y}%`, width: `calc(${r.w}% - 2px)`, height: `calc(${r.h}% - 2px)` }} {...bind(r.title)}>
          <span>{r.label}</span><b>{number(r.value)}</b>{r.note && <small>{r.note}</small>}
        </button>
      ))}
      {tip}
    </div>
  );
}

/** Matrice : rows = [{ key, label, total, cells: [{ value, title }] }], plus la case est orange, plus il manque de monde. */
export function Matrix({ rows, columns, corner, selected, onSelect }) {
  const [bind, tip] = useTip();
  return (
    <div className="table-scroll">
      <table className="matrix">
        <thead><tr><th scope="col">{corner}</th>{columns.map(c => <th scope="col" key={c}>{c}</th>)}</tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.key} className={`${r.total ? 'total' : dimmed(selected, r.key)}`}>
              <th scope="row">{r.total ? r.label : <button aria-pressed={selected === r.key} onClick={() => onSelect(r.key)}>{r.label}</button>}</th>
              {r.cells.map((c, i) => (
                <td key={i} {...bind(c.title)} style={{ '--heat': c.value == null ? 0 : Math.min((100 - c.value) * 1.3, 65) }}>{c.value == null ? '–' : `${Math.floor(c.value)} %`}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {tip}
    </div>
  );
}

/** Liste triée : rows = [{ key, label, value }]. */
export function Counts({ rows, selected, onSelect, empty }) {
  if (rows.length === 0) return <p className="empty">{empty}</p>;
  return (
    <ul className="plain counts">
      {rows.map(r => <li key={r.key}><Choice id={r.key} selected={selected} onSelect={onSelect} className="count"><span>{r.label}</span><b>{number(r.value)}</b></Choice></li>)}
    </ul>
  );
}
