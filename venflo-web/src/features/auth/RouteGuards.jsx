import { Navigate, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { getToken } from '../../api/client';
import { isAdminAccount } from '../../utils/adminDemo2FA';

function isRestoringSession(auth) {
  return (auth.status === 'idle' || auth.status === 'loading') && !auth.currentUser && Boolean(getToken());
}

export function ProtectedRoute({ children, requiredRole }) {
  const auth = useSelector((state) => state.auth);
  if (isRestoringSession(auth)) return null;
  if (isAdminAccount(auth.currentUser) && (!auth.is2FAVerified || auth.is2FARequired))
    return <Navigate to="/login" replace />;
  if (!auth.isAuthenticated) return <Navigate to="/login" replace />;
  const role = auth.currentUser?.User_Role || auth.currentUser?.User_Type;
  if (requiredRole && role !== requiredRole)
    return <Navigate to={isAdminAccount(auth.currentUser) ? '/admin' : '/planner'} replace />;
  return children;
}

export function PublicRoute({ children }) {
  const auth = useSelector((state) => state.auth);
  const location = useLocation();
  if (isRestoringSession(auth)) return null;
  if (isAdminAccount(auth.currentUser) && (!auth.is2FAVerified || auth.is2FARequired)) {
    // Keep the pending admin on the login page so the 2FA popup can finish
    // the sign-in there instead of navigating to a separate challenge page.
    if (location.pathname === '/login') return children;
    return <Navigate to="/login" replace />;
  }
  if (auth.isAuthenticated)
    return <Navigate to={isAdminAccount(auth.currentUser) ? '/admin' : '/planner'} replace />;
  return children;
}
