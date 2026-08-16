import { useEffect } from 'react';
import { Outlet, NavLink, useNavigate, useLocation, useParams } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { logout } from '../store/authSlice';
import { fetchProjects } from '../store/projectSlice';
import { fetchAssets, fetchVenueTypes } from '../store/assetSlice';
import { fetchRules, fetchArticles, fetchGuidelines } from '../store/complianceSlice';
import { fetchNotifications } from '../store/notificationSlice';

/* ---------- HTML prototype topnav links ---------- */
const topnavLinks = [
  { to: '/planner/dashboard', label: 'Dashboard', matchPrefix: null },
  { to: '/planner/projects', label: 'Projects', matchPrefix: null },
  { to: '/planner/regulations/fire-codes', label: 'Regulations', matchPrefix: '/planner/regulations/' },
  { to: '/planner/settings/account', label: 'Settings', matchPrefix: '/planner/settings/' },
];

/* ---------- HTML prototype sidebar menu items (standard 220px sidebar) ---------- */
const sidebarMenu = [
  { to: '/planner/dashboard', label: 'Overview', icon: 'overview' },
  { to: '/planner/projects', label: 'Project List', icon: 'projects' },
  { to: '/planner/notifications', label: 'Notifications', icon: 'bell' },
];

const regulationsSidebar = [
  { to: '/planner/regulations/fire-codes', label: 'Fire Code References', icon: 'flame' },
  { to: '/planner/regulations/guidelines', label: 'Compliance Guidelines', icon: 'clipboard' },
];

const settingsSidebar = [
  { to: '/planner/settings/account', label: 'Account Settings', icon: 'user-profile' },
  { to: '/planner/settings/preferences', label: 'Preferences', icon: 'sliders' },
  { to: '/planner/settings/engine', label: 'Simulation & Compliance Engine', icon: 'cpu' },
];

const workflowPaths = ['editor', 'compliance', 'simulation', 'flow-analytics', 'share'];

