import { Navigate, Link, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import AdminTwoFactor from '../admin/AdminTwoFactor';
import { verify2FA, logout } from '../../store/authSlice';
import { getToken } from '../../api/client';
import { isAdminAccount } from '../../utils/adminDemo2FA';

export default function TwoFA() {
  const { currentUser, is2FARequired, is2FAVerified, status } = useSelector((state) => state.auth);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  if (!currentUser && status === 'loading' && getToken()) return <p role="status" className="p-6 text-venflo-text">Restoring your sign-in…</p>;
  if (!currentUser) return <Navigate to="/login" replace />;
  if (!isAdminAccount(currentUser)) return <Navigate to="/planner" replace />;
  const required = is2FARequired || !is2FAVerified;
  const complete = (code) => {
    dispatch(verify2FA({ code }));
    navigate('/admin', { replace: true });
  };
  const signOut = () => { dispatch(logout()); navigate('/login', { replace: true }); };

  return (
    <main className="min-h-dvh bg-venflo-bg px-4 py-10 sm:py-16">
      <div className="mx-auto max-w-xl">
        {!required && <Link to="/admin/profile#two-factor" className="mb-6 inline-block text-sm font-semibold text-venflo-blue underline underline-offset-4">Back to Admin Profile</Link>}
        <AdminTwoFactor challenge signIn={required} onVerified={complete} onCancel={signOut} />
      </div>
    </main>
  );
}
