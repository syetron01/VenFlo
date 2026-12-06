import { Suspense, useEffect } from 'react';
import { Routes, Route, Navigate, useNavigate, Link } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { clearAccountBlocked, fetchProfile, logout, setAccountBlocked } from './store/authSlice';
import { fetchMaintenanceStatus } from './store/adminSlice';
import {
  getToken,
  setAccountBlockedHandler,
  setTokenProvider,
  setUnauthorizedHandler,
} from './api/client';
import { getFreshFirebaseToken } from './config/firebase';
import { lazyWithRetry } from './utils/chunkRecovery';
import ErrorBoundary from './components/ErrorBoundary';
import ThemeSync from './components/ThemeSync';
import ToastViewport from './components/ToastViewport';
import PlannerLayout from './layouts/PlannerLayout';
import AdminLayout from './layouts/AdminLayout';
import { ProtectedRoute, PublicRoute } from './features/auth/RouteGuards';
import AccountBlockedModal from './features/auth/AccountBlockedModal';

const Landing = lazyWithRetry(() => import('./features/auth/Landing'));
const Login = lazyWithRetry(() => import('./features/auth/Login'));
const Register = lazyWithRetry(() => import('./features/auth/Register'));
const TwoFA = lazyWithRetry(() => import('./features/auth/TwoFA'));
const Dashboard = lazyWithRetry(() => import('./features/planner/Dashboard'));
const ProjectList = lazyWithRetry(() => import('./features/planner/ProjectList'));
const UploadVenue = lazyWithRetry(() => import('./features/planner/UploadVenue'));
const ReviewConfirm = lazyWithRetry(() => import('./features/planner/ReviewConfirm'));
const LayoutEditor = lazyWithRetry(() => import('./features/canvas/LayoutEditor'));
const ConstraintAnalysis = lazyWithRetry(() => import('./features/compliance/ConstraintAnalysis'));
const Simulation = lazyWithRetry(() => import('./features/planner/Simulation'));
const FlowAnalytics = lazyWithRetry(() => import('./features/planner/FlowAnalytics'));
const Reports = lazyWithRetry(() => import('./features/planner/Reports'));
const RegulationsFireCode = lazyWithRetry(() => import('./features/kb/RegulationsFireCode'));
const RegulationsComplianceGuidelines = lazyWithRetry(() => import('./features/kb/RegulationsComplianceGuidelines'));
const Notifications = lazyWithRetry(() => import('./features/planner/Notifications'));
const AccountSettings = lazyWithRetry(() => import('./features/planner/AccountSettings'));
const BillingOverview = lazyWithRetry(() => import('./features/planner/BillingOverview'));
const BillingCheckout = lazyWithRetry(() => import('./features/planner/BillingCheckout'));
const Preferences = lazyWithRetry(() => import('./features/planner/Preferences'));
const ShareBrief = lazyWithRetry(() => import('./features/share/ShareBrief'));
const ResponderBrief = lazyWithRetry(() => import('./features/share/ResponderBrief'));
const AdminDashboard = lazyWithRetry(() => import('./features/admin/AdminDashboard'));
const SystemLogs = lazyWithRetry(() => import('./features/admin/SystemLogs'));
const ManageAccounts = lazyWithRetry(() => import('./features/admin/ManageAccounts'));
const DisplayManagement = lazyWithRetry(() => import('./features/admin/DisplayManagement'));
const FireCodeRules = lazyWithRetry(() => import('./features/admin/FireCodeRules'));
const AdminSettings = lazyWithRetry(() => import('./features/admin/AdminSettings'));
const AdminProfile = lazyWithRetry(() => import('./features/admin/AdminProfile'));

export default function App() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const currentUser = useSelector((state) => state.auth?.currentUser);
  const blockedInfo = useSelector((state) => state.auth?.blockedInfo);
  const maintenanceMode = useSelector((state) => Boolean(state.admin?.adminSettings?.maintenanceMode));

  // Restore session on refresh — if a token exists, fetch the user profile.
  useEffect(() => {
    setTokenProvider(getFreshFirebaseToken);
    if (getToken()) {
      dispatch(fetchProfile());
    }
    return () => setTokenProvider(null);
  }, [dispatch]);

  // Poll public maintenance status on load and window focus so planner
  // sessions see changes immediately without needing admin credentials.
  useEffect(() => {
    dispatch(fetchMaintenanceStatus());
    const onFocus = () => dispatch(fetchMaintenanceStatus());
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [dispatch]);

  // Sign out on any 401. Previously a stale token produced per-request errors
  // forever while screens silently fell back to whatever was already in the
  // store, so the user never learned their session had expired.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      dispatch(logout());
      navigate('/login', { replace: true });
    });
    setAccountBlockedHandler((info) => {
      dispatch(setAccountBlocked(info));
    });
    return () => {
      setUnauthorizedHandler(null);
      setAccountBlockedHandler(null);
    };
  }, [dispatch, navigate]);

  const handleConfirmBlocked = () => {
    dispatch(logout());
    dispatch(clearAccountBlocked());
    navigate('/login', { replace: true });
  };

  return (
    <ErrorBoundary>
    <ThemeSync />
    <ToastViewport />
    <AccountBlockedModal blockedInfo={blockedInfo} onConfirm={handleConfirmBlocked} />
    {maintenanceMode && (
      <div
        role="status"
        className="flex flex-wrap items-center justify-center gap-2 border-b border-amber-300 bg-amber-50 px-4 py-2 text-center text-[12.5px] font-semibold text-amber-900"
      >
        <span>
          {currentUser?.User_Type === 'admin'
            ? 'Maintenance mode is active — planner access is currently blocked.'
            : 'Scheduled maintenance is in progress. Planner access is temporarily unavailable.'}
        </span>
        {currentUser?.User_Type === 'admin' && (
          <Link to="/admin/settings" className="underline hover:text-amber-950">
            Manage in Settings
          </Link>
        )}
      </div>
    )}
    <Suspense fallback={<div className="flex min-h-[40vh] items-center justify-center text-sm text-venflo-text-soft">Loading…</div>}>
    <Routes>
      {/* Public */}
      <Route path="/" element={<PublicRoute><Landing /></PublicRoute>} />
      <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
      <Route path="/register" element={<PublicRoute><Register /></PublicRoute>} />
      <Route path="/2fa" element={<TwoFA />} />

      {/* Share Layout — public by design. No auth guard of any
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
        <Route path="projects/:id/heatmap" element={<FlowAnalytics />} />
        <Route path="projects/:id/flow-analytics" element={<FlowAnalytics />} />
        <Route path="projects/:id/reports" element={<Reports />} />
        <Route path="projects/:id/share" element={<ShareBrief />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="regulations/fire-codes" element={<RegulationsFireCode />} />
        <Route path="regulations/guidelines" element={<RegulationsComplianceGuidelines />} />
        <Route path="settings/account" element={<AccountSettings />} />
        <Route path="settings/billing" element={<BillingOverview />} />
        <Route path="settings/billing/checkout" element={<BillingCheckout />} />
        <Route path="settings/preferences" element={<Preferences />} />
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
    </Suspense>
    </ErrorBoundary>
  );
}
