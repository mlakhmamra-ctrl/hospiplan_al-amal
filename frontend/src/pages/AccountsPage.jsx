import { useCallback, useEffect, useState } from 'react';
import { accountsApi, staffApi } from '../api/endpoints';
import { ROLE_LABEL, useAuth } from '../hooks/useAuth';

function AccountModal({ account, onClose, onSaved }) {
  const isNew = !account;
  const [staffList, setStaffList] = useState([]);
  const [form, setForm] = useState({
    username: account?.username || '', password: '',
    role: account?.role || 'soignant', staff: account?.staff || '',
  });
  const [saving, setSaving] = useState(false);
  const [err, setErr]       = useState(null);

  useEffect(() => {
    staffApi.list().then(r => setStaffList(r.data.results || r.data)).catch(e => setErr(e.message));
  }, []);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const save = async (e) => {
    e.preventDefault();
    setSaving(true); setErr(null);
    const data = { username: form.username };
    if (form.password) data.password = form.password;
    if (!account?.is_superuser) Object.assign(data, { role: form.role, staff: form.staff || null });
    try {
      await (isNew ? accountsApi.create(data) : accountsApi.update(account.id, data));
      onSaved();
    } catch (e) { setErr(e.message); setSaving(false); }
  };

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <form className="modal" onSubmit={save}>
        <div className="modal-title">{isNew ? 'Nouveau compte' : `Modifier ${account.username}`}</div>
        {err && <div className="alert alert-error" role="alert">{err}</div>}
        <div className="form-row">
          <label className="form-label" htmlFor="acc-user">Identifiant</label>
          <input id="acc-user" required autoComplete="off" value={form.username}
            onChange={e => set('username', e.target.value)}/>
        </div>
        <div className="form-row">
          <label className="form-label" htmlFor="acc-pass">
            {isNew ? 'Mot de passe' : 'Nouveau mot de passe (vide = inchangé)'}
          </label>
          <input id="acc-pass" type="password" autoComplete="new-password" required={isNew}
            value={form.password} onChange={e => set('password', e.target.value)}/>
        </div>
        {!account?.is_superuser && (
          <>
            <div className="form-row">
              <label className="form-label" htmlFor="acc-role">Profil</label>
              <select id="acc-role" value={form.role} onChange={e => set('role', e.target.value)}>
                {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div className="form-row">
              <label className="form-label" htmlFor="acc-staff">
                Fiche soignant {form.role === 'soignant' ? '(obligatoire)' : '(facultatif)'}
              </label>
              <select id="acc-staff" value={form.staff} required={form.role === 'soignant'}
                onChange={e => set('staff', e.target.value)}>
                <option value="">— Aucune —</option>
                {staffList.map(s => <option key={s.id} value={s.id}>{s.first_name} {s.last_name}</option>)}
              </select>
            </div>
          </>
        )}
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Annuler</button>
          <button className="btn btn-primary" disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer'}</button>
        </div>
      </form>
    </div>
  );
}

export default function AccountsPage() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [modal, setModal] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(() => accountsApi.list()
    .then(r => { setItems(r.data.results || r.data); setError(null); })
    .catch(e => setError(e.message)), []);

  useEffect(() => { load(); }, [load]);

  const toggle = async (a) => {
    if (a.is_active && !confirm(`Désactiver le compte ${a.username} ?`)) return;
    try { await accountsApi.update(a.id, { is_active: !a.is_active }); load(); }
    catch (e) { setError(e.message); }
  };

  return (
    <div>
      {modal && <AccountModal account={modal === 'new' ? null : modal} onClose={() => setModal(null)}
        onSaved={() => { setModal(null); load(); }}/>}
      <div className="page-header">
        <div>
          <div className="page-title">Comptes</div>
          <div className="page-sub">Accès à l'application</div>
        </div>
        <button className="btn btn-primary" onClick={() => setModal('new')}>+ Nouveau compte</button>
      </div>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="card" style={{padding:0}}>
        <table className="hp-table">
          <thead><tr><th>Identifiant</th><th>Profil</th><th>Fiche soignant</th><th>Statut</th><th></th></tr></thead>
          <tbody>
            {items.map(a => (
              <tr key={a.id}>
                <td data-label="Identifiant" style={{fontWeight:500}}>{a.username}</td>
                <td data-label="Profil">{ROLE_LABEL[a.role] || 'Aucun accès'}</td>
                <td data-label="Fiche">{a.staff_name || '—'}</td>
                <td data-label="Statut"><span className={`badge ${a.is_active ? 'badge-teal' : 'badge-red'}`}>{a.is_active ? 'Actif' : 'Désactivé'}</span></td>
                <td style={{textAlign:'right'}}>
                  <button className="btn btn-ghost btn-sm" onClick={() => setModal(a)}>Modifier</button>{' '}
                  {a.username !== user.username && (
                    <button className="btn btn-danger btn-sm" onClick={() => toggle(a)}>{a.is_active ? 'Désactiver' : 'Réactiver'}</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
