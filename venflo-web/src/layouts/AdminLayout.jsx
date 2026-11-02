import { useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { logout, fetchUsers } from '../store/authSlice';
import { fetchLogs, fetchAdminSettings, fetchPlatformHealth } from '../store/adminSlice';
import { fetchRules } from '../store/complianceSlice';
import { fetchNotifications } from '../store/notificationSlice';
import { formatClock } from '../utils/datetime';
import { useDateTimePrefs } from '../utils/useDateTimePrefs';
import AdminSidebar from './AdminSidebar';

const SIDEBAR_KEY = 'venflo-admin-sidebar-collapsed';

function readCollapsed() {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem(SIDEBAR_KEY) === '1';
}

function useIsMobile() {
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(max-width: 900px)').matches;
  });
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const query = window.matchMedia('(max-width: 900px)');
    const onChange = (event) => setIsMobile(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return isMobile;
}

function IconMenu({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export default function AdminLayout() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const { currentUser } = useSelector((state) => state.auth);
  const { notifications } = useSelector((state) => state.notifications);
  const unreadCount = notifications.filter((n) =>
    currentUser?.User_ID != null && String(n.Notif_UserID) === String(currentUser.User_ID) && !n.Notif_IsRead
  ).length;
  const dtPrefs = useDateTimePrefs();
  const isMobile = useIsMobile();

  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);

  /* Live clock — ticks every 30s (matches prototype) */
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    window.localStorage.setItem(SIDEBAR_KEY, collapsed ? '1' : '0');
  }, [collapsed]);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  /* Hydrate admin store from the API on mount. */
  useEffect(() => {
    dispatch(fetchLogs());
    dispatch(fetchAdminSettings());
    dispatch(fetchUsers());
    dispatch(fetchRules());
    dispatch(fetchPlatformHealth());
    dispatch(fetchNotifications());
  }, [dispatch]);

  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) dispatch(fetchNotifications());
    };
    const interval = setInterval(refresh, 60000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [dispatch]);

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

      <AdminSidebar
        collapsed={collapsed && !isMobile}
        onToggleCollapse={handleToggleCollapse}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        currentUser={currentUser}
        onLogout={handleLogout}
        onProfile={() => navigate('/admin/profile')}
      />

      {isMobile && !mobileOpen && (
        <button
          type="button"
          className="pl-mobile-trigger"
          onClick={() => setMobileOpen(true)}
          aria-label="Open navigation"
          aria-expanded={mobileOpen}
          aria-controls="admin-primary-navigation"
          data-testid="admin-sidebar-mobile-open"
        >
          <IconMenu />
        </button>
      )}

      <div className="pl-main">
        <header className="flex flex-shrink-0 items-center justify-end gap-4 border-b border-venflo-border bg-white px-8 py-3">
          <span className="text-xs font-semibold text-venflo-text-soft">{formatClock(now, dtPrefs)}</span>
          <button
            type="button"
            onClick={() => { dispatch(fetchNotifications()); navigate('/admin/notifications'); }}
            aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
            className="relative flex h-9 w-9 items-center justify-center rounded-full border border-venflo-border bg-white hover:bg-venflo-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9" stroke="#1B1D29" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M13.7 21a2 2 0 01-3.4 0" stroke="#1B1D29" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            {unreadCount > 0 && <span aria-hidden="true" className="absolute right-1 top-1 h-2 min-w-2 rounded-full border border-white bg-venflo-red" />}
          </button>
        </header>

        <main className="flex-1 overflow-auto" style={{ padding: '28px 34px' }}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
