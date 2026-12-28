import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { authApi } from '../api/endpoints';
import { isDemo, ROLE_LABEL, useAuth } from '../hooks/useAuth';
import PasswordModal from './PasswordModal';
import './Layout.css';

const NAV = [
  { to: '/',            icon: '⬡', label: 'Tableau de bord' },
  { to: '/soignants',   icon: '◈', label: 'Soignants', access: 'manager' },
  { to: '/certifications', icon: '★', label: 'Certifications' },
  ...(isDemo ? [] : [{ to: '/formations', icon: '✎', label: 'Formations' }]),
  { to: '/gardes',      icon: '◷', label: 'Gardes' },
  { to: '/affectations',icon: '⊕', label: 'Affectations' },
  { to: '/absences',    icon: '◌', label: 'Absences' },
  { to: '/planning',    icon: '🧬', label: 'Auto-planning', access: 'manager' },
  ...(isDemo ? [] : [{ to: '/comptes', icon: '⚙', label: 'Comptes', access: 'admin' }]),
];

export default function Layout({ children }) {
  const { user, setUser, isAdmin, isManager } = useAuth();
  const [changingPassword, setChangingPassword] = useState(false);
  const items = NAV.filter(({ access }) =>
    !access || (access === 'manager' ? isManager : isAdmin));

  const logout = async () => {
    try { await authApi.logout(); setUser(null); }
    catch (e) { alert(`Déconnexion impossible : ${e.message}`); }
  };

  return (
    <div className="hp-shell">
      <aside className="hp-sidebar">
        <div className="hp-logo">
          <span className="hp-logo-mark">Al</span>
          <div>
            <div className="hp-logo-name">Al Amal</div>
            <div className="hp-logo-sub">HospiPlan</div>
          </div>
        </div>
        <nav className="hp-nav">
          {items.map(({ to, icon, label }) => (
            <NavLink key={to} to={to} end={to==='/'} className={({isActive}) =>
              'hp-nav-item' + (isActive ? ' active' : '')
            }>
              <span className="hp-nav-icon">{icon}</span>
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="hp-sidebar-footer">
          <div style={{color:'var(--text-bright)',fontSize:13}}>{user.staff_name || user.username}</div>
          <div>{ROLE_LABEL[user.role]}</div>
          {!isDemo && (
            <>
              <button className="hp-logout" onClick={() => setChangingPassword(true)}>Mot de passe</button>
              <button className="hp-logout" onClick={logout}>Se déconnecter</button>
            </>
          )}
        </div>
      </aside>
      {changingPassword && <PasswordModal onClose={() => setChangingPassword(false)} />}
      <main className="hp-main">
        {children}
      </main>
    </div>
  );
}
