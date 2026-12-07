import { useEffect, useState } from 'react';
import { Outlet, NavLink, useNavigate, useLocation, useMatch } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { logout, setAccountBlocked } from '../store/authSlice';
import { clearToken } from '../api/client';
import { fetchProjects } from '../store/projectSlice';
import { fetchAssets, fetchVenueTypes } from '../store/assetSlice';
import { fetchRules } from '../store/complianceSlice';
import { fetchNotifications } from '../store/notificationSlice';
import { fetchMaintenanceStatus } from '../store/adminSlice';
import ProjectLive from '../components/ProjectLive';
import OfflineBanner from '../components/OfflineBanner';
import { connectRules } from '../utils/rulesLive';
import PlannerSidebar from './PlannerSidebar';
import SystemTour from '../features/onboarding/SystemTour';
import './PlannerShell.css';

/* ---------- Workflow rail (project sub-steps) ---------- */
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
function IconMenu({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

const tileIconMap = { layout: IconLayout, compliance: IconCompliance, analytics: IconAnalytics, sim: IconSim, share: IconShare };

// Pages that keep the narrow workflow rail beside the main sidebar.
const workflowPaths = ['editor', 'compliance', 'simulation', 'heatmap', 'flow-analytics', 'share', 'review'];
const railPaths = ['editor', 'compliance', 'simulation', 'heatmap', 'flow-analytics', 'share'];

const SIDEBAR_KEY = 'venflo-sidebar-collapsed';

function readCollapsed() {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem(SIDEBAR_KEY) === '1';
}

function useIsMobile() {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 900px)').matches : false
  );
  useEffect(() => {
    const query = window.matchMedia('(max-width: 900px)');
    const onChange = (event) => setIsMobile(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return isMobile;
}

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
  const { projects } = useSelector((state) => state.projects);
  const maintenanceMode = useSelector((state) => Boolean(state.admin?.adminSettings?.maintenanceMode));
  const userUnread = notifications.filter((n) => !n.Notif_IsRead && n.Notif_UserID === currentUser?.User_ID);
  const unreadCount = userUnread.length;
  const hasUrgentUnread = userUnread.some(
    (n) => n.Notif_Type === 'critical' || n.Notif_Kind === 'regulatory'
  );

  const isMobile = useIsMobile();
  const isWorkflowPage = workflowPaths.some((p) => location.pathname.includes(p));
  const isEditorPage = location.pathname.endsWith('/editor');
  const projectExists = Boolean(id) && projects.some((p) => String(p.Proj_ID) === String(id));
  const showWorkflowRail = railPaths.some((p) => location.pathname.includes(p)) && projectExists;
  const isDashboard = location.pathname === '/planner' || location.pathname === '/planner/dashboard';
  const isProjects = location.pathname === '/planner/projects';
  const whiteBackgroundRoutes = new Set([
    '/planner/regulations/fire-codes',
    '/planner/regulations/guidelines',
    '/planner/settings/account',
    '/planner/settings/billing',
    '/planner/settings/billing/checkout',
    '/planner/settings/preferences',
    '/planner/notifications',
  ]);
  const mainBackground = isDashboard || isProjects || whiteBackgroundRoutes.has(location.pathname)
    ? '#FFFFFF'
    : undefined;
  const [workflowOpen, setWorkflowOpen] = useState(true);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    window.localStorage.setItem(SIDEBAR_KEY, collapsed ? '1' : '0');
  }, [collapsed]);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const effectiveCollapsed = collapsed && !isMobile;

  /* Hydrate store from the API on mount (falls back to seeded mock data if the backend is offline) */
  useEffect(() => {
    dispatch(fetchProjects());
    dispatch(fetchAssets());
    dispatch(fetchVenueTypes());
    dispatch(fetchNotifications());
    dispatch(fetchRules());
  }, [dispatch]);

  /* Beat the bell once when something new lands, then stop. Driven by the
     store's arrival list rather than the count, so marking something read does
     not re-trigger it. */
  const latestIds = useSelector((state) => state.notifications.latestIds);
  const [pulseDot, setPulseDot] = useState(false);
  useEffect(() => {
    if (!latestIds?.length) return undefined;
    setPulseDot(true);
    const stop = setTimeout(() => setPulseDot(false), 1900);
    return () => clearTimeout(stop);
  }, [latestIds]);

  /* Notifications are written by the server while the planner is elsewhere —
     a finished background simulation, a project checked on editor exit. A
     one-shot load on mount meant the bell stayed empty until a reload, which
     defeats the point of asking to be notified. Poll while the tab is
     visible, and immediately when it is brought back. */
  useEffect(() => {
    const refresh = () => { if (!document.hidden) dispatch(fetchNotifications()); };
    const timer = setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [dispatch]);

  /* A threshold changed by an administrator is news for every open tab, not
     just the one that happens to reload. Subscribe once for the whole planner
     and re-read the rules when the server says the ruleset moved. */
  useEffect(
    () =>
      connectRules(
        () => dispatch(fetchRules()),
        undefined,
        (blockInfo) => {
          clearToken();
          dispatch(setAccountBlocked(blockInfo));
        }
      ),
    [dispatch]
  );

  /* Build workflow tile routes using the current project ID */
  const workflowTiles = [
    { to: id ? `/planner/projects/${id}/editor` : '/planner/projects', label: 'Layout', sub: 'Design', icon: 'layout' },
    { to: id ? `/planner/projects/${id}/compliance` : '/planner/projects', label: 'Violation\nCheck', sub: 'Verify', icon: 'compliance' },
    { to: id ? `/planner/projects/${id}/simulation` : '/planner/projects', label: 'Simulation', sub: 'Simulate', icon: 'sim' },
    { to: id ? `/planner/projects/${id}/heatmap` : '/planner/projects', label: 'Heat Map', sub: 'Analyze', icon: 'analytics' },
    // Final step: publish the venue's Share Layout so on-site
    // responders can reach the plan without an account.
    { to: id ? `/planner/projects/${id}/share` : '/planner/projects', label: 'Share\nLayout', sub: 'Deploy', icon: 'share' },
  ];

  const handleLogout = () => {
    dispatch(logout());
    navigate('/');
  };

  const handleToggleCollapse = () => {
    if (isMobile) {
      setMobileOpen((open) => !open);
      return;
    }
    setCollapsed((value) => !value);
  };

  if (maintenanceMode) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F9FC] p-6">
        <div role="alert" className="w-full max-w-md rounded-2xl border border-amber-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700 text-xl font-bold">
            !
          </div>
          <h1 className="text-[20px] font-bold text-venflo-blue-dark">Scheduled Maintenance</h1>
          <p className="mt-2 text-[13.5px] leading-relaxed text-venflo-text-soft">
            VenFlo planner tools are temporarily offline while administrators complete system maintenance. Your saved layouts and compliance data remain safe.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => dispatch(fetchMaintenanceStatus())}
              className="rounded-full bg-venflo-blue px-5 py-2.5 text-[13px] font-semibold text-white hover:bg-venflo-blue-light"
            >
              Check status
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-full border border-venflo-border bg-white px-5 py-2.5 text-[13px] font-semibold text-venflo-text hover:bg-[#F7F8FC]"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pl-shell" style={{ fontFamily: "'Inter', -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif" }}>
      {mobileOpen && (
        <button
          type="button"
          className="pl-mobile-scrim"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <PlannerSidebar
        collapsed={effectiveCollapsed}
        onToggleCollapse={handleToggleCollapse}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        unreadCount={unreadCount}
        hasUrgentUnread={hasUrgentUnread}
        pulseDot={pulseDot}
        currentUser={currentUser}
        onLogout={handleLogout}
      />

      {isMobile && !mobileOpen && (
        <button
          type="button"
          className="pl-mobile-trigger"
          onClick={() => setMobileOpen(true)}
          aria-label="Open navigation"
          aria-expanded={mobileOpen}
          aria-controls="primary-navigation"
          data-testid="sidebar-mobile-open"
        >
          <IconMenu />
        </button>
      )}

      {/* ========== MAIN AREA ========== */}
      <div className="pl-main">
        {showWorkflowRail && (
          <>
            <aside
              id="workflow-rail"
              aria-label="Workflow"
              inert={!workflowOpen}
              className={`planner-workflow-rail overflow-hidden bg-white flex flex-col justify-between border-r border-venflo-border ${workflowOpen ? 'is-open' : ''}`}
            >
              <div style={{ padding: '20px 0' }} className="flex-1 w-[103px] overflow-y-auto">
                <p className="text-[10.5px] font-bold text-venflo-text-soft tracking-widest uppercase text-center mb-3">Workflow</p>
                {workflowTiles.map((tile) => {
                  const IconComp = tileIconMap[tile.icon];
                  return (
                    <NavLink
                      key={tile.label}
                      to={tile.to}
                      className={({ isActive }) =>
                        `flex flex-col items-center gap-[7px] py-[14px] px-1 mb-0.5 text-[11.5px] font-semibold cursor-pointer text-center leading-tight transition-colors ${
                          isActive
                            ? 'bg-venflo-navy-tint text-venflo-blue'
                            : 'text-venflo-text-soft hover:bg-[#F7F8FC]'
                        }`
                      }
                    >
                      <IconComp size={20} />
                      <span style={{ whiteSpace: 'pre-line' }}>{tile.label}</span>
                    </NavLink>
                  );
                })}
              </div>
            </aside>

            <button type="button" onClick={() => setWorkflowOpen((open) => !open)}
              aria-label={workflowOpen ? 'Collapse workflow' : 'Expand workflow'}
              aria-expanded={workflowOpen} aria-controls="workflow-rail"
              title={workflowOpen ? 'Collapse workflow' : 'Expand workflow'}
              style={{ left: workflowOpen ? 104 : 0 }}
              className="absolute top-1/2 -translate-y-1/2 z-40 flex h-24 w-6 items-center justify-center rounded-r-lg border border-l-0 border-venflo-border bg-white text-venflo-blue-dark shadow-[0_4px_12px_rgba(15,40,100,0.14)] transition-[left,background-color,color] duration-200 motion-reduce:transition-none hover:bg-venflo-blue-tint hover:text-venflo-blue focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                {workflowOpen ? (
                  <path d="M13 6l-6 6 6 6M19 6l-6 6 6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                ) : (
                  <path d="M11 6l6 6-6 6M5 6l6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                )}
              </svg>
            </button>
          </>
        )}

        {/* Page content */}
        <main
          className={`flex-1 min-h-0 ${isEditorPage ? 'planner-editor-main overflow-hidden' : 'overflow-auto'}`}
          style={isEditorPage
            ? { marginLeft: showWorkflowRail && workflowOpen ? 104 : 0, transition: 'margin-left 200ms ease' }
            : {
              padding: isWorkflowPage ? '20px 24px' : '28px 32px',
              background: mainBackground,
              marginLeft: showWorkflowRail && workflowOpen ? 104 : 0,
              transition: 'margin-left 200ms ease',
            }}>
          {!isWorkflowPage && <ProjectLive projectId={id} editing={isEditorPage} />}
          <OfflineBanner
            className={
              isEditorPage
                ? 'fixed top-3 left-1/2 z-50 w-[min(92vw,580px)] -translate-x-1/2 shadow-lg'
                : 'mb-4'
            }
          />
          <Outlet />
        </main>
      </div>
      <SystemTour role="planner" />
    </div>
  );
}
