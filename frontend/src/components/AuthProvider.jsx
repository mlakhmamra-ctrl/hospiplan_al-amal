import { useEffect, useMemo, useState } from 'react';
import { authApi } from '../api/endpoints';
import { AuthContext } from '../hooks/useAuth';
import LoginPage from '../pages/LoginPage';

export default function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined);   // undefined : session en cours de vérification
  const [error, setError] = useState(null);

  useEffect(() => {
    authApi.me().then(r => setUser(r.data.user)).catch(e => setError(e.message));
    const expired = () => setUser(null);
    window.addEventListener('auth:expired', expired);
    return () => window.removeEventListener('auth:expired', expired);
  }, []);

  const value = useMemo(() => ({ user, setUser }), [user]);

  if (error) return <div className="login-shell"><div className="alert alert-error">{error}</div></div>;
  if (user === undefined) return <div className="login-shell">Chargement…</div>;
  return (
    <AuthContext.Provider value={value}>
      {user ? children : <LoginPage />}
    </AuthContext.Provider>
  );
}