/* ---------- Inline SVG icon components matching the HTML prototype exactly ---------- */
function IconOverview({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <rect x="4" y="4" width="16" height="16" rx="2" stroke="currentColor" strokeWidth="1.6" />
      <path d="M8 9h8M8 13h8M8 17h5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
function IconProjects({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
function IconBell({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M13.7 21a2 2 0 01-3.4 0" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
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
function IconChevronDown({ size = 10 }) {
  return (
    <svg width={size} height={size / 2} viewBox="0 0 10 6" fill="none">
      <path d="M1 1l4 4 4-4" stroke="currentColor" strokeWidth="1.4" />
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
function IconCpu({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <rect x="7" y="7" width="10" height="10" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.5 5.5l2 2M16.5 16.5l2 2M5.5 18.5l2-2M16.5 7.5l2-2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

const iconMap = { overview: IconOverview, projects: IconProjects, bell: IconBell, flame: IconFlame, clipboard: IconClipboard, 'user-profile': IconUserProfile, sliders: IconSliders, cpu: IconCpu };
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

const tileIconMap = { layout: IconLayout, compliance: IconCompliance, analytics: IconAnalytics, sim: IconSim, share: IconShare };

export default function PlannerLayout() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams(); // project ID from /planner/projects/:id/...
  const { currentUser } = useSelector((state) => state.auth);
  const { notifications } = useSelector((state) => state.notifications);
  const unreadCount = notifications.filter((n) => !n.Notif_IsRead && n.Notif_UserID === currentUser?.User_ID).length;

  const isWorkflowPage = workflowPaths.some((p) => location.pathname.includes(p));

  /* Sidebar context: regulations / settings / default */
  const sidebarContext = location.pathname.includes('/regulations/')
    ? 'regulations'
    : location.pathname.includes('/settings/')
    ? 'settings'
    : 'default';

  const activeSidebar =
    sidebarContext === 'regulations' ? regulationsSidebar :
    sidebarContext === 'settings' ? settingsSidebar :
    sidebarMenu;

  const sidebarLabel = sidebarContext === 'settings' ? 'SETTINGS' : 'MENU';

  /* Hydrate store from the API on mount (falls back to seeded mock data if the backend is offline) */
  useEffect(() => {
    dispatch(fetchProjects());
    dispatch(fetchAssets());
    dispatch(fetchVenueTypes());
    dispatch(fetchNotifications());
    dispatch(fetchRules());
    dispatch(fetchArticles());
    dispatch(fetchGuidelines());
  }, [dispatch]);

  /* Build workflow tile routes using the current project ID */
  const workflowTiles = [
    { to: id ? `/planner/projects/${id}/editor` : '/planner/projects', label: 'Layout', sub: 'Design', icon: 'layout' },
    { to: id ? `/planner/projects/${id}/compliance` : '/planner/projects', label: 'Constraint\nAnalysis', sub: 'Verify', icon: 'compliance' },
    { to: id ? `/planner/projects/${id}/flow-analytics` : '/planner/projects', label: 'Flow\nAnalytics', sub: 'Analyze', icon: 'analytics' },
    { to: id ? `/planner/projects/${id}/simulation` : '/planner/projects', label: 'Simulation', sub: 'Simulate', icon: 'sim' },
    // Final step: publish the venue's Emergency Response Brief so on-site
    // responders can reach the plan without an account.
    { to: id ? `/planner/projects/${id}/share` : '/planner/projects', label: 'Response\nBrief', sub: 'Deploy', icon: 'share' },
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
    <div className="flex h-screen bg-venflo-bg" style={{ fontFamily: "'Inter', -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif" }}>
      {/* ========== SIDEBAR ========== */}
      {!isWorkflowPage ? (
        /* Standard sidebar — 220px, white, Dashboard/Projects/Notifications pages */
        <aside className="w-[220px] min-w-[220px] bg-white border-r border-venflo-border flex flex-col justify-between" style={{ minHeight: '100vh' }}>
          <div style={{ padding: '24px 16px 0' }}>
            <p className="text-[11px] font-bold text-venflo-text-soft tracking-widest uppercase px-2.5 pb-2.5">{sidebarLabel}</p>
            {activeSidebar.map((item) => {
              const IconComp = iconMap[item.icon];
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 px-2.5 py-2.5 rounded-lg text-sm font-semibold mb-1 transition-colors ${
                      isActive ? 'bg-venflo-navy-tint text-venflo-blue' : 'text-venflo-text hover:bg-[#F7F8FC]'
                    }`
                  }
                >
                  <IconComp size={16} />
                  <span>{item.label}</span>
                  {item.label === 'Notifications' && unreadCount > 0 && (
                    <span className="ml-auto bg-venflo-red text-white text-[10px] font-bold rounded-full w-5 h-5 flex items-center justify-center">
                      {unreadCount}
                    </span>
                  )}
                </NavLink>
              );
            })}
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
        <aside className="w-[104px] min-w-[104px] bg-white border-r border-venflo-border flex flex-col justify-between" style={{ minHeight: '100vh' }}>
          <div style={{ padding: '20px 0' }} className="flex-1">
            <p className="text-[10.5px] font-bold text-venflo-text-soft tracking-widest uppercase text-center mb-3">Workflow</p>
            {workflowTiles.map((tile) => {
              const IconComp = tileIconMap[tile.icon];
              return (
                <NavLink
                  key={tile.label}
                  to={tile.to}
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
          <div className="flex flex-col items-center gap-2 pt-3.5 pb-3 mx-2.5 border-t border-venflo-border mt-3">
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
      <div className="flex-1 flex flex-col overflow-hidden" style={{ minWidth: 0 }}>
        {/* Topnav — exactly matching HTML prototype: navy bg, 64px, no right-side widgets */}
        <header className="bg-venflo-blue h-16 flex items-center justify-between px-8 text-white flex-shrink-0">
          <div className="flex items-center gap-9">
            {/* Brand */}
            <div className="flex items-center gap-2.5 font-bold text-[17px] tracking-[0.3px]">
              <BrandShield size={20} />
              VENFLO
            </div>
            {/* Nav links */}
            <nav className="flex gap-7">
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
                  {link.label === 'Projects' && <IconChevronDown size={10} />}
                </NavLink>
              ))}
            </nav>
          </div>
          {/* Right side — intentionally empty (matches HTML prototype) */}
          <div />
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-auto" style={{ padding: isWorkflowPage ? '20px 24px' : '28px 32px' }}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
