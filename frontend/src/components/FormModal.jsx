import { useEffect, useState } from 'react';

/** Étiquette reliée à son champ. `id` est celui du champ. */
export function Field({ id, label, children }) {
  return (
    <div className="form-row">
      <label className="form-label" htmlFor={id}>{label}</label>
      {children}
    </div>
  );
}

/** Liste déroulante : options = [{ id, name }]. */
export function SelectField({ id, label, options, empty = '— Sélectionner —', ...rest }) {
  return (
    <Field id={id} label={label}>
      <select id={id} {...rest}>
        <option value="">{empty}</option>
        {options.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </Field>
  );
}

export function CheckField({ id, label, ...rest }) {
  return (
    <div className="form-row check-row">
      <input type="checkbox" id={id} {...rest}/>
      <label htmlFor={id}>{label}</label>
    </div>
  );
}

/** Fenêtre de saisie. `submit` retourne la promesse de l'appel à l'API ; son erreur s'affiche dans la fenêtre. */
export default function FormModal({ title, submit, action = 'Enregistrer', onClose, onSaved, children }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true); setError(null);
    try { onSaved((await submit()).data); }
    catch (err) { setError(err.message); setSaving(false); }
  };

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <form className="modal" role="dialog" aria-modal="true" aria-label={title} onSubmit={save}>
        <div className="modal-title">{title}</div>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        {children}
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Annuler</button>
          <button className="btn btn-primary" disabled={saving}>{saving ? 'Enregistrement…' : action}</button>
        </div>
      </form>
    </div>
  );
}
