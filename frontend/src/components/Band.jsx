import { Sparkline } from './charts';

/** Bandeau foncé en tête de rapport : titre, filtres et chiffres clés. */
export function Band({ title, sub, actions, children }) {
  return (
    <header className="band">
      <div className="band-top">
        <div className="grow"><h1>{title}</h1><p className="first-cap">{sub}</p></div>
        {actions}
      </div>
      {children}
    </header>
  );
}

export function Kpi({ label, value, unit, note, alert, trend }) {
  return (
    <div className={`kpi ${alert ? 'alert-kpi' : ''}`}>
      <span className="kpi-label">{label}</span>
      <span className="kpi-value">{value}{unit && <small> {unit}</small>}</span>
      {note && <span className="kpi-note">{note}</span>}
      {trend && <Sparkline values={trend}/>}
    </div>
  );
}

export function Slicer({ label, options, value, onChange }) {
  return (
    <div className="slicer" role="group" aria-label={label}>
      {options.map(([key, text]) => <button key={key} aria-pressed={value === key} onClick={() => onChange(key)}>{text}</button>)}
    </div>
  );
}
