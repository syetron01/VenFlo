import { useEffect, useState } from 'react';
import { Outlet, NavLink, useNavigate, useLocation, useMatch } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { logout } from '../store/authSlice';
import { fetchProjects } from '../store/projectSlice';
import { fetchAssets, fetchVenueTypes } from '../store/assetSlice';
import { fetchRules, fetchArticles, fetchGuidelines, fetchOccupancyFactors } from '../store/complianceSlice';
import { fetchNotifications } from '../store/notificationSlice';
import ProjectLive from '../components/ProjectLive';

/* ---------- Top navbar: the three top-level destinations ---------- */
const topnavLinks = [
  { to: '/planner/dashboard', label: 'Dashboard', matchPrefix: null },
  { to: '/planner/regulations/fire-codes', label: 'Regulations', matchPrefix: '/planner/regulations/' },
  { to: '/planner/notifications', label: 'Notifications', matchPrefix: null },
];

/* ---------- Side navbar: the persistent menu, shown on every page ---------- */
const sidebarMenu = [
  { to: '/planner/dashboard', label: 'Home', icon: 'home' },
  { to: '/planner/projects', label: 'Projects', icon: 'projects' },
  { to: '/planner/settings/account', label: 'Settings', icon: 'gear' },
];

/* Sections with sub-pages append their own group below the menu rather than
   replacing it — swapping the sidebar out left Home and Projects unreachable
   from inside Regulations or Settings. */
const sectionSidebars = {
  regulations: {
    label: 'Regulations',
    items: [
      { to: '/planner/regulations/fire-codes', label: 'Fire Code References', icon: 'flame' },
      { to: '/planner/regulations/guidelines', label: 'Compliance Guidelines', icon: 'clipboard' },
    ],
  },
  settings: {
    label: 'Settings',
    items: [
      { to: '/planner/settings/account', label: 'Account', icon: 'user-profile' },
      { to: '/planner/settings/preferences', label: 'Preferences', icon: 'sliders' },
    ],
  },
};

// Pages that trade the 220px menu for the narrow workflow rail. Review &
// Confirm joined them when it became a working screen — a floor plan and a
// chat panel side by side need the width.
const workflowPaths = ['editor', 'compliance', 'simulation', 'flow-analytics', 'reports', 'share', 'review'];

