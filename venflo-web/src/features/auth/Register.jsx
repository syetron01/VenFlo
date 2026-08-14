import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { registerUser } from '../../store/authSlice';
import { BrandLogo, IconShieldCheck } from '../../components/icons/Icons';

export default function Register() {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [agreeTOS, setAgreeTOS] = useState(false);
  const [error, setError] = useState('');
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const authStatus = useSelector((state) => state.auth.status);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!firstName || !lastName || !email || !password) {
      setError('All fields marked with * are required.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (!agreeTOS) {
      setError('You must agree to the Terms of Service.');
      return;
    }
    try {
      await dispatch(registerUser({ firstName, lastName, email })).unwrap();
      navigate('/planner');
    } catch (err) {
      setError(err || 'Registration failed. Please try again.');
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
          <h2 className="text-2xl font-bold leading-tight">Start designing safer<br />event floor plans today.</h2>
          <ul className="space-y-3 text-sm text-white/80">
            <li className="flex items-center gap-2.5">
              <IconShieldCheck size={18} className="text-venflo-accent flex-shrink-0" />
              Free tier — 2 projects, no credit card
            </li>
            <li className="flex items-center gap-2.5">
              <IconShieldCheck size={18} className="text-venflo-accent flex-shrink-0" />
              Built-in RA 9514 compliance checks
            </li>
            <li className="flex items-center gap-2.5">
              <IconShieldCheck size={18} className="text-venflo-accent flex-shrink-0" />
              Upgrade to Premium anytime
            </li>
          </ul>
        </div>

        <div>
          <p className="text-sm text-white/60 italic">
            &ldquo;The free tier alone saved us from a major fire-code violation at our last conference.&rdquo;
          </p>
          <p className="text-xs text-white/40 mt-2">— First-time VenFlo user</p>
        </div>
      </div>

      {/* Right form panel */}
      <div className="flex-1 flex items-center justify-center bg-venflo-bg px-8 py-8">
        <div className="w-full max-w-sm">
          <div className="mb-8">
            <h1 className="text-2xl font-bold text-venflo-text">Create your account</h1>
            <p className="text-sm text-venflo-text-soft mt-1">
              Already have an account?{' '}
              <Link to="/login" className="text-venflo-blue font-semibold hover:underline">Log In</Link>
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {error && <p className="text-venflo-red text-sm bg-venflo-red-tint border border-venflo-red/20 p-2.5 rounded-lg">{error}</p>}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11.5px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">First Name *</label>
                <input type="text" value={firstName} onChange={(e) => setFirstName(e.target.value)}
                  className="w-full px-3.5 py-3 border border-venflo-border rounded-lg text-sm bg-white outline-none focus:ring-2 focus:ring-venflo-blue focus:border-transparent" required />
              </div>
              <div>
                <label className="block text-[11.5px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Last Name *</label>
                <input type="text" value={lastName} onChange={(e) => setLastName(e.target.value)}
                  className="w-full px-3.5 py-3 border border-venflo-border rounded-lg text-sm bg-white outline-none focus:ring-2 focus:ring-venflo-blue focus:border-transparent" required />
              </div>
            </div>
            <div>
              <label className="block text-[11.5px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Company / Organization</label>
              <input type="text" value={company} onChange={(e) => setCompany(e.target.value)}
                className="w-full px-3.5 py-3 border border-venflo-border rounded-lg text-sm bg-white outline-none focus:ring-2 focus:ring-venflo-blue focus:border-transparent" />
            </div>
            <div>
              <label className="block text-[11.5px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Email *</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-3 border border-venflo-border rounded-lg text-sm bg-white outline-none focus:ring-2 focus:ring-venflo-blue focus:border-transparent" required />
            </div>
            <div>
              <label className="block text-[11.5px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Password *</label>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-3 border border-venflo-border rounded-lg text-sm bg-white outline-none focus:ring-2 focus:ring-venflo-blue focus:border-transparent" required />
            </div>
            <div>
              <label className="block text-[11.5px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Confirm Password *</label>
              <input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3.5 py-3 border border-venflo-border rounded-lg text-sm bg-white outline-none focus:ring-2 focus:ring-venflo-blue focus:border-transparent" required />
            </div>
            <label className="flex items-start gap-2 text-[13px] text-venflo-text-soft font-semibold cursor-pointer">
              <input type="checkbox" checked={agreeTOS} onChange={(e) => setAgreeTOS(e.target.checked)} className="mt-0.5 rounded accent-venflo-blue" />
              I agree to the <a href="#" className="text-venflo-blue hover:underline font-bold">Terms of Service</a> and <a href="#" className="text-venflo-blue hover:underline font-bold">Privacy Policy</a>
            </label>
            <button type="submit" disabled={authStatus === 'loading'}
              className="w-full py-3 bg-venflo-blue text-white rounded-lg font-bold text-sm hover:bg-venflo-blue-light transition-colors disabled:opacity-60 disabled:cursor-wait">
              {authStatus === 'loading' ? 'Creating account…' : 'Create Account'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
