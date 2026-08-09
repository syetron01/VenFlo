import { useState } from 'react';
import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { logout } from '../store/authSlice';

const navItems = [
  { to: '/planner/dashboard', label: 'Dashboard', icon: '◧' },
  { to: '/planner/projects', label: 'Projects', icon: '◫' },
  { to: '/planner/kb/fire-codes', label: 'Fire Code KB', icon: '🕮' },
  { to: '/planner/kb/guidelines', label: 'Guidelines', icon: '✓' },
  { to: '/planner/notifications', label: 'Notifications', icon: '🔔' },
  { to: '/planner/settings/account', label: 'Settings', icon: '⚙' },
];

export default function PlannerLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { currentUser } = useSelector((state) => state.auth);
  const { notifications } = useSelector((state) => state.notifications);
  const unreadCount = notifications.filter((n) => !n.Notif_IsRead).length;

  const handleLogout = () => {
    dispatch(logout());
    navigate('/');
  };

  return (
    <div className="flex h-screen bg-venflo-gray-50">
      {/* Sidebar */}
      <aside className={`${sidebarOpen ? 'w-60' : 'w-16'} bg-venflo-blue-dark text-white transition-all duration-200 flex flex-col`}>
        <div className="flex items-center justify-between px-4 py-4 border-b border-venflo-blue-light">
          {sidebarOpen && <span className="text-lg font-bold tracking-tight">VenFlo</span>}
          <button onClick={() => setSidebarOpen(!sidebarOpen)} className="text-white/70 hover:text-white text-sm">
            {sidebarOpen ? '◀' : '▶'}
          </button>
        </div>
        <nav className="flex-1 py-2">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex items-center gap-3 px-4 py-2.5 text-sm transition-colors ${
                  isActive ? 'bg-venflo-blue text-white' : 'text-white/70 hover:bg-venflo-blue/50 hover:text-white'
                }`
              }
            >
              <span className="text-lg">{item.icon}</span>
              {sidebarOpen && <span>{item.label}</span>}
              {item.label === 'Notifications' && unreadCount > 0 && (
                <span className="ml-auto bg-venflo-red text-white text-xs rounded-full px-1.5 py-0.5 min-w-[20px] text-center">
                  {unreadCount}
                </span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-venflo-blue-light px-4 py-3">
          {sidebarOpen ? (
            <div className="text-xs text-white/60">
              <p className="truncate">{currentUser?.User_FirstName} {currentUser?.User_LastName}</p>
              <span className={`inline-block px-1.5 py-0.5 rounded mt-1 text-[10px] uppercase font-semibold ${
                currentUser?.User_Tier === 'premium' ? 'bg-venflo-accent text-venflo-blue-dark' : 'bg-venflo-gray-500 text-white'
              }`}>
                {currentUser?.User_Tier}
              </span>
            </div>
          ) : null}
          <button onClick={handleLogout} className="text-white/60 hover:text-white text-xs mt-2 w-full text-left">
            Logout
          </button>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="bg-white border-b border-venflo-gray-200 px-6 py-3 flex items-center justify-between shadow-sm">
          <div>
            <h1 className="text-sm font-semibold text-venflo-gray-700">VenFlo — Event Floor Planning Platform</h1>
          </div>
          <div className="flex items-center gap-4">
            {currentUser?.User_Tier === 'free' && (
              <span className="text-xs bg-venflo-accent/20 text-venflo-accent px-2 py-0.5 rounded-full font-medium">
                Free Tier
              </span>
            )}
            <span className="text-xs text-venflo-gray-500">
              {currentUser?.User_FirstName} {currentUser?.User_LastName}
            </span>
          </div>
        </header>
        <main className="flex-1 overflow-auto p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
