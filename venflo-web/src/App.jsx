import { Routes, Route, Navigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import PlannerLayout from './layouts/PlannerLayout';
import AdminLayout from './layouts/AdminLayout';
import Landing from './features/auth/Landing';
import Login from './features/auth/Login';
import Register from './features/auth/Register';
import TwoFA from './features/auth/TwoFA';
import Dashboard from './features/planner/Dashboard';
import ProjectList from './features/planner/ProjectList';
import CreateProject from './features/planner/CreateProject';
import UploadVenue from './features/planner/UploadVenue';
import ReviewConfirm from './features/planner/ReviewConfirm';
import LayoutEditor from './features/canvas/LayoutEditor';
import ConstraintAnalysis from './features/compliance/ConstraintAnalysis';
import Simulation from './features/planner/Simulation';
import FlowAnalytics from './features/planner/FlowAnalytics';
import FireCodeReferences from './features/kb/FireCodeReferences';
import ComplianceGuidelines from './features/kb/ComplianceGuidelines';
import Notifications from './features/planner/Notifications';
import AccountSettings from './features/planner/AccountSettings';
import Preferences from './features/planner/Preferences';
import EngineConfig from './features/planner/EngineConfig';
import ProjectStats from './features/planner/ProjectStats';
import AdminDashboard from './features/admin/AdminDashboard';
import SystemLogs from './features/admin/SystemLogs';
import ManageAccounts from './features/admin/ManageAccounts';
import ManageAssets from './features/admin/ManageAssets';
import ManageVenueTypes from './features/admin/ManageVenueTypes';
import FireCodeRules from './features/admin/FireCodeRules';
import AdminSettings from './features/admin/AdminSettings';
import AdminProfile from './features/admin/AdminProfile';

function ProtectedRoute({ children, requiredRole }) {
  const { isAuthenticated, currentUser } = useSelector((state) => state.auth);
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (requiredRole && currentUser?.User_Role !== requiredRole) {
    return <Navigate to={currentUser?.User_Role === 'admin' ? '/admin' : '/planner'} replace />;
  }
  return children;
}

function PublicRoute({ children }) {
  const { isAuthenticated, currentUser } = useSelector((state) => state.auth);
  if (isAuthenticated) {
    return <Navigate to={currentUser?.User_Role === 'admin' ? '/admin' : '/planner'} replace />;
  }
  return children;
}

export default function App() {
  return (
    <Routes>
      {/* Public */}
      <Route path="/" element={<PublicRoute><Landing /></PublicRoute>} />
      <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
      <Route path="/register" element={<PublicRoute><Register /></PublicRoute>} />
      <Route path="/2fa" element={<TwoFA />} />

      {/* Planner */}
      <Route path="/planner" element={<ProtectedRoute requiredRole="planner"><PlannerLayout /></ProtectedRoute>}>
        <Route index element={<Dashboard />} />
        <Route path="dashboard" element={<Dashboard />} />
        <Route path="projects" element={<ProjectList />} />
        <Route path="projects/new" element={<CreateProject />} />
        <Route path="projects/:id/upload" element={<UploadVenue />} />
        <Route path="projects/:id/review" element={<ReviewConfirm />} />
        <Route path="projects/:id/editor" element={<LayoutEditor />} />
        <Route path="projects/:id/compliance" element={<ConstraintAnalysis />} />
        <Route path="projects/:id/simulation" element={<Simulation />} />
        <Route path="projects/:id/flow-analytics" element={<FlowAnalytics />} />
        <Route path="projects/:id/stats" element={<ProjectStats />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="kb/fire-codes" element={<FireCodeReferences />} />
        <Route path="kb/guidelines" element={<ComplianceGuidelines />} />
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
        <Route path="assets" element={<ManageAssets />} />
        <Route path="venue-types" element={<ManageVenueTypes />} />
        <Route path="fire-code-rules" element={<FireCodeRules />} />
        <Route path="settings" element={<AdminSettings />} />
        <Route path="profile" element={<AdminProfile />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
