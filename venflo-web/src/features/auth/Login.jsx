import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { loginUser } from '../../store/authSlice';
import { BrandLogo, IconShieldCheck } from '../../components/icons/Icons';

export default function Login() {
  const [email, setEmail] = useState('planner@venflo.com');
  const [password, setPassword] = useState('password123');
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState('');
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const authStatus = useSelector((state) => state.auth.status);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    if (!email || !password) {
      setError('Please enter both email and password.');
      return;
    }
    try {
      const user = await dispatch(loginUser({ email })).unwrap();
      // Navigate by role from the server response
      navigate(user.User_Type === 'admin' ? '/admin' : '/planner');
    } catch (err) {
      setError(err || 'Login failed. Please check your email.');
    }
  };

  return (
    <div className="min-h-screen flex">
      {/* Left brand panel */}
      <div className="hidden lg:flex w-[480px] flex-shrink-0 flex-col justify-between p-12 text-white"
        style={{ background: 'linear-gradient(180deg, #1A2B6D 0%, #132057 100%)' }}>
        <div>
          <Link to="/" className="flex items-center gap-2.5 font-bold text-xl tracking-wide">
            <BrandLogo size={28} className="text-white" />
            VenFlo
          </Link>
        </div>

        <div className="space-y-5">
          <h2 className="text-2xl font-bold leading-tight">Design event floor plans<br />that pass fire inspection.</h2>
          <ul className="space-y-3 text-sm text-white/80">
            <li className="flex items-center gap-2.5">
              <IconShieldCheck size={18} className="text-venflo-accent flex-shrink-0" />
              AI-powered spatial optimization
            </li>
            <li className="flex items-center gap-2.5">
              <IconShieldCheck size={18} className="text-venflo-accent flex-shrink-0" />
              RA 9514 fire-code compliance
            </li>
            <li className="flex items-center gap-2.5">
              <IconShieldCheck size={18} className="text-venflo-accent flex-shrink-0" />
              Crowd-flow simulation & heatmaps
            </li>
          </ul>
        </div>

        <div>
          <p className="text-sm text-white/60 italic">
            &ldquo;VenFlo has transformed how we prepare for BFP inspections. What used to take days now takes hours.&rdquo;
          </p>
          <p className="text-xs text-white/40 mt-2">— Event Planner, Cebu City</p>
        </div>
      </div>

      {/* Right form panel */}
      <div className="flex-1 flex items-center justify-center bg-venflo-bg px-8">
        <div className="w-full max-w-sm">
          <div className="mb-8">
            <h1 className="text-2xl font-bold text-venflo-text">Log in</h1>
            <p className="text-sm text-venflo-text-soft mt-1">
              Don&apos;t have an account?{' '}
              <Link to="/register" className="text-venflo-blue font-semibold hover:underline">Register</Link>
            </p>
          </div>

          {/* Quick-login hints */}
          <div className="bg-venflo-navy-tint rounded-lg p-3 mb-5 text-xs text-venflo-blue">
            <p className="font-semibold mb-1">Demo Accounts (dev mode — email only):</p>
            <p>Premium: planner@venflo.com</p>
            <p>Free: free@venflo.com</p>
            <p>Admin: admin@venflo.com</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            {error && <p className="text-venflo-red text-sm bg-venflo-red-tint border border-venflo-red/20 p-2.5 rounded-lg">{error}</p>}
            <div>
              <label className="block text-[11.5px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-3 border border-venflo-border rounded-lg text-sm bg-white outline-none focus:ring-2 focus:ring-venflo-blue focus:border-transparent"
                placeholder="you@example.com"
                required
              />
            </div>
            <div>
              <label className="block text-[11.5px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-3 border border-venflo-border rounded-lg text-sm bg-white outline-none focus:ring-2 focus:ring-venflo-blue focus:border-transparent"
                placeholder="Enter your password"
                required
              />
            </div>
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-[13px] text-venflo-text-soft font-semibold cursor-pointer">
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="rounded accent-venflo-blue" />
                Remember Me
              </label>
              <a href="#" className="text-[13px] font-bold text-venflo-blue hover:underline">Forgot Password?</a>
            </div>
            <button
              type="submit"
              disabled={authStatus === 'loading'}
              className="w-full py-3 bg-venflo-blue text-white rounded-lg font-bold text-sm hover:bg-venflo-blue-light transition-colors disabled:opacity-60 disabled:cursor-wait"
            >
              {authStatus === 'loading' ? 'Logging in…' : 'Log In'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
