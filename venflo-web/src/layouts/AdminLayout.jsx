import { useState, useEffect } from 'react';
import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { logout, fetchUsers } from '../store/authSlice';
import { fetchLogs, fetchAdminSettings, fetchPlatformHealth } from '../store/adminSlice';
import { fetchRules } from '../store/complianceSlice';
import { fetchNotifications } from '../store/notificationSlice';
import { formatClock } from '../utils/datetime';
import { useDateTimePrefs } from '../utils/useDateTimePrefs';

/* ---------- Admin sidebar nav items (matches HTML prototype exactly) ---------- */
const adminNavItems = [
  {
    to: '/admin/dashboard',
    label: 'Dashboard',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
        <rect x="3" y="3" width="8" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
        <rect x="13" y="3" width="8" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
        <rect x="3" y="13" width="8" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
        <rect x="13" y="13" width="8" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
      </svg>
    ),
  },
  {
    to: '/admin/logs',
    label: 'System Logs',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
        <path d="M6 3h9l5 5v13a1 1 0 01-1 1H6a1 1 0 01-1-1V4a1 1 0 011-1z" stroke="currentColor" strokeWidth="1.6" />
        <path d="M9 13h6M9 17h6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    to: '/admin/accounts',
    label: 'Manage Accounts',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
        <circle cx="9" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.6" />
        <path d="M3.5 20c0-3.5 2.5-6 5.5-6s5.5 2.5 5.5 6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M15.5 4.5a3.2 3.2 0 010 6.3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M15 14.3c2.5.5 4.5 2.7 4.5 5.7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    to: '/admin/fire-code-rules',
    label: 'Fire Code Rules',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
        <path d="M12 3l7 3v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z" stroke="currentColor" strokeWidth="1.6" />
      </svg>
    ),
  },
  {
    to: '/admin/display-management',
    label: 'Display Management',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
        <rect x="3" y="4" width="18" height="12" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
        <path d="M8 20h8M12 16v4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    to: '/admin/settings',
    label: 'Settings',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.6" />
        <path d="M12 3v3M12 18v3M4.2 7.5l2.6 1.5M17.2 15l2.6 1.5M4.2 16.5l2.6-1.5M17.2 9l2.6-1.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    ),
  },
];

export default function AdminLayout() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { currentUser } = useSelector((state) => state.auth);
  const { notifications } = useSelector((state) => state.notifications);
  const unreadCount = notifications.filter((n) =>
    currentUser?.User_ID != null && String(n.Notif_UserID) === String(currentUser.User_ID) && !n.Notif_IsRead
  ).length;
  const dtPrefs = useDateTimePrefs();

  /* Live clock — ticks every 30s (matches prototype) */
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(interval);
  }, []);

  /* Hydrate admin store from the API on mount. Fire Code Rules is an admin
     screen, so the rules have to load here too — not only when a session has
     passed through the planner shell first. */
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

  return (
    <div className="flex h-screen" style={{ fontFamily: "'Inter', -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif" }}>
      {/* ========== ADMIN SIDEBAR — dark gradient, 236px, full height ========== */}
      <aside
        className="w-[236px] min-w-[236px] flex flex-col justify-between"
        style={{
          background: 'linear-gradient(180deg, var(--color-venflo-blue-dark) 0%, var(--color-venflo-blue-light) 100%)',
          minHeight: '100vh',
          padding: '26px 18px',
        }}
      >
        <div>
          {/* Logo + subtitle */}
          <div className="flex items-center gap-[9px] text-white font-extrabold text-[17px] tracking-[0.4px] px-2">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
              <path d="M12 2L3 7v6c0 5 4 8.5 9 9 5-.5 9-4 9-9V7l-9-5z" stroke="white" strokeWidth="1.6" />
              <path d="M9 12l2 2 4-4" stroke="white" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            VENFLO
          </div>
          <div className="text-[11px] text-white/45 px-2 pt-0.5 pb-[26px] pl-[34px]">Administrator</div>

          {/* Nav items */}
          {adminNavItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex items-center gap-[11px] px-3 py-[11px] rounded-[9px] text-[13.5px] font-semibold mb-[3px] transition-colors ${
                  isActive
                    ? 'bg-white/13 text-white'
                    : 'text-white/62 hover:bg-white/6 hover:text-white'
                }`
              }
            >
              <span className="flex-shrink-0">{item.icon}</span>
              {item.label}
            </NavLink>
          ))}
        </div>

        {/* Profile at bottom — clickable → Admin Profile */}
        <div
          onClick={() => navigate('/admin/profile')}
          className="flex items-center gap-2.5 px-2.5 py-3.5 mt-2.5 border-t border-white/10 rounded-lg cursor-pointer hover:bg-white/6 transition-colors"
        >
          <div className="w-9 h-9 rounded-full bg-[#4C5FA8] flex-shrink-0 flex items-center justify-center overflow-hidden">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
              <circle cx="12" cy="8" r="4" fill="white" fillOpacity="0.85" />
              <path d="M4 20c0-4 3.5-7 8-7s8 3 8 7" fill="white" fillOpacity="0.85" />
            </svg>
          </div>
          <div className="min-w-0">
            <div className="text-[13px] font-bold text-white truncate">
              {currentUser?.User_FirstName} {currentUser?.User_LastName}
            </div>
            <div className="text-[10.5px] text-white/45 truncate">{currentUser?.User_Email}</div>
          </div>
          <button onClick={(e) => { e.stopPropagation(); handleLogout(); }} className="ml-auto text-white/45 hover:text-white flex-shrink-0" title="Logout">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
              <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </aside>

      {/* ========== MAIN ========== */}
      <div className="flex-1 flex flex-col overflow-hidden bg-venflo-bg" style={{ minWidth: 0 }}>
        {/* Topbar — search + clock + notification */}
        <header className="bg-white border-b border-venflo-border flex items-center justify-between px-8 py-3 flex-shrink-0">
          <div className="flex items-center gap-2 w-[340px] border border-venflo-border rounded-lg px-3.5 py-2 bg-white">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
              <circle cx="11" cy="11" r="7" stroke="#6B7280" strokeWidth="1.8" />
              <path d="M21 21l-4-4" stroke="#6B7280" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            <input
              type="text"
              placeholder="Search system — users, logs, rules, devices..."
              className="border-none outline-none bg-transparent text-[13px] w-full text-venflo-text placeholder:text-venflo-text-soft"
            />
          </div>
          <div className="flex items-center gap-3.5">
            <span className="text-xs text-venflo-text-soft font-semibold">
                {formatClock(now, dtPrefs)}
            </span>
            <button type="button" onClick={() => { dispatch(fetchNotifications()); navigate('/admin/notifications'); }}
              aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
              className="relative w-9 h-9 rounded-full bg-white border border-venflo-border flex items-center justify-center hover:bg-venflo-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                <path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9" stroke="#1B1D29" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M13.7 21a2 2 0 01-3.4 0" stroke="#1B1D29" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
              {unreadCount > 0 && <span aria-hidden="true" className="absolute top-1 right-1 min-w-2 h-2 rounded-full bg-venflo-red border border-white" />}
            </button>
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-auto" style={{ padding: '28px 34px' }}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
