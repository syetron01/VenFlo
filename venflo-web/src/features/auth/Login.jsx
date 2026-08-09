import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { login } from '../../store/authSlice';

export default function Login() {
  const [email, setEmail] = useState('planner@venflo.com');
  const [password, setPassword] = useState('password123');
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState('');
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const handleLogin = (e) => {
    e.preventDefault();
    setError('');
    if (!email || !password) {
      setError('Please enter both email and password.');
      return;
    }
    dispatch(login({ email, password }));
    if (email === 'admin@venflo.com' && password === 'admin123') {
      navigate('/2fa');
    } else if (
      (email === 'planner@venflo.com' && password === 'password123') ||
      (email === 'free@venflo.com' && password === 'password123')
    ) {
      navigate('/planner');
    } else {
      navigate('/planner'); // registered users
    }
  };

  return (
    <div className="min-h-screen bg-venflo-gray-50 flex items-center justify-center">
      <div className="bg-white rounded-2xl shadow-lg p-8 w-full max-w-md">
        <div className="text-center mb-6">
          <Link to="/" className="text-2xl font-bold text-venflo-blue">VenFlo</Link>
          <p className="text-venflo-gray-500 text-sm mt-1">Log in to your account</p>
        </div>

        {/* Quick-login hints */}
        <div className="bg-venflo-gray-50 rounded-lg p-3 mb-4 text-xs text-venflo-gray-500">
          <p className="font-semibold mb-1">Demo Accounts:</p>
          <p>Premium Planner: planner@venflo.com / password123</p>
          <p>Free Planner: free@venflo.com / password123</p>
          <p>Admin: admin@venflo.com / admin123</p>
        </div>

        <form onSubmit={handleLogin} className="space-y-4">
          {error && <p className="text-venflo-red text-sm bg-red-50 p-2 rounded">{error}</p>}
          <div>
            <label className="block text-sm font-medium text-venflo-gray-700 mb-1">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-venflo-blue focus:border-transparent outline-none"
              placeholder="you@example.com"
              required
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-venflo-gray-700 mb-1">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-venflo-blue focus:border-transparent outline-none"
              placeholder="Enter your password"
              required
            />
          </div>
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 text-sm text-venflo-gray-500">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="rounded" />
              Remember Me
            </label>
            <a href="#" className="text-sm text-venflo-blue hover:underline">Forgot Password?</a>
          </div>
          <button
            type="submit"
            className="w-full py-2.5 bg-venflo-blue text-white rounded-lg font-semibold hover:bg-venflo-blue-light transition-colors"
          >
            Log In
          </button>
        </form>
        <p className="text-center text-sm text-venflo-gray-500 mt-4">
          Don&apos;t have an account?{' '}
          <Link to="/register" className="text-venflo-blue font-semibold hover:underline">Register</Link>
        </p>
      </div>
    </div>
  );
}
