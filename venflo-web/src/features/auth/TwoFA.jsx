import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { verify2FA } from '../../store/authSlice';

export default function TwoFA() {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { currentUser, is2FARequired } = useSelector((state) => state.auth);

  const handleVerify = () => {
    setError('');
    if (code.length !== 6) {
      setError('Please enter a valid 6-digit code.');
      return;
    }
    dispatch(verify2FA({ code }));
    // After verification, navigate to admin
    navigate('/admin');
  };

  if (!is2FARequired && !currentUser) {
    navigate('/login');
    return null;
  }

  return (
    <div className="min-h-screen bg-venflo-gray-50 flex items-center justify-center">
      <div className="bg-white rounded-2xl shadow-lg p-8 w-full max-w-sm text-center">
        <div className="text-4xl mb-4">🔐</div>
        <h2 className="text-xl font-bold text-venflo-gray-900 mb-2">Two-Factor Authentication</h2>
        <p className="text-sm text-venflo-gray-500 mb-6">
          A verification code has been sent to your registered device. Enter it below to continue.
        </p>
        {error && <p className="text-venflo-red text-sm bg-red-50 p-2 rounded mb-4">{error}</p>}
        <input
          type="text"
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          className="w-full px-4 py-3 border border-venflo-gray-300 rounded-lg text-center text-2xl tracking-widest outline-none focus:ring-2 focus:ring-venflo-blue mb-4"
          placeholder="000000"
        />
        <p className="text-xs text-venflo-gray-500 mb-4">Demo: enter any 6-digit code</p>
        <button
          onClick={handleVerify}
          className="w-full py-2.5 bg-venflo-blue text-white rounded-lg font-semibold hover:bg-venflo-blue-light transition-colors"
        >
          Verify & Continue
        </button>
      </div>
    </div>
  );
}
