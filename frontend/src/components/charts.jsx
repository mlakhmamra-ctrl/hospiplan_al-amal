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

export function Sparkline({ values }) {
  if (values.length < 2) return null;
  const max = Math.max(...values, 1), min = Math.min(...values, max * 0.9);
  const y = (v) => 26 - (v - min) / (max - min || 1) * 22;
  const points = values.map((v, i) => `${i / (values.length - 1) * 100} ${y(v).toFixed(1)}`).join(' L');
  return (
    <svg className="spark" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true">
      <path d={`M0 28 L${points} L100 28Z`} className="spark-area"/><path d={`M${points}`} className="spark-line"/>
    </svg>
  );
}

/** Demi-cercle gradué de 0 à 100 %. */
export function Gauge({ value, label, children }) {
  const length = Math.PI * 80;
  return (
    <div className="gauge">
      <svg viewBox="0 0 200 116" role="img" aria-label={`${number(value, 1)} % ${label}`}>
        <path d="M20 104 A80 80 0 0 1 180 104" className="gauge-track"/>
        <path d="M20 104 A80 80 0 0 1 180 104" className="gauge-value" strokeDasharray={`${value / 100 * length} ${length}`}/>
        <text x="100" y="92" className="gauge-number">{number(value, 1)} %</text>
        <text x="100" y="110" className="gauge-label">{label}</text>
      </svg>
      <div className="gauge-foot">{children}</div>
    </div>
  );
}

/** Anneau : rows = [{ key, label, value, color }]. */
export function Donut({ rows, unit, selected, onSelect }) {
  const [bind, tip] = useTip();
  const total = rows.reduce((n, r) => n + r.value, 0);
  const length = 2 * Math.PI * 38;
  const arcs = rows.reduce((all, r) => {
    const from = all.length ? all.at(-1).to : 0;
    return [...all, { ...r, from, to: from + (total ? r.value / total : 0) }];
  }, []);
  return (
    <div className="donut">
      <svg viewBox="0 0 100 100" role="img" aria-label={rows.map(r => `${r.label} : ${r.value}`).join(', ')}>
        {arcs.filter(a => a.value > 0).map(a => (
          <circle key={a.key} cx="50" cy="50" r="38" className={`${dimmed(selected, a.key)} ${onSelect ? 'click' : ''}`}
            style={{ stroke: a.color }} strokeDasharray={`${Math.max((a.to - a.from) * length - (rows.length > 1 ? 1.2 : 0), 0.5)} ${length}`}
            strokeDashoffset={-a.from * length} transform="rotate(-90 50 50)" onClick={() => onSelect?.(a.key)}
            {...bind(`${a.label} : ${number(a.value)} ${unit}`)}/>
        ))}
        <text x="50" y="51" className="donut-number">{number(total)}</text>
        <text x="50" y="61" className="donut-label">{unit}</text>
      </svg>
      <ul className="donut-legend">
        {rows.map(r => {
          const content = (
            <><i className="swatch" style={{ background: r.color }}/><span>{r.label}</span><b>{total ? Math.round(r.value / total * 100) : 0} %</b></>
          );
          return (
            <li key={r.key} className={dimmed(selected, r.key)}>
              {onSelect ? <button aria-pressed={selected === r.key} onClick={() => onSelect(r.key)}>{content}</button> : <span>{content}</span>}
            </li>
          );
        })}
      </ul>
      {tip}
    </div>
  );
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

/** Barres horizontales triées : rows = [{ key, label, value, title }]. */
export function Bars({ rows, color, selected, onSelect, empty = 'Aucune donnée sur cette période.' }) {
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
            <span className="bar-track">{r.value > 0 && <i style={{ width: `${r.value / max * 100}%`, background: color }}/>}<b>{number(r.value)}</b></span>
          </Row>
        </li>
      ))}
      {tip}
    </ul>
  );
}

/** Courbe pleine : rows = [{ key, label, title, value }]. */
export function Area({ rows, color, unit, empty }) {
  const [bind, tip] = useTip();
  const [hover, setHover] = useState(null);
  const max = Math.max(...rows.map(r => r.value), 1);
  const x = (i) => (rows.length > 1 ? i / (rows.length - 1) * 100 : 50);
  const y = (v) => 100 - v / max * 88;
  const points = rows.map((r, i) => `${x(i)} ${y(r.value).toFixed(2)}`).join(' L');
  const peak = rows.findIndex(r => r.value === max);
  const shown = hover ?? peak;
  if (rows.every(r => r.value === 0)) return <p className="empty">{empty}</p>;
  return (
    <div className="area" style={{ '--color': color }}>
      <div className="area-plot" onPointerLeave={() => setHover(null)}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`${unit}, maximum ${number(max)}`}>
          <path d={`M0 100 L${points} L100 100Z`} className="area-fill"/><path d={`M${points}`} className="area-line"/>
        </svg>
        {shown >= 0 && rows[shown] && <span className="area-dot" style={{ left: `${x(shown)}%`, top: `${y(rows[shown].value)}%` }}><b>{number(rows[shown].value)}</b></span>}
        <div className="area-hits">
          {rows.map((r, i) => {
            const tipFor = bind(<><b>{r.title}</b><span>{number(r.value)} {unit}</span></>);
            return <i key={r.key} onPointerMove={(e) => { tipFor.onPointerMove(e); setHover(i); }} onPointerLeave={tipFor.onPointerLeave}/>;
          })}
        </div>
      </div>
      <div className="area-axis"><span>{rows[0]?.title}</span><span>{rows.at(-1)?.title}</span></div>
      {tip}
    </div>
  );
}

/** Matrice colorée : plus la case est rouge, plus il manque de gardes couvertes. */
export function Matrix({ rows, columns, corner, selected, onSelect }) {
  const [bind, tip] = useTip();
  return (
    <div className="matrix-scroll">
      <table className="matrix">
        <thead><tr><th scope="col">{corner}</th>{columns.map(c => <th scope="col" key={c}>{c}</th>)}</tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.key} className={`${dimmed(selected, r.key)} ${r.total ? 'total' : ''}`}>
              <th scope="row">{onSelect && !r.total ? <button aria-pressed={selected === r.key} onClick={() => onSelect(r.key)}>{r.label}</button> : r.label}</th>
              {r.cells.map((c, i) => (
                <td key={i} style={{ '--heat': c.value == null ? 0 : Math.min((100 - c.value) * 1.4, 70) }} className={c.value == null ? 'none' : c.value === 100 ? 'full' : ''}
                  {...bind(c.title)}>{c.value == null ? '–' : <>{Math.floor(c.value)}<span className="pct"> %</span></>}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {tip}
    </div>
  );
}
