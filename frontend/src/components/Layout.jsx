import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { authApi } from '../api/endpoints';
import { isDemo, ROLE_LABEL, useAuth } from '../hooks/useAuth';
import Icon, { Star } from './Icon';
import PasswordModal from './PasswordModal';
import './Layout.css';

const NAV = [
  { to: '/',            icon: 'home', label: 'Tableau de bord' },
  { to: '/soignants',   icon: 'people', label: 'Soignants', access: 'manager' },
  { to: '/certifications', icon: 'badge', label: 'Certifications' },
  ...(isDemo ? [] : [{ to: '/formations', icon: 'book', label: 'Formations' }]),
  { to: '/gardes',      icon: 'calendar', label: 'Gardes' },
  { to: '/affectations',icon: 'link', label: 'Affectations', access: 'manager' },
  { to: '/absences',    icon: 'away', label: 'Absences' },
  { to: '/planning',    icon: 'spark', label: 'Auto-planning', access: 'manager' },
  ...(isDemo ? [] : [{ to: '/comptes', icon: 'key', label: 'Comptes', access: 'admin' }]),
];

export default function Layout({ children }) {
  const { user, setUser, isAdmin, isManager } = useAuth();
  const [changingPassword, setChangingPassword] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const items = NAV.filter(({ access }) =>
    !access || (access === 'manager' ? isManager : isAdmin));

  const logout = async () => {
    try { await authApi.logout(); setUser(null); }
    catch (e) { alert(`Déconnexion impossible : ${e.message}`); }
  };

  const closeMenu = () => setMenuOpen(false);
  const link = ({ to, icon, label }) => (
    <NavLink key={to} to={to} end={to === '/'} onClick={closeMenu}
      className={({ isActive }) => 'hp-nav-item' + (isActive ? ' active' : '')}>
      <Icon name={icon}/><span>{label}</span>
    </NavLink>
  );
  // Sur téléphone : les pages les plus consultées en bas, le reste dans le menu
  const tabs = ['/', '/gardes', isDemo ? '/certifications' : '/formations', '/absences'];

  return (
    <div className="hp-shell">
      <aside className={`hp-sidebar ${menuOpen ? 'open' : ''}`} id="menu">
        <div className="hp-logo">
          <Star/>
          <div>
            <div className="hp-logo-name">HospiPlan</div>
            <div className="hp-logo-sub">Hôpital Al Amal</div>
          </div>
        </div>
        <nav className="hp-nav" aria-label="Menu principal">{items.map(link)}</nav>
        <div className="hp-sidebar-footer">
          <div className="hp-user">{user.staff_name || user.username}</div>
          <div>{ROLE_LABEL[user.role]}</div>
          {!isDemo && (
            <>
              <button className="hp-logout" onClick={() => { closeMenu(); setChangingPassword(true); }}>Mot de passe</button>
              <button className="hp-logout" onClick={logout}>Se déconnecter</button>
            </>
          )}
        </div>
      </aside>
      {menuOpen && <div className="hp-scrim" onClick={closeMenu}/>}
      {changingPassword && <PasswordModal onClose={() => setChangingPassword(false)} />}
      <main className="hp-main">{children}</main>
      <nav className="hp-tabs" aria-label="Accès rapide">
        {items.filter(i => tabs.includes(i.to)).map(i => link({ ...i, label: i.to === '/' ? 'Accueil' : i.label }))}
        <button className="hp-nav-item" onClick={() => setMenuOpen(o => !o)} aria-expanded={menuOpen} aria-controls="menu">
          <Icon name={menuOpen ? 'close' : 'menu'}/><span>Menu</span>
        </button>
      </nav>
    </div>
  );
}
