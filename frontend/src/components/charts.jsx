import { useState } from 'react';
import { number } from '../lib/report';

/** Info-bulle qui suit le pointeur. */
function useTip() {
  const [tip, setTip] = useState(null);
  const bind = (text) => ({
    onPointerMove: (e) => setTip({ text, x: Math.min(e.clientX, window.innerWidth - 200), y: e.clientY }),
    onPointerLeave: () => setTip(null),
  });
  return [bind, tip && <div className="tip" style={{ left: tip.x + 14, top: tip.y + 14 }}>{tip.text}</div>];
}

const dimmed = (selected, key) => (selected != null && selected !== key ? 'dim' : '');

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

/** Colonnes empilées : rows = [{ key, label, title, parts: [{ value, color, name }], note }]. */
export function Columns({ rows, selected, onSelect, scale }) {
  const [bind, tip] = useTip();
  const totals = rows.map(r => r.parts.reduce((n, p) => n + p.value, 0));
  const max = scale || Math.max(...totals, 1);
  const Mark = onSelect ? 'button' : 'div';
  return (
    <div className="cols" style={{ '--n': rows.length }}>
      {rows.map(r => (
        <Mark key={r.key} className={`col ${dimmed(selected, r.key)}`} aria-pressed={onSelect ? selected === r.key : undefined}
          aria-label={`${r.title} : ${r.parts.map(p => `${number(p.value)} ${p.name}`).join(', ')}`}
          onClick={onSelect && (() => onSelect(r.key))}
          {...bind(<><b>{r.title}</b>{r.parts.map(p => <span key={p.name}>{number(p.value)} {p.name}</span>)}</>)}>
          <span className="col-note">{r.note}</span>
          <span className="col-bar">
            {r.parts.filter(p => p.value > 0).map(p => <i key={p.name} style={{ height: `${p.value / max * 100}%`, background: p.color }}/>)}
          </span>
          <span className="col-label">{r.label}</span>
        </Mark>
      ))}
      {tip}
    </div>
  );
}

/** Barres horizontales triées : rows = [{ key, label, value, missing, title }]. */
export function Bars({ rows, selected, onSelect, empty = 'Aucune donnée sur cette période.' }) {
  const [bind, tip] = useTip();
  const max = Math.max(...rows.map(r => r.value), 1);
  const Row = onSelect ? 'button' : 'div';
  if (rows.length === 0) return <p className="empty">{empty}</p>;
  return (
    <ul className="bars">
      {rows.map(r => (
        <li key={r.key}>
          <Row className={dimmed(selected, r.key)} aria-pressed={onSelect ? selected === r.key : undefined}
            onClick={onSelect && (() => onSelect(r.key))} {...bind(r.title || `${r.label} : ${number(r.value)}`)}>
            <span className="bar-label">{r.label}</span>
            <span className="bar-track">{r.value > (r.missing || 0) && <i style={{ width: `${(r.value - (r.missing || 0)) / max * 100}%` }}/>}
              {r.missing > 0 && <i className="missing" style={{ width: `${r.missing / max * 100}%` }}/>}<b>{number(r.value)}</b></span>
          </Row>
        </li>
      ))}
      {tip}
    </ul>
  );
}
