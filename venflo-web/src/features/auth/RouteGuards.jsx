import { Navigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { getToken } from '../../api/client';
import { isAdminAccount } from '../../utils/adminDemo2FA';

export function ProtectedRoute({ children, requiredRole }) {
  const auth = useSelector((state) => state.auth);
  if (auth.status === 'loading' && !auth.currentUser && getToken()) return null;
  if (isAdminAccount(auth.currentUser) && (!auth.is2FAVerified || auth.is2FARequired))
    return <Navigate to="/2fa" replace />;
  if (!auth.isAuthenticated) return <Navigate to="/login" replace />;
  const role = auth.currentUser?.User_Role || auth.currentUser?.User_Type;
  if (requiredRole && role !== requiredRole)
    return <Navigate to={isAdminAccount(auth.currentUser) ? '/admin' : '/planner'} replace />;
  return children;
}

export function PublicRoute({ children }) {
  const auth = useSelector((state) => state.auth);
  if (auth.status === 'loading' && !auth.currentUser && getToken()) return null;
  if (isAdminAccount(auth.currentUser) && (!auth.is2FAVerified || auth.is2FARequired))
    return <Navigate to="/2fa" replace />;
  if (auth.isAuthenticated)
    return <Navigate to={isAdminAccount(auth.currentUser) ? '/admin' : '/planner'} replace />;
  return children;
}
