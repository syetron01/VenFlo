import { useState } from 'react';
import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { logout } from '../store/authSlice';

const navItems = [
  { to: '/admin/dashboard', label: 'Command Center', icon: '⊞' },
  { to: '/admin/logs', label: 'System Logs', icon: '📋' },
  { to: '/admin/accounts', label: 'Manage Accounts', icon: '👥' },
  { to: '/admin/fire-code-rules', label: 'Fire Code Rules', icon: '⚠' },
  { to: '/admin/assets', label: 'Manage Assets', icon: '⊡' },
  { to: '/admin/venue-types', label: 'Venue Types', icon: '◫' },
  { to: '/admin/settings', label: 'Admin Settings', icon: '⚙' },
  { to: '/admin/profile', label: 'Admin Profile', icon: '👤' },
];

export default function AdminLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { currentUser } = useSelector((state) => state.auth);

  const handleLogout = () => {
    dispatch(logout());
    navigate('/');
  };

  return (
    <div className="flex h-screen bg-venflo-gray-50">
      <aside className={`${sidebarOpen ? 'w-60' : 'w-16'} bg-gray-900 text-white transition-all duration-200 flex flex-col`}>
        <div className="flex items-center justify-between px-4 py-4 border-b border-gray-700">
          {sidebarOpen && <span className="text-lg font-bold tracking-tight text-venflo-red">VenFlo ADMIN</span>}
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
                  isActive ? 'bg-gray-700 text-white' : 'text-white/70 hover:bg-gray-800 hover:text-white'
                }`
              }
            >
              <span className="text-lg">{item.icon}</span>
              {sidebarOpen && <span>{item.label}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-gray-700 px-4 py-3">
          {sidebarOpen && (
            <p className="text-xs text-white/60 truncate">{currentUser?.User_FirstName} {currentUser?.User_LastName}</p>
          )}
          <button onClick={handleLogout} className="text-white/60 hover:text-white text-xs mt-2 w-full text-left">
            Logout
          </button>
        </div>
      </aside>
      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="bg-gray-900 text-white border-b border-gray-700 px-6 py-3 flex items-center justify-between">
          <h1 className="text-sm font-semibold">System Command Center</h1>
          <span className="text-xs text-gray-400">Admin: {currentUser?.User_FirstName} {currentUser?.User_LastName}</span>
        </header>
        <main className="flex-1 overflow-auto p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
