import { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { authApi } from '../api/endpoints';
import { isDemo, ROLE_LABEL, useAuth } from '../hooks/useAuth';
import { applyTheme, currentTheme } from '../lib/theme';
import CommandPalette from './CommandPalette';
import Icon, { Logo } from './Icon';
import PasswordModal from './PasswordModal';
import Person from './Person';
import './Layout.css';

const NAV = [
  { to: '/',            icon: 'home', label: 'Accueil', group: 'Planning' },
  { to: '/gardes',      icon: 'calendar', label: 'Gardes', group: 'Planning' },
  { to: '/affectations',icon: 'link', label: 'Affectations', group: 'Planning', access: 'manager' },
  { to: '/planning',    icon: 'spark', label: 'Remplissage automatique', group: 'Planning', access: 'manager' },
  { to: '/chiffres',    icon: 'chart', label: 'Chiffres', group: 'Planning', access: 'manager' },
  { to: '/soignants',   icon: 'people', label: 'Soignants', group: 'Équipe', access: 'manager' },
  { to: '/absences',    icon: 'away', label: 'Absences', group: 'Équipe' },
  { to: '/certifications', icon: 'badge', label: 'Certifications', group: 'Équipe' },
  ...(isDemo ? [] : [{ to: '/formations', icon: 'book', label: 'Formations', group: 'Équipe' }]),
  ...(isDemo ? [] : [{ to: '/comptes', icon: 'key', label: 'Comptes', group: 'Administration', access: 'admin' }]),
];

export default function Layout({ children }) {
  const { user, setUser, isAdmin, isManager } = useAuth();
  const [changingPassword, setChangingPassword] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [theme, setTheme] = useState(currentTheme);
  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    applyTheme(next, true); setTheme(next);
  };

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearching(s => !s); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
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

  const groups = [...new Set(items.map(i => i.group))];
  const name = user.staff_name || user.username;

  return (
    <div className="hp-shell">
      <aside className={`hp-sidebar ${menuOpen ? 'open' : ''}`} id="menu">
        <div className="hp-logo">
          <Logo/>
          <div><b>HospiPlan</b><small>Hôpital Al Amal</small></div>
        </div>
        <nav className="hp-nav" aria-label="Menu principal">
          {groups.map(g => (
            <div key={g} className="hp-nav-group">
              <span className="hp-nav-title">{isManager || g === 'Planning' ? g : 'Mon dossier'}</span>
              {items.filter(i => i.group === g).map(link)}
            </div>
          ))}
        </nav>
        {isDemo ? (
          <div className="hp-user"><Person name={name} sub={ROLE_LABEL[user.role]}/></div>
        ) : (
          <details className="hp-user">
            <summary><Person name={name} sub={ROLE_LABEL[user.role]}/><Icon name="more" size={18}/></summary>
            <div className="hp-user-menu">
              <p><b>{name}</b><small>{ROLE_LABEL[user.role]}</small></p>
              <button onClick={() => { closeMenu(); setChangingPassword(true); }}>Changer le mot de passe</button>
              <button onClick={logout}>Se déconnecter</button>
            </div>
          </details>
        )}
      </aside>
      {menuOpen && <div className="hp-scrim" onClick={closeMenu}/>}
      {changingPassword && <PasswordModal onClose={() => setChangingPassword(false)} />}
      {searching && <CommandPalette pages={items} withStaff={isManager} onClose={() => setSearching(false)}/>}
      <div className="hp-body">
        <header className="hp-top">
          <span className="hp-top-logo"><Logo size={28}/><b>HospiPlan</b><small>Hôpital Al Amal</small></span>
          <button className="search-btn" onClick={() => setSearching(true)}>
            <Icon name="search" size={18}/><span>Rechercher…</span><kbd>Ctrl K</kbd>
          </button>
          <button className="icon-btn" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Passer au thème clair' : 'Passer au thème sombre'}>
            <Icon name={theme === 'dark' ? 'sun' : 'moon'}/>
          </button>
        </header>
        <main className="hp-main">{children}</main>
      </div>
      <nav className="hp-tabs" aria-label="Accès rapide">
        {items.filter(i => tabs.includes(i.to)).map(i => link(i))}
        <button className="hp-nav-item" onClick={() => setMenuOpen(o => !o)} aria-expanded={menuOpen} aria-controls="menu">
          <Icon name={menuOpen ? 'close' : 'menu'}/><span>Menu</span>
        </button>
      </nav>
    </div>
  );
}
