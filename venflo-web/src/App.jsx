import { useEffect } from 'react';
import { Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { fetchProfile, logout } from './store/authSlice';
import { getToken, setUnauthorizedHandler } from './api/client';
import ErrorBoundary from './components/ErrorBoundary';
import ThemeSync from './components/ThemeSync';
import PlannerLayout from './layouts/PlannerLayout';
import AdminLayout from './layouts/AdminLayout';
import Landing from './features/auth/Landing';
import Login from './features/auth/Login';
import Register from './features/auth/Register';
import TwoFA from './features/auth/TwoFA';
import Dashboard from './features/planner/Dashboard';
import ProjectList from './features/planner/ProjectList';
import UploadVenue from './features/planner/UploadVenue';
import ReviewConfirm from './features/planner/ReviewConfirm';
import LayoutEditor from './features/canvas/LayoutEditor';
import ConstraintAnalysis from './features/compliance/ConstraintAnalysis';
import Simulation from './features/planner/Simulation';
import FlowAnalytics from './features/planner/FlowAnalytics';
import RegulationsFireCode from './features/kb/RegulationsFireCode';
import RegulationsComplianceGuidelines from './features/kb/RegulationsComplianceGuidelines';
import Notifications from './features/planner/Notifications';
import AccountSettings from './features/planner/AccountSettings';
import Preferences from './features/planner/Preferences';
import EngineConfig from './features/planner/EngineConfig';
import ProjectStatisticsReports from './features/planner/ProjectStatisticsReports';
import ShareBrief from './features/share/ShareBrief';
import ResponderBrief from './features/share/ResponderBrief';
import AdminDashboard from './features/admin/AdminDashboard';
import SystemLogs from './features/admin/SystemLogs';
import ManageAccounts from './features/admin/ManageAccounts';
import DisplayManagement from './features/admin/DisplayManagement';
import FireCodeRules from './features/admin/FireCodeRules';
import AdminSettings from './features/admin/AdminSettings';
import AdminProfile from './features/admin/AdminProfile';

function ProtectedRoute({ children, requiredRole }) {
  const { isAuthenticated, currentUser, status } = useSelector((state) => state.auth);
  // Render null only while RESTORING a session (token exists, profile not yet loaded).
  // During an active login attempt (no token yet), let the login page render its spinner.
  if (status === 'loading' && !isAuthenticated && getToken()) return null;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (requiredRole && currentUser?.User_Role !== requiredRole) {
    return <Navigate to={currentUser?.User_Role === 'admin' ? '/admin' : '/planner'} replace />;
  }
  return children;
}

function PublicRoute({ children }) {
  const { isAuthenticated, currentUser, status } = useSelector((state) => state.auth);
  if (status === 'loading' && !isAuthenticated && getToken()) return null;
  if (isAuthenticated) {
    return <Navigate to={currentUser?.User_Role === 'admin' ? '/admin' : '/planner'} replace />;
  }
  return children;
}

export default function App() {
  const dispatch = useDispatch();
  const navigate = useNavigate();

  // Restore session on refresh — if a token exists, fetch the user profile.
  useEffect(() => {
    if (getToken()) {
      dispatch(fetchProfile());
    }
  }, [dispatch]);

  // Sign out on any 401. Previously a stale token produced per-request errors
  // forever while screens silently fell back to whatever was already in the
  // store, so the user never learned their session had expired.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      dispatch(logout());
      navigate('/login', { replace: true });
    });
    return () => setUnauthorizedHandler(null);
  }, [dispatch, navigate]);

  return (
    <ErrorBoundary>
    <ThemeSync />
    <Routes>
      {/* Public */}
      <Route path="/" element={<PublicRoute><Landing /></PublicRoute>} />
      <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
      <Route path="/register" element={<PublicRoute><Register /></PublicRoute>} />
      <Route path="/2fa" element={<TwoFA />} />

      {/* Emergency Response Brief — public by design. No auth guard of any
          kind: a responder scanning a QR code at an incident has no account,
          and an authenticated planner must still be able to preview it. */}
      <Route path="/r/:token" element={<ResponderBrief />} />

      {/* Planner */}
      <Route path="/planner" element={<ProtectedRoute requiredRole="planner"><PlannerLayout /></ProtectedRoute>}>
        <Route index element={<Dashboard />} />
        <Route path="dashboard" element={<Dashboard />} />
        <Route path="projects" element={<ProjectList />} />
        <Route path="projects/:id/upload" element={<UploadVenue />} />
        <Route path="projects/:id/review" element={<ReviewConfirm />} />
        <Route path="projects/:id/editor" element={<LayoutEditor />} />
        <Route path="projects/:id/compliance" element={<ConstraintAnalysis />} />
        <Route path="projects/:id/simulation" element={<Simulation />} />
        <Route path="projects/:id/flow-analytics" element={<FlowAnalytics />} />
        <Route path="projects/:id/stats" element={<ProjectStatisticsReports />} />
        <Route path="projects/:id/share" element={<ShareBrief />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="regulations/fire-codes" element={<RegulationsFireCode />} />
        <Route path="regulations/guidelines" element={<RegulationsComplianceGuidelines />} />
        <Route path="settings/account" element={<AccountSettings />} />
        <Route path="settings/preferences" element={<Preferences />} />
        <Route path="settings/engine" element={<EngineConfig />} />
      </Route>

      {/* Admin */}
      <Route path="/admin" element={<ProtectedRoute requiredRole="admin"><AdminLayout /></ProtectedRoute>}>
        <Route index element={<AdminDashboard />} />
        <Route path="dashboard" element={<AdminDashboard />} />
        <Route path="logs" element={<SystemLogs />} />
        <Route path="accounts" element={<ManageAccounts />} />
        <Route path="display-management" element={<DisplayManagement />} />
        <Route path="fire-code-rules" element={<FireCodeRules />} />
        <Route path="settings" element={<AdminSettings />} />
        <Route path="profile" element={<AdminProfile />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </ErrorBoundary>
  );
}
