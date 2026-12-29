import { createContext, useContext } from 'react';

export const AuthContext = createContext(null);

export const isDemo = import.meta.env.VITE_DEMO_MODE === 'true';

export const ROLE_LABEL = {
  admin: 'Administrateur',
  cadre: 'Cadre de santé',
  soignant: 'Soignant',
};

export function useAuth() {
  const { user, setUser } = useContext(AuthContext);
  const isManager = user?.role === 'admin' || user?.role === 'cadre';
  const managed = user?.services || [];   // services dirigés par un cadre ; vide = pas de limite
  return {
    user,
    setUser,
    isAdmin: user?.role === 'admin',
    isManager,
    managed,
    canEditService: (name) => isManager && (managed.length === 0 || managed.includes(name)),
  };
}
