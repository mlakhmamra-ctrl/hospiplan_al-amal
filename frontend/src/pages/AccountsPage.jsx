import { useState } from 'react';
import { accountsApi, staffApi } from '../api/endpoints';
import FormModal, { Field, SelectField } from '../components/FormModal';
import { ROLE_LABEL, useAuth } from '../hooks/useAuth';
import { useFetch } from '../hooks/useFetch';
import { useForm } from '../hooks/useForm';
import { personName, rowsOf } from '../lib/rows';

const ROLES = Object.entries(ROLE_LABEL).map(([id, name]) => ({ id, name }));

function AccountModal({ account, onClose, onSaved }) {
  const { data } = useFetch(() => staffApi.list());
  const { form, bind } = useForm({
    username: account?.username || '', password: '',
    role: account?.role || 'soignant', staff: account?.staff || '',
  });
  const submit = () => {
    const values = { username: form.username };
    if (form.password) values.password = form.password;
    if (!account?.is_superuser) Object.assign(values, { role: form.role, staff: form.staff || null });
    return account ? accountsApi.update(account.id, values) : accountsApi.create(values);
  };
  const needsStaff = form.role === 'soignant';

  return (
    <FormModal title={account ? `Modifier ${account.username}` : 'Nouveau compte'} submit={submit} onClose={onClose} onSaved={onSaved}>
      <Field id="acc-user" label="Identifiant"><input id="acc-user" required autoComplete="off" {...bind('username')}/></Field>
      <Field id="acc-pass" label={account ? 'Nouveau mot de passe (vide = inchangé)' : 'Mot de passe'}>
        <input id="acc-pass" type="password" autoComplete="new-password" required={!account} {...bind('password')}/>
      </Field>
      {!account?.is_superuser && (
        <>
          <Field id="acc-role" label="Profil">
            <select id="acc-role" {...bind('role')}>{ROLES.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
          </Field>
          <SelectField id="acc-staff" label={`Fiche soignant ${needsStaff ? '(obligatoire)' : '(facultatif)'}`} empty="— Aucune —"
            required={needsStaff} options={rowsOf(data).map(s => ({ id: s.id, name: personName(s) }))} {...bind('staff')}/>
        </>
      )}
    </FormModal>
  );
}

export default function AccountsPage() {
  const { user } = useAuth();
  const { data, error: loadError, reload } = useFetch(() => accountsApi.list());
  const [modal, setModal] = useState(null);
  const [actionError, setError] = useState(null);
  const error = actionError || loadError;

  const toggle = async (a) => {
    if (a.is_active && !confirm(`Désactiver le compte ${a.username} ?`)) return;
    setError(null);
    try { await accountsApi.update(a.id, { is_active: !a.is_active }); reload(); }
    catch (e) { setError(e.message); }
  };

  return (
    <div>
      {modal && <AccountModal account={modal === 'new' ? null : modal} onClose={() => setModal(null)}
        onSaved={() => { setModal(null); reload(); }}/>}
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
            {rowsOf(data).map(a => (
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
