import { useState } from 'react';
import { authApi } from '../api/endpoints';
import { Logo } from '../components/Icon';
import { useAuth } from '../hooks/useAuth';

// Dessin de fond : la frise des gardes, matin, après-midi et nuit
const ART = Array.from({ length: 13 }, (_, r) => {
  const shift = (r * 7) % 24 - 12;
  return [[shift - 34, 30, 'night'], [shift, 30, 'morning'], [shift + 34, 30, 'afternoon'], [shift + 68, 30, 'night'], [shift + 102, 30, 'morning']];
});

export default function LoginPage() {
  const { setUser } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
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
          <input id="username" autoComplete="username" autoFocus required
            value={username} onChange={e => setUsername(e.target.value)}/>
        </div>
        <div className="form-row">
          <label className="form-label" htmlFor="password">Mot de passe</label>
          <input id="password" type="password" autoComplete="current-password" required
            value={password} onChange={e => setPassword(e.target.value)}/>
        </div>
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Connexion…' : 'Se connecter'}</button>
      </form>
      <div className="login-art" aria-hidden="true">
        {ART.map((row, r) => (
          <div key={r} className="art-row">
            {row.map(([left, width, period], i) => (
              <i key={i} className={`edge-${period}`} style={{ left: `${left}%`, width: `${width}%`, animationDelay: `${(r + i) * 60}ms` }}/>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
