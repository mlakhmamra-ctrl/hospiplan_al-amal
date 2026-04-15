import { NavLink, useLocation } from 'react-router-dom';
import './Layout.css';

const NAV = [
  { to: '/',            icon: '⬡', label: 'Tableau de bord' },
  { to: '/soignants',   icon: '◈', label: 'Soignants' },
  { to: '/certifications', icon: '★', label: 'Certifications' },
  { to: '/gardes',      icon: '◷', label: 'Gardes' },
  { to: '/affectations',icon: '⊕', label: 'Affectations' },
  { to: '/absences',    icon: '◌', label: 'Absences' },
  { to: '/planning',    icon: '🧬', label: 'Auto-planning' },
];

export default function Layout({ children }) {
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
          {NAV.map(({ to, icon, label }) => (
            <NavLink key={to} to={to} end={to==='/'} className={({isActive}) =>
              'hp-nav-item' + (isActive ? ' active' : '')
            }>
              <span className="hp-nav-icon">{icon}</span>
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="hp-sidebar-footer">Phase 2 · Django + React</div>
      </aside>
      <main className="hp-main">
        {children}
      </main>
    </div>
  );
}
