import { useState } from 'react';
import { spreadLabels, ticksFor, wrapLabel } from '../lib/chart';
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

/** Cadre commun : graduations, zone de tracé, bandes cliquables et noms de l'axe horizontal. */
function Plot({ rows, ticks, yTitle, xTitle, selected, onSelect, children }) {
  const [bind, tip] = useTip();
  const step = Math.ceil(rows.length / 8);
  return (
    <div className="plot">
      <span className="plot-y-title" aria-hidden="true">{yTitle}</span>
      <div className="plot-axis" aria-hidden="true">{ticks.map(v => <span key={v} style={{ bottom: `${v / ticks.at(-1) * 100}%` }}>{number(v, 1)}</span>)}</div>
      <div className="plot-area">
        {ticks.map(v => <i key={v} className="plot-grid" style={{ bottom: `${v / ticks.at(-1) * 100}%` }}/>)}
        {children}
        <div className="plot-hits">
          {rows.map(r => (
            <button key={r.key} aria-pressed={selected === r.key} aria-label={`${r.title} : ${r.detail}`}
              onClick={() => onSelect(r.key)} {...bind(<><b>{r.title}</b><span>{r.detail}</span></>)}/>
          ))}
        </div>
      </div>
      <div className="plot-labels" aria-hidden="true">{rows.map((r, i) => <span key={r.key}>{i % step === 0 && <em>{r.label}</em>}</span>)}</div>
      <span className="plot-x-title" aria-hidden="true">{xTitle}</span>
      {tip}
    </div>
  );
}

/** Courbes en aires : series = [{ key, color }] de l'arrière vers l'avant, rows = [{ key, label, title, detail, [série]: valeur }]. */
export function AreaChart({ rows, series, ...plot }) {
  const ticks = ticksFor(Math.max(...rows.flatMap(r => series.map(s => r[s.key]))));
  const x = (i) => (i + 0.5) / rows.length * 100;
  const y = (v) => 100 - v / ticks.at(-1) * 100;
  return (
    <Plot rows={rows} ticks={ticks} {...plot}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {series.map(s => {
          const line = rows.map((r, i) => `${x(i)} ${y(r[s.key])}`).join(' L');
          return (
            <g key={s.key} style={{ color: s.color }}>
              <path d={`M${x(0)} 100 L${line} L${x(rows.length - 1)} 100Z`} className="area"/>
              <path d={`M${line}`} className="line"/>
            </g>
          );
        })}
      </svg>
      {plot.selected != null && <i className="plot-mark" style={{ left: `${x(rows.findIndex(r => r.key === plot.selected))}%` }}/>}
    </Plot>
  );
}

/** Colonnes avec leur valeur au-dessus : rows = [{ key, label, title, detail, value }]. */
export function ColumnChart({ rows, ...plot }) {
  const ticks = ticksFor(Math.max(...rows.map(r => r.value)));
  return (
    <Plot rows={rows} ticks={ticks} {...plot}>
      <div className="columns" aria-hidden="true">
        {rows.map(r => (
          <div key={r.key} className={dimmed(plot.selected, r.key)}>
            <i style={{ height: `${r.value / ticks.at(-1) * 100}%` }}>{(r.value > 0 || rows.length < 15) && <b>{number(r.value)}</b>}</i>
          </div>
        ))}
      </div>
    </Plot>
  );
}

/** Anneau dont chaque part porte son nom et sa valeur : rows = [{ key, label, value, color, title }]. */
export function LabelDonut({ rows, selected, onSelect }) {
  const [bind, tip] = useTip();
  const filled = rows.filter(r => r.value > 0);
  const total = filled.reduce((n, r) => n + r.value, 0);
  if (total === 0) return <p className="empty">Aucune donnée pour cette sélection.</p>;
  const W = 400, H = 236, cx = W / 2, cy = H / 2, R = 72;
  const arcs = filled.reduce((all, r) => {
    const from = all.length ? all.at(-1).to : 0, to = from + r.value / total * 100;
    const angle = (from + to) / 100 * Math.PI - Math.PI / 2, dx = Math.cos(angle), dy = Math.sin(angle);
    return [...all, { ...r, lines: wrapLabel(r.label), from, to, right: dx >= 0, ax: cx + dx * (R + 18), ay: cy + dy * (R + 18), y: cy + dy * (R + 32) }];
  }, []);
  const labels = [true, false].flatMap(side => {
    const list = arcs.filter(a => a.right === side), tall = list.some(a => a.lines.length > 1);
    return spreadLabels(list, tall ? 41 : 28, 14, H - (tall ? 31 : 18));
  });
  return (
    <div className="label-donut">
      <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Répartition">
        {arcs.map(a => (
          <circle key={a.key} cx={cx} cy={cy} r={R} pathLength="100" className={dimmed(selected, a.key)} style={{ stroke: a.color }}
            strokeDasharray={`${Math.max(a.to - a.from - 0.5, 0.4)} 100`} strokeDashoffset={-a.from} transform={`rotate(-90 ${cx} ${cy})`}
            onClick={() => onSelect(a.key)} {...bind(a.title)}/>
        ))}
        {labels.map(a => {
          const lx = cx + (a.right ? 1 : -1) * (R + 34), tx = lx + (a.right ? 4 : -4);
          return (
            <g key={a.key} className={`callout ${dimmed(selected, a.key)}`} role="button" tabIndex={0} aria-pressed={selected === a.key} aria-label={a.title}
              onClick={() => onSelect(a.key)} onKeyDown={e => ['Enter', ' '].includes(e.key) && (e.preventDefault(), onSelect(a.key))}>
              <path d={`M${a.ax} ${a.ay} L${lx - (a.right ? 6 : -6)} ${a.y} L${lx} ${a.y}`}/>
              <text x={tx} y={a.y} textAnchor={a.right ? 'start' : 'end'}>
                {a.lines.map((l, i) => <tspan key={l} x={tx} dy={i * 13}>{l}</tspan>)}
                <tspan x={tx} dy="13" className="callout-value">{number(a.value)} ({Math.round(a.value / total * 100)} %)</tspan>
              </text>
            </g>
          );
        })}
      </svg>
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

/** Liste triée : rows = [{ key, label, value }]. */
export function Counts({ rows, selected, onSelect, empty }) {
  if (rows.length === 0) return <p className="empty">{empty}</p>;
  return (
    <ul className="plain counts">
      {rows.map(r => <li key={r.key}><Choice id={r.key} selected={selected} onSelect={onSelect} className="count"><span>{r.label}</span><b>{number(r.value)}</b></Choice></li>)}
    </ul>
  );
}
