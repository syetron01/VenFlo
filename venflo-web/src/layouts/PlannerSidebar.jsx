import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import PlannerAvatar from '../components/PlannerAvatar';
import logoUrl from '../assets/logo.png';

/* --------------------------------------------------------------------------
   Icons — inline so the sidebar owns no extra dependencies and every glyph
   inherits currentColor from the active/hover state.
   -------------------------------------------------------------------------- */

function IconDashboard({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="3" width="8" height="8" rx="1.6" stroke="currentColor" strokeWidth="1.6" />
      <rect x="13" y="3" width="8" height="8" rx="1.6" stroke="currentColor" strokeWidth="1.6" />
      <rect x="3" y="13" width="8" height="8" rx="1.6" stroke="currentColor" strokeWidth="1.6" />
      <rect x="13" y="13" width="8" height="8" rx="1.6" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

function IconFolder({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M3 7.5A2.5 2.5 0 015.5 5h3.2c.7 0 1.35.28 1.83.77L12 7.2h6.5A2.5 2.5 0 0121 9.7v7.8a2.5 2.5 0 01-2.5 2.5h-13A2.5 2.5 0 013 17.5v-10z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M3 10h18" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

function IconShield({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 3l7 3v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M9 12l2 2 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconGear({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="7.1" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="12" cy="12" r="2.6" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M18.2 12h2.4M3.4 12h2.4M12 18.2v2.4M12 3.4v2.4M16.4 16.4l1.7 1.7M5.9 5.9l1.7 1.7M16.4 7.6l1.7-1.7M5.9 18.1l1.7-1.7"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconBell({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M13.7 21a2 2 0 01-3.4 0" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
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

function IconChevron({ size = 10 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 10 6" fill="none" aria-hidden="true">
      <path d="M1 1l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconChevrons({ direction = 'left', size = 18 }) {
  const flip = direction === 'right';
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={flip ? { transform: 'scaleX(-1)' } : undefined}>
      <path d="M13 6l-6 6 6 6M19 6l-6 6 6 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function BrandShield({ size = 20 }) {
  return (
    <img src={logoUrl} alt="" width={size} height={size} className="brand-logo-img" aria-hidden="true" />
  );
}

/* --------------------------------------------------------------------------
   Navigation model — exactly six destinations (logout lives in the footer).
   -------------------------------------------------------------------------- */

const NAV_ITEMS = [
  {
    key: 'dashboard',
    label: 'Dashboard',
    to: '/planner/dashboard',
    icon: IconDashboard,
    match: (path) => path === '/planner' || path.startsWith('/planner/dashboard'),
  },
  {
    key: 'projects',
    label: 'Projects',
    to: '/planner/projects',
    icon: IconFolder,
    match: (path) => path.startsWith('/planner/projects'),
  },
  {
    key: 'regulations',
    label: 'Regulations',
    icon: IconShield,
    match: (path) => path.startsWith('/planner/regulations'),
    tree: [
      { label: 'Fire Code References', to: '/planner/regulations/fire-codes' },
      { label: 'Compliance Guidelines', to: '/planner/regulations/guidelines' },
    ],
  },
  {
    key: 'settings',
    label: 'Settings',
    icon: IconGear,
    match: (path) => path.startsWith('/planner/settings'),
    tree: [
      { label: 'Accounts', to: '/planner/settings/account' },
      { label: 'Billing & Plan', to: '/planner/settings/billing' },
      { label: 'Preferences', to: '/planner/settings/preferences' },
    ],
  },
  {
    key: 'notifications',
    label: 'Notifications',
    to: '/planner/notifications',
    icon: IconBell,
    match: (path) => path.startsWith('/planner/notifications'),
    badge: true,
  },
];

export default function PlannerSidebar({
  collapsed = false,
  onToggleCollapse,
  mobileOpen = false,
  onCloseMobile,
  unreadCount = 0,
  hasUrgentUnread = false,
  // True for one beat after a notification lands, so the badge beats once
  // instead of pulsing forever (an endlessly pulsing dot reads as an error).
  pulseDot = false,
  currentUser,
  onLogout,
}) {
  const { pathname } = useLocation();
  const [openTrees, setOpenTrees] = useState(() => ({
    // Both submenus start open so their destinations are visible on first load;
    // the user can still collapse them.
    regulations: true,
    settings: true,
  }));
  const [flyout, setFlyout] = useState(null);
  const parentRefs = useRef({});
  const flyoutRef = useRef(null);

  /* Keep the tree that owns the current route expanded. */
  useEffect(() => {
    setOpenTrees((prev) => ({
      ...prev,
      ...(pathname.startsWith('/planner/regulations') ? { regulations: true } : null),
      ...(pathname.startsWith('/planner/settings') ? { settings: true } : null),
    }));
    setFlyout(null);
  }, [pathname]);

  /* Dismiss the collapsed flyout on Escape or an outside click. */
  useEffect(() => {
    if (!flyout) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') setFlyout(null);
    };
    const onPointer = (event) => {
      if (event.target.closest('.pl-flyout') || event.target.closest('[data-flyout-parent]')) return;
      setFlyout(null);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointer);
    };
  }, [flyout]);

  /* Move focus into the flyout once it opens so keyboard users can tab through. */
  useEffect(() => {
    if (flyout && flyoutRef.current) {
      const first = flyoutRef.current.querySelector('a, button');
      if (first) first.focus();
    }
  }, [flyout]);

  const toggleTree = (item) => {
    if (collapsed) {
      const node = parentRefs.current[item.key];
      const viewportTop = node ? node.getBoundingClientRect().top : 120;
      const top = Math.max(12, Math.min(viewportTop, window.innerHeight - 170));
      setFlyout((prev) => (prev?.key === item.key ? null : { key: item.key, top }));
      return;
    }
    setFlyout(null);
    setOpenTrees((prev) => ({ ...prev, [item.key]: !prev[item.key] }));
  };

  const handleNavigate = () => {
    setFlyout(null);
    if (onCloseMobile) onCloseMobile();
  };

  const flyoutItem = flyout ? NAV_ITEMS.find((item) => item.key === flyout.key) : null;

  return (
    <aside
      id="primary-navigation"
      className={`pl-sidebar${collapsed ? ' is-collapsed' : ''}${mobileOpen ? ' is-mobile-open' : ''}`}
      aria-label="Primary navigation"
    >
      {/* ---------- Brand header ---------- */}
      <div className="pl-brand">
        <NavLink to="/planner/dashboard" className="pl-brand-link" aria-label="VenFlo dashboard" onClick={handleNavigate}>
          <span className="pl-brand-mark">
            <BrandShield size={18} />
          </span>
          <span className="pl-brand-name">VENFLO</span>
        </NavLink>
        <button
          type="button"
          className="pl-toggle"
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-pressed={collapsed}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          data-testid="sidebar-toggle"
        >
          <IconChevrons direction={collapsed ? 'right' : 'left'} />
        </button>
      </div>

      {/* ---------- Navigation ---------- */}
      <nav className="pl-nav-scroll" aria-label="Main navigation">
        <ul className="pl-nav-list">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const parentActive = item.match(pathname);

            if (item.tree) {
              const isOpen = !!openTrees[item.key];
              return (
                <li key={item.key}>
                  <button
                    ref={(node) => { parentRefs.current[item.key] = node; }}
                    type="button"
                    className={`pl-item pl-parent${parentActive ? ' is-tree-active' : ''}`}
                    onClick={() => toggleTree(item)}
                    aria-expanded={collapsed ? flyout?.key === item.key : isOpen}
                    aria-controls={!collapsed ? `pl-submenu-${item.key}` : undefined}
                    aria-label={item.label}
                    title={collapsed ? item.label : undefined}
                    data-flyout-parent={collapsed ? '' : undefined}
                    data-testid={`sidebar-${item.key}`}
                    data-tour={`planner-nav-${item.key}`}
                  >
                    <span className="pl-item-icon"><Icon /></span>
                    <span className="pl-item-label">{item.label}</span>
                    <span className={`pl-chevron${isOpen ? ' is-open' : ''}`} aria-hidden="true">
                      <IconChevron />
                    </span>
                  </button>

                  {!collapsed && (
                    <div
                      className={`pl-submenu${isOpen ? ' is-open' : ''}`}
                      id={`pl-submenu-${item.key}`}
                    >
                      <ul>
                        {item.tree.map((sub) => (
                          <li key={sub.to}>
                            <NavLink
                              to={sub.to}
                              className={({ isActive }) => `pl-subitem${isActive ? ' is-active' : ''}`}
                              onClick={handleNavigate}
                              data-testid={`sidebar-${item.key}-${sub.to.split('/').pop()}`}
                              data-tour={`planner-nav-${item.key}-${sub.to.split('/').pop()}`}
                            >
                              {sub.label}
                            </NavLink>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </li>
              );
            }

            return (
              <li key={item.key}>
                <NavLink
                  to={item.to}
                  className={() => `pl-item${parentActive ? ' is-active' : ''}`}
                  aria-current={parentActive ? 'page' : undefined}
                  aria-label={item.label}
                  title={collapsed ? item.label : undefined}
                  onClick={handleNavigate}
                  data-testid={`sidebar-${item.key}`}
                  data-tour={`planner-nav-${item.key}`}
                >
                  <span className="pl-item-icon">
                    <Icon />
                    {item.badge && unreadCount > 0 && (
                      <span
                        className="pl-badge notification-dot"
                        data-pulse={pulseDot ? 'true' : undefined}
                        style={hasUrgentUnread ? undefined : { background: '#0F6B7A' }}
                        aria-hidden="true"
                      >
                        {unreadCount > 99 ? '99+' : unreadCount}
                      </span>
                    )}
                  </span>
                  <span className="pl-item-label">{item.label}</span>
                </NavLink>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* ---------- Bottom-pinned profile + logout ---------- */}
      <div className="pl-footer">
        <div className="pl-user" data-tour="planner-profile">
          <div className="pl-avatar">
            <PlannerAvatar avatarId={currentUser?.User_Avatar} size={34} />
          </div>
          <div className="pl-user-meta">
            <span className="pl-user-name">
              {currentUser?.User_FirstName} {currentUser?.User_LastName}
            </span>
            <span className="pl-user-email">{currentUser?.User_Email}</span>
          </div>
        </div>

        <button
          type="button"
          className="pl-item pl-logout"
          onClick={onLogout}
          aria-label="Logout"
          title="Logout"
          data-testid="sidebar-logout"
        >
          <span className="pl-item-icon"><IconLogout /></span>
          <span className="pl-item-label">Logout</span>
        </button>
      </div>

      {/* ---------- Collapsed-mode flyout submenu ---------- */}
      {collapsed && flyoutItem?.tree && (
        <div className="pl-flyout" ref={flyoutRef} role="menu" aria-label={flyoutItem.label} style={{ top: flyout.top }}>
          <span className="pl-flyout-title">{flyoutItem.label}</span>
          {flyoutItem.tree.map((sub) => (
            <NavLink
              key={sub.to}
              to={sub.to}
              role="menuitem"
              className={({ isActive }) => `pl-flyout-item${isActive ? ' is-active' : ''}`}
              onClick={handleNavigate}
            >
              {sub.label}
            </NavLink>
          ))}
        </div>
      )}
    </aside>
  );
}
