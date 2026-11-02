import { Navigate, Link, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import AdminTwoFactor from '../admin/AdminTwoFactor';
import { verify2FA, logout } from '../../store/authSlice';
import { getToken } from '../../api/client';
import { isAdminAccount } from '../../utils/adminDemo2FA';
import { IconShieldCheck } from '../../components/icons/Icons';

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
    <main className="atf-auth-page relative min-h-dvh overflow-hidden px-4 py-10 sm:py-16">
      <div className="relative mx-auto max-w-xl">
        <div className="mb-6 flex flex-col items-center gap-2.5 text-center">
          <div className="flex items-center gap-2.5">
            <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-white/10 text-white">
              <IconShieldCheck size={20} />
            </span>
            <span className="text-[20px] font-bold tracking-[0.04em] text-white" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>
              VenFlo
            </span>
          </div>
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/45">
            Admin access
          </span>
        </div>

        {!required && (
          <div className="mb-5 flex justify-center">
            <Link
              to="/admin/profile#two-factor"
              className="inline-flex items-center rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm font-semibold text-white/80 transition-colors hover:bg-white/10 hover:text-white"
            >
              Back to Admin Profile
            </Link>
          </div>
        )}
        <div className="atf-auth">
          <AdminTwoFactor challenge signIn={required} onVerified={complete} onCancel={signOut} />
        </div>
      </div>
    </main>
  );
}
