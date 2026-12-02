import { NavLink, useLocation } from 'react-router-dom';
import {
  IconDocument,
  IconGrid,
  IconMonitor,
  IconSettings,
  IconShield,
  IconUser,
} from '../components/icons/Icons';
import logoUrl from '../assets/logo.png';
import './PlannerShell.css';

const NAV = [
  { to: '/admin/dashboard', label: 'Dashboard', icon: IconGrid },
  { to: '/admin/logs', label: 'System Logs', icon: IconDocument },
  { to: '/admin/accounts', label: 'Manage Accounts', icon: IconUser },
  { to: '/admin/fire-code-rules', label: 'Fire Code Rules', icon: IconShield },
  { to: '/admin/display-management', label: 'Display Management', icon: IconMonitor },
  { to: '/admin/settings', label: 'Settings', icon: IconSettings },
];

function IconChevrons({ direction = 'left', size = 18 }) {
  const flip = direction === 'right';
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={flip ? { transform: 'scaleX(-1)' } : undefined}>
      <path d="M13 6l-6 6 6 6M19 6l-6 6 6 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconLogout({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M16 17l5-5-5-5M21 12H9" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function AdminSidebar({
  collapsed = false,
  onToggleCollapse,
  mobileOpen = false,
  onCloseMobile,
  currentUser,
  onLogout,
  onProfile,
}) {
  const { pathname } = useLocation();
  const initials = `${currentUser?.User_FirstName?.[0] || ''}${currentUser?.User_LastName?.[0] || ''}`.toUpperCase() || 'A';

  const handleNavigate = () => {
    if (onCloseMobile) onCloseMobile();
  };

  return (
    <aside
      id="admin-primary-navigation"
      className={`pl-sidebar${collapsed ? ' is-collapsed' : ''}${mobileOpen ? ' is-mobile-open' : ''}`}
      aria-label="Admin navigation"
    >
      <div className="pl-brand">
        <NavLink to="/admin/dashboard" className="pl-brand-link" aria-label="VenFlo admin dashboard" onClick={handleNavigate}>
          <span className="pl-brand-mark">
            <img src={logoUrl} alt="" className="brand-logo-img" aria-hidden="true" />
          </span>
          <span className="pl-brand-text">
            <span className="pl-brand-name">VENFLO</span>
            <span className="pl-brand-role">Administrator</span>
          </span>
        </NavLink>
        <button
          type="button"
          className="pl-toggle"
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-pressed={collapsed}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          data-testid="admin-sidebar-toggle"
        >
          <IconChevrons direction={collapsed ? 'right' : 'left'} />
        </button>
      </div>

      <nav className="pl-nav-scroll" aria-label="Admin navigation">
        <ul className="pl-nav-list">
          {NAV.map((item) => {
            const active = item.to === '/admin/dashboard'
              ? pathname === '/admin' || pathname.startsWith('/admin/dashboard')
              : pathname.startsWith(item.to);
            const Icon = item.icon;
            return (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  onClick={handleNavigate}
                  className={() => `pl-item${active ? ' is-active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                  title={collapsed ? item.label : undefined}
                  aria-label={item.label}
                  data-testid={`admin-sidebar-${item.to.split('/').pop()}`}
                  data-tour={`admin-nav-${item.to.split('/').pop()}`}
                >
                  <span className="pl-item-icon"><Icon size={20} /></span>
                  <span className="pl-item-label">{item.label}</span>
                </NavLink>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="pl-footer">
        <button
          type="button"
          className="pl-user text-left"
          onClick={onProfile}
          aria-label="Open admin profile"
          data-tour="admin-profile"
        >
          <span className="pl-avatar" style={{ color: '#FFFFFF', fontSize: 12, fontWeight: 700 }}>
            {initials}
          </span>
          <span className="pl-user-meta">
            <span className="pl-user-name">
              {currentUser?.User_FirstName} {currentUser?.User_LastName}
            </span>
            <span className="pl-user-email">{currentUser?.User_Email}</span>
          </span>
        </button>

        <button
          type="button"
          className="pl-item pl-logout"
          onClick={onLogout}
          aria-label="Logout"
          title="Logout"
          data-testid="admin-sidebar-logout"
        >
          <span className="pl-item-icon"><IconLogout size={20} /></span>
          <span className="pl-item-label">Logout</span>
        </button>
      </div>
    </aside>
  );
}