/* ---------- Inline SVG icon components matching the HTML prototype exactly ---------- */
function IconProjects({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
function IconLayout({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <rect x="3" y="4" width="18" height="14" rx="2" stroke="currentColor" strokeWidth="1.6" />
      <path d="M3 9h18" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}
function IconCompliance({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <path d="M12 3l7 3v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}
function IconAnalytics({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.6" />
      <path d="M12 12l4-3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
function IconSim({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <polygon points="6,4 20,12 6,20" fill="currentColor" />
    </svg>
  );
}
function BrandShield({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <path d="M12 2L3 7v6c0 5 4 8.5 9 9 5-.5 9-4 9-9V7l-9-5z" stroke="white" strokeWidth="1.6" />
      <path d="M9 12l2 2 4-4" stroke="white" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconFlame({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <path d="M12 2c1 3-1 4-1 6a3 3 0 006 0c1.5 2 2 4.5 2 6.5A7.5 7.5 0 0112 22a7.5 7.5 0 01-7-9.5C5.5 9 8 7 8 4.5 9 6 9.5 7 9.5 7 10 5 11 3 12 2z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}
function IconClipboard({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <rect x="6" y="3" width="12" height="18" rx="2" stroke="currentColor" strokeWidth="1.6" />
      <path d="M9 3V2h6v1" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M9 9h6M9 13h6M9 17h3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}
function IconUserProfile({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="8" r="3.5" stroke="currentColor" strokeWidth="1.6" />
      <path d="M5 20c1.2-3.5 4-5.5 7-5.5s5.8 2 7 5.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
function IconSliders({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <path d="M4 6h10M4 12h16M4 18h7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="16" cy="6" r="2" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="9" cy="18" r="2" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

function IconHome({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <path d="M4 10.5L12 4l8 6.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6 9.5V20h12V9.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10 20v-5h4v5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
/* The ring is what makes this read as a cog — teeth radiating off a bare
   centre just look like a sun at 16px. */
function IconGear({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="7.1" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="12" cy="12" r="2.6" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M18.2 12h2.4M3.4 12h2.4M12 18.2v2.4M12 3.4v2.4M16.4 16.4l1.7 1.7M5.9 5.9l1.7 1.7M16.4 7.6l1.7-1.7M5.9 18.1l1.7-1.7"
        stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"
      />
    </svg>
  );
}

const iconMap = { home: IconHome, gear: IconGear, projects: IconProjects, flame: IconFlame, clipboard: IconClipboard, 'user-profile': IconUserProfile, sliders: IconSliders };
function IconShare({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <rect x="3" y="3" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
      <path d="M14 14h3v3h-3zM19 19h2M17 21h-3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

const tileIconMap = { layout: IconLayout, compliance: IconCompliance, analytics: IconAnalytics, sim: IconSim, reports: IconClipboard, share: IconShare };

export default function PlannerLayout() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  // The layout route owns no :id param, so read it from the matched child path;
  // useParams() here is always empty and made every rail tile fall back to the
  // project list.
  const projectMatch = useMatch('/planner/projects/:id/*');
  const id = projectMatch?.params?.id;
  const { currentUser } = useSelector((state) => state.auth);
  const { notifications } = useSelector((state) => state.notifications);
  const unreadCount = notifications.filter((n) => !n.Notif_IsRead && n.Notif_UserID === currentUser?.User_ID).length;

  const isWorkflowPage = workflowPaths.some((p) => location.pathname.includes(p));
  const isEditorPage = location.pathname.endsWith('/editor');
  const [workflowOpen, setWorkflowOpen] = useState(false);
  const [navigationOpen, setNavigationOpen] = useState(false);

  useEffect(() => { setNavigationOpen(false); }, [location.pathname]);

  /* The menu is always there; a section with sub-pages adds its own group. */
  const section = location.pathname.includes('/regulations/')
    ? sectionSidebars.regulations
    : location.pathname.includes('/settings/')
    ? sectionSidebars.settings
    : null;

  /* Home and Settings both live under a parent route with children, so an
     exact NavLink match never fires on them. Decide active here instead. */
  const isMenuItemActive = (to) => (
    to === '/planner/dashboard'
      ? location.pathname === '/planner' || location.pathname.startsWith('/planner/dashboard')
      : to === '/planner/settings/account'
        ? location.pathname.startsWith('/planner/settings/')
        : location.pathname.startsWith('/planner/projects')
  );

  /* Hydrate store from the API on mount (falls back to seeded mock data if the backend is offline) */
  useEffect(() => {
    dispatch(fetchProjects());
    dispatch(fetchAssets());
    dispatch(fetchVenueTypes());
    dispatch(fetchNotifications());
    dispatch(fetchRules());
    dispatch(fetchArticles());
    dispatch(fetchGuidelines());
    dispatch(fetchOccupancyFactors());
  }, [dispatch]);

  /* Build workflow tile routes using the current project ID */
  const workflowTiles = [
    { to: id ? `/planner/projects/${id}/editor` : '/planner/projects', label: 'Layout', sub: 'Design', icon: 'layout' },
    { to: id ? `/planner/projects/${id}/compliance` : '/planner/projects', label: 'Violation\nCheck', sub: 'Verify', icon: 'compliance' },
    { to: id ? `/planner/projects/${id}/flow-analytics` : '/planner/projects', label: 'Heat Map', sub: 'Analyze', icon: 'analytics' },
    { to: id ? `/planner/projects/${id}/simulation` : '/planner/projects', label: 'Simulation', sub: 'Simulate', icon: 'sim' },
    // Reports freezes what the steps above produced: version statistics, the
    // compliance audit, and a completed flow run.
    { to: id ? `/planner/projects/${id}/reports` : '/planner/projects', label: 'Reports', sub: 'Export', icon: 'reports' },
    // Final step: publish the venue's Share Layout so on-site
    // responders can reach the plan without an account.
    { to: id ? `/planner/projects/${id}/share` : '/planner/projects', label: 'Share\nLayout', sub: 'Deploy', icon: 'share' },
  ];

  const handleLogout = () => {
    dispatch(logout());
    navigate('/');
  };

  const getInitials = () => {
    const first = currentUser?.User_FirstName?.[0] || '';
    const last = currentUser?.User_LastName?.[0] || '';
    return (first + last).toUpperCase() || '?';
  };

  return (
    <div className={'relative flex h-dvh bg-venflo-bg' + ((location.pathname === '/planner' || location.pathname === '/planner/dashboard') ? ' planner-shell--dashboard' : '')} style={{ fontFamily: "'Inter', -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif" }}>
      {/* ========== SIDEBAR ========== */}
      {!isWorkflowPage ? (
        /* Standard sidebar — 220px, white, Dashboard/Projects/Notifications pages */
        <aside className="w-[220px] min-w-[220px] bg-white border-r border-venflo-border flex flex-col justify-between" style={{ minHeight: '100vh' }}>
          <div style={{ padding: '24px 16px 0' }}>
            <p className="text-[11px] font-bold text-venflo-text-soft tracking-widest uppercase px-2.5 pb-2.5">Menu</p>
            {sidebarMenu.map((item) => {
              const IconComp = iconMap[item.icon];
              const active = isMenuItemActive(item.to);
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={`flex items-center gap-2.5 px-2.5 py-2.5 rounded-lg text-sm font-semibold mb-1 transition-colors ${
                    active ? 'bg-venflo-navy-tint text-venflo-blue' : 'text-venflo-text hover:bg-[#F7F8FC]'
                  }`}
                >
                  <IconComp size={16} />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}

            {section && (
              <div className="mt-6">
                <p className="text-[11px] font-bold text-venflo-text-soft tracking-widest uppercase px-2.5 pb-2.5">
                  {section.label}
                </p>
                {section.items.map((item) => {
                  const IconComp = iconMap[item.icon];
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      className={({ isActive }) =>
                        `flex items-center gap-2.5 px-2.5 py-2.5 rounded-lg text-[13px] font-semibold mb-1 leading-tight transition-colors ${
                          isActive ? 'bg-venflo-navy-tint text-venflo-blue' : 'text-venflo-text hover:bg-[#F7F8FC]'
                        }`
                      }
                    >
                      <IconComp size={16} />
                      <span>{item.label}</span>
                    </NavLink>
                  );
                })}
              </div>
            )}
          </div>

          {/* Profile */}
          <div className="flex items-center gap-2.5 px-2.5 py-3 mx-4 border-t border-venflo-border mt-3">
            <div className="w-[34px] h-[34px] rounded-full bg-venflo-blue text-white flex items-center justify-center text-[13px] font-bold flex-shrink-0">
              {getInitials()}
            </div>
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-venflo-text truncate">
                {currentUser?.User_FirstName} {currentUser?.User_LastName}
              </div>
              <div className="text-[11px] text-venflo-text-soft truncate">{currentUser?.User_Email}</div>
            </div>
            <button onClick={handleLogout} className="ml-auto text-venflo-text-soft hover:text-venflo-red text-xs flex-shrink-0" title="Logout">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          </div>
        </aside>
      ) : (
        /* Workflow sidebar — 104px, icon tiles, for Layout Editor / Compliance / Simulation / Flow Analytics */
        <aside id="workflow-rail" aria-label="Workflow" inert={!workflowOpen}
          className={`planner-workflow-rail overflow-hidden bg-white flex flex-col justify-between border-r border-venflo-border ${workflowOpen ? 'is-open' : ''}`}>
          <div style={{ padding: '20px 0' }} className="flex-1 w-[103px] overflow-y-auto">
            <p className="text-[10.5px] font-bold text-venflo-text-soft tracking-widest uppercase text-center mb-3">Workflow</p>
            {workflowTiles.map((tile) => {
              const IconComp = tileIconMap[tile.icon];
              return (
                <NavLink
                  key={tile.label}
                  to={tile.to}
                  onClick={() => setWorkflowOpen(false)}
                  className={({ isActive }) =>
                    `flex flex-col items-center gap-[7px] py-[14px] px-1 mb-0.5 border-l-[3px] text-[11.5px] font-semibold cursor-pointer text-center leading-tight transition-colors ${
                      isActive
                        ? 'bg-venflo-navy-tint text-venflo-blue border-l-venflo-blue'
                        : 'text-venflo-text-soft border-l-transparent hover:bg-[#F7F8FC]'
                    }`
                  }
                >
                  <IconComp size={20} />
                  <span style={{ whiteSpace: 'pre-line' }}>{tile.label}</span>
                </NavLink>
              );
            })}
          </div>

          {/* Profile (compact) */}
          <div className="flex flex-col items-center gap-2 pt-3.5 pb-3 mx-2.5 w-[83px] border-t border-venflo-border mt-3">
            <div className="w-[34px] h-[34px] rounded-full bg-venflo-blue text-white flex items-center justify-center text-[13px] font-bold">
              {getInitials()}
            </div>
            <div className="text-[11px] font-semibold text-venflo-text text-center leading-tight">
              {currentUser?.User_FirstName}
            </div>
            <button onClick={handleLogout} className="text-[10px] text-venflo-text-soft hover:text-venflo-red font-semibold">
              Logout
            </button>
          </div>
        </aside>
      )}

      {/* ========== MAIN AREA ========== */}
      <div className={`flex-1 flex flex-col overflow-hidden relative ${isWorkflowPage ? 'planner-workspace' : ''}`} style={{ minWidth: 0 }}>
        {isWorkflowPage && (
          <button type="button" onClick={() => setWorkflowOpen((open) => !open)}
            aria-label={workflowOpen ? 'Collapse workflow' : 'Expand workflow'}
            aria-expanded={workflowOpen} aria-controls="workflow-rail"
            title={workflowOpen ? 'Collapse workflow' : 'Expand workflow'}
            style={{ left: workflowOpen ? 104 : 0 }}
            className="absolute top-1/2 -translate-y-1/2 z-40 flex h-24 w-6 items-center justify-center rounded-r-lg border border-l-0 border-venflo-border bg-white text-venflo-blue shadow-sm transition-[left] duration-200 motion-reduce:transition-none hover:bg-venflo-navy-tint focus-visible:outline-2 focus-visible:outline-venflo-blue">
            <span className="h-16 w-1 rounded-full bg-venflo-blue/60" aria-hidden="true" />
          </button>
        )}
        {/* Workflow navigation overlays the page; the closed handle reserves a fixed strip. */}
        <header onKeyDown={(event) => { if (event.key === 'Escape') setNavigationOpen(false); }}
          className={`planner-topnav ${isWorkflowPage ? 'planner-topnav--notch' : ''} ${navigationOpen ? 'is-open' : ''} bg-venflo-blue text-white flex-shrink-0`}>
          <button type="button" className="planner-notch-toggle" onClick={() => setNavigationOpen((open) => !open)}
            aria-expanded={navigationOpen} aria-controls="planner-navigation" aria-label={navigationOpen ? 'Collapse navigation' : 'Expand navigation'}>
            <span className="h-1 w-24 rounded-full bg-white/60" aria-hidden="true" />
          </button>
          <div id="planner-navigation" className="planner-navigation">
            {/* Brand */}
            <div className="flex items-center gap-2.5 font-bold text-[17px] tracking-[0.3px]">
              <BrandShield size={20} />
              VENFLO
            </div>
            {/* Nav links */}
            <nav aria-label="Main navigation" className="flex flex-wrap gap-x-7 gap-y-1">
              {topnavLinks.map((link) => (
                <NavLink
                  key={link.to}
                  to={link.to}
                  className={({ isActive }) => {
                    const active = link.matchPrefix
                      ? location.pathname.startsWith(link.matchPrefix)
                      : isActive;
                    return `text-[14px] font-semibold py-2.5 border-b-2 flex items-center gap-1.5 transition-colors ${
                      active ? 'text-white border-white' : 'text-white/65 border-transparent hover:text-white'
                    }`;
                  }}
                >
                  {link.label}
                  {/* The unread count came up from the sidebar with the link —
                      it is the only reason to look at Notifications at all. */}
                  {link.label === 'Notifications' && unreadCount > 0 && (
                    <span className="ml-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-venflo-red px-1 text-[10px] font-bold leading-none text-white">
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                  )}
                </NavLink>
              ))}
            </nav>
          </div>
        </header>

        {/* Page content */}
        <main className={`flex-1 min-h-0 ${isEditorPage ? 'planner-editor-main overflow-hidden' : 'overflow-auto'}`} style={isEditorPage ? undefined : { padding: isWorkflowPage ? '20px 24px' : '28px 32px' }}>
          <ProjectLive projectId={id} editing={isEditorPage} />
          <Outlet />
        </main>
      </div>
    </div>
  );
}
