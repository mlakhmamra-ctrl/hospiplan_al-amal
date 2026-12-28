import { useState } from 'react';
import { authApi } from '../api/endpoints';

export default function PasswordModal({ onClose }) {
  const [form, setForm] = useState({ current: '', password: '', confirm: '' });
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr]   = useState(null);

  const save = async (e) => {
    e.preventDefault();
    if (form.password !== form.confirm) { setErr('Les deux nouveaux mots de passe diffèrent.'); return; }
    setSaving(true); setErr(null);
    try {
      await authApi.changePassword({ current_password: form.current, new_password: form.password });
      setDone(true);
    } catch (e) { setErr(e.message); setSaving(false); }
  };

  const field = (key, label, autoComplete) => (
    <div className="form-row">
      <label className="form-label" htmlFor={`pwd-${key}`}>{label}</label>
      <input id={`pwd-${key}`} type="password" required autoComplete={autoComplete}
        value={form[key]} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}/>
    </div>
  );

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <form className="modal" onSubmit={save}>
        <div className="modal-title">Changer mon mot de passe</div>
        {err && <div className="alert alert-error" role="alert">{err}</div>}
        {done ? <div className="alert alert-success" role="status">Mot de passe modifié.</div> : (
          <>
            {field('current', 'Mot de passe actuel', 'current-password')}
            {field('password', 'Nouveau mot de passe', 'new-password')}
            {field('confirm', 'Confirmer le nouveau mot de passe', 'new-password')}
          </>
        )}
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>{done ? 'Fermer' : 'Annuler'}</button>
          {!done && <button className="btn btn-primary" disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer'}</button>}
        </div>
      </form>
    </div>
  );
}
