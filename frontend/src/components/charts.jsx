import { number } from '../lib/report';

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

/** Un cercle par service : rows = [{ key, label, value, missing, title }]. */
export function Rings({ rows, selected, onSelect }) {
  if (rows.length === 0) return <p className="empty">Aucune garde sur cette période.</p>;
  return (
    <div className="rings">
      {rows.map(r => {
        const covered = Math.floor((r.value - r.missing) / r.value * 100);
        return (
          <Choice key={r.key} id={r.key} selected={selected} onSelect={onSelect} className="ring" title={r.title}>
            <svg viewBox="0 0 80 80" aria-hidden="true">
              <circle cx="40" cy="40" r="34" pathLength="100" className="ring-missing"/>
              <circle cx="40" cy="40" r="34" pathLength="100" className="ring-covered" strokeDasharray={`${covered} 100`} transform="rotate(-90 40 40)"/>
              <text x="40" y="46">{covered} %</text>
            </svg>
            <span className="ring-label">{r.label}</span>
            <small className={r.missing ? 'lack' : ''}>{r.missing ? `${number(r.missing)} à couvrir` : 'Complet'}</small>
          </Choice>
        );
      })}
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
