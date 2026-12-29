import { Link } from 'react-router-dom';

/** En-tête de rapport : titre, sous-titre et filtres. */
export function Band({ title, sub, actions }) {
  return (
    <header className="page-header band">
      <div className="grow"><h1 className="page-title">{title}</h1><p className="page-sub first-cap">{sub}</p></div>
      {actions}
    </header>
  );
}

export function Kpi({ label, value, unit, note, alert, to }) {
  const Box = to ? Link : 'div';
  return (
    <Box className={`kpi ${alert ? 'alert-kpi' : ''}`} to={to}>
      <span className="kpi-label">{label}</span>
      <span className="kpi-value">{value}{unit && <small> {unit}</small>}</span>
      {note && <span className="kpi-note">{note}</span>}
    </Box>
  );
}
