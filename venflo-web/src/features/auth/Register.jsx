import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { register } from '../../store/authSlice';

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

  const handleSubmit = (e) => {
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
    dispatch(register({
      User_Email: email,
      User_Password: password,
      User_FirstName: firstName,
      User_LastName: lastName,
      User_Company: company,
    }));
    navigate('/planner');
  };

  return (
    <div className="min-h-screen bg-venflo-gray-50 flex items-center justify-center py-8">
      <div className="bg-white rounded-2xl shadow-lg p-8 w-full max-w-md">
        <div className="text-center mb-6">
          <Link to="/" className="text-2xl font-bold text-venflo-blue">VenFlo</Link>
          <p className="text-venflo-gray-500 text-sm mt-1">Create your account</p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <p className="text-venflo-red text-sm bg-red-50 p-2 rounded">{error}</p>}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-venflo-gray-700 mb-1">First Name *</label>
              <input type="text" value={firstName} onChange={(e) => setFirstName(e.target.value)}
                className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-venflo-blue" required />
            </div>
            <div>
              <label className="block text-sm font-medium text-venflo-gray-700 mb-1">Last Name *</label>
              <input type="text" value={lastName} onChange={(e) => setLastName(e.target.value)}
                className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-venflo-blue" required />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-venflo-gray-700 mb-1">Company / Organization</label>
            <input type="text" value={company} onChange={(e) => setCompany(e.target.value)}
              className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-venflo-blue" />
          </div>
          <div>
            <label className="block text-sm font-medium text-venflo-gray-700 mb-1">Email *</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-venflo-blue" required />
          </div>
          <div>
            <label className="block text-sm font-medium text-venflo-gray-700 mb-1">Password *</label>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-venflo-blue" required />
          </div>
          <div>
            <label className="block text-sm font-medium text-venflo-gray-700 mb-1">Confirm Password *</label>
            <input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-venflo-blue" required />
          </div>
          <label className="flex items-start gap-2 text-sm text-venflo-gray-500">
            <input type="checkbox" checked={agreeTOS} onChange={(e) => setAgreeTOS(e.target.checked)} className="mt-0.5 rounded" />
            I agree to the <a href="#" className="text-venflo-blue hover:underline">Terms of Service</a> and <a href="#" className="text-venflo-blue hover:underline">Privacy Policy</a>
          </label>
          <button type="submit" className="w-full py-2.5 bg-venflo-blue text-white rounded-lg font-semibold hover:bg-venflo-blue-light transition-colors">
            Create Account
          </button>
        </form>
        <p className="text-center text-sm text-venflo-gray-500 mt-4">
          Already have an account?{' '}
          <Link to="/login" className="text-venflo-blue font-semibold hover:underline">Log In</Link>
        </p>
      </div>
    </div>
  );
}
