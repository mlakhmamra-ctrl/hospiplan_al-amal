import { useState } from 'react';
import { authApi } from '../api/endpoints';
import { Logo } from '../components/Icon';
import { useAuth } from '../hooks/useAuth';

export default function LoginPage() {
  const { setUser } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr]   = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      const res = await authApi.login({ username, password });
      setUser(res.data.user);
    } catch (e) {
      setErr(e.status === 429 ? 'Trop de tentatives. Réessayez dans une minute.' : e.message);
      setBusy(false);
    }
  };

  return (
    <div className="login-shell">
      <form className="login-form" onSubmit={submit}>
        <Logo size={44}/>
        <h1>Connexion à HospiPlan</h1>
        <p className="page-sub">Hôpital Al Amal, espace du personnel.</p>
        {err && <div className="alert alert-error" role="alert">{err}</div>}
        <div className="form-row">
          <label className="form-label" htmlFor="username">Identifiant</label>
          <input id="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck="false" autoFocus required
            value={username} onChange={e => setUsername(e.target.value)}/>
        </div>
        <div className="form-row">
          <label className="form-label" htmlFor="password">Mot de passe</label>
          <input id="password" type={shown ? 'text' : 'password'} autoComplete="current-password" autoCapitalize="none" required
            value={password} onChange={e => setPassword(e.target.value)}/>
        </div>
        <label className="check-row"><input type="checkbox" checked={shown} onChange={e => setShown(e.target.checked)}/>Afficher le mot de passe</label>
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Connexion…' : 'Se connecter'}</button>
      </form>
    </div>
  );
}
