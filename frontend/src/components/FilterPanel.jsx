import { useState } from 'react';
import Icon from './Icon';

/** Panneau de filtres du rapport ; sur téléphone, il se replie derrière un bouton. */
export default function FilterPanel({ count, onClear, children }) {
  const [open, setOpen] = useState(false);
  return (
    <aside className={`filter-panel ${open ? 'open' : ''}`} aria-label="Filtres">
      <button className="btn btn-ghost filter-open" aria-expanded={open} onClick={() => setOpen(o => !o)}>Filtres{count > 0 && ` (${count})`}</button>
      <div className="filter-body">
        <button className="btn btn-primary" onClick={onClear} disabled={count === 0}>Effacer les filtres</button>
        {children}
      </div>
    </aside>
  );
}

/** Choix unique, toujours visible : options = [[valeur, texte]]. */
export function ChoiceFilter({ title, name, options, value, onChange }) {
  return (
    <fieldset className="filter">
      <legend>{title}</legend>
      {options.map(([v, text]) => (
        <label key={v}><input type="radio" name={name} checked={value === v} onChange={() => onChange(v)}/>{text}</label>
      ))}
    </fieldset>
  );
}

export function SelectFilter({ title, options, value, onChange }) {
  return (
    <label className="filter">
      <span>{title}</span>
      <select value={value || ''} onChange={e => onChange(e.target.value || null)}>
        <option value="">Tout</option>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </label>
  );
}

export function PickedFilter({ title, text, onRemove }) {
  return (
    <div className="filter">
      <span>{title}</span>
      <button className="picked" onClick={onRemove} aria-label={`Retirer le filtre ${text}`}>{text}<Icon name="close" size={14}/></button>
    </div>
  );
}
