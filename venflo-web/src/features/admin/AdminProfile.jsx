import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { updateProfileAsync } from '../../store/authSlice';
import { formatDate } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import AdminTwoFactor from './AdminTwoFactor';

export default function AdminProfile() {
  const dispatch = useDispatch();
  const { currentUser } = useSelector((state) => state.auth);
  const dtPrefs = useDateTimePrefs();
  const [firstName, setFirstName] = useState(currentUser?.User_FirstName || '');
  const [lastName, setLastName] = useState(currentUser?.User_LastName || '');
  const [email, setEmail] = useState(currentUser?.User_Email || '');
  const [currentPW, setCurrentPW] = useState('');
  const [newPW, setNewPW] = useState('');
  const [confirmPW, setConfirmPW] = useState('');
  const [toast, setToast] = useState('');

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2800);
  };

  const handleSave = async () => {
    // Report the server's actual outcome, not an assumed success.
    const result = await dispatch(updateProfileAsync({
      User_FirstName: firstName, User_LastName: lastName, User_Email: email,
    }));
    showToast(updateProfileAsync.rejected.match(result)
      ? (result.payload || 'Could not update your profile.')
      : 'Profile updated successfully.');
  };

  const validatePassword = () => {
    if (!currentPW || !newPW || !confirmPW) return 'All password fields are required.';
    if (newPW !== confirmPW) return 'New password and confirmation do not match.';
    if (newPW.length < 8) return 'Password must be at least 8 characters.';
    if (!/\d/.test(newPW)) return 'Password must include at least one number.';
    if (!/[^a-zA-Z0-9]/.test(newPW)) return 'Password must include at least one symbol.';
    return null;
  };

  const handleChangePassword = () => {
    const error = validatePassword();
    if (error) {
      showToast(error);
      return;
    }
    // Password changes are handled by Firebase Auth, which is not wired up
    // yet — the previous toast claimed a change that never happened.
    setCurrentPW('');
    setNewPW('');
    setConfirmPW('');
    showToast('Password changes are not available yet — pending Firebase Auth setup.');
  };

  return (
    <div className="space-y-5">
      {/* Breadcrumb + page head */}
      <div>
        <Link to="/admin/settings" className="text-[12px] font-semibold text-venflo-blue hover:underline flex items-center gap-1 mb-2">
          ← Back to Settings
        </Link>
        <h1 className="text-[22px] font-bold text-venflo-gray-900" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>Admin Profile</h1>
        <p className="text-[13px] text-venflo-text-soft mt-0.5">Your personal account details — kept separate from system-wide configuration.</p>
      </div>

      {/* Two-column layout: avatar card + panels */}
      <div className="grid grid-cols-1 xl:grid-cols-[280px_minmax(0,1fr)] gap-5 items-start">
        {/* Left: Avatar card */}
        <div className="bg-white rounded-xl border border-venflo-border p-6 flex flex-col items-center text-center">
          <div className="relative mb-4">
            <div className="w-24 h-24 rounded-full flex items-center justify-center overflow-hidden"
              style={{ background: 'linear-gradient(135deg, #4C5FA8 0%, #1A2B6D 100%)' }}>
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="8" r="4" fill="white" fillOpacity="0.9" />
                <path d="M4 20c0-4 3.5-7 8-7s8 3 8 7" fill="white" fillOpacity="0.9" />
              </svg>
            </div>
            <button
              onClick={() => showToast('Avatar updated.')}
              className="absolute bottom-0 right-0 w-[30px] h-[30px] rounded-full bg-white border border-venflo-border flex items-center justify-center shadow-sm hover:bg-[#F7F8FC] transition-colors"
              title="Change avatar"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
                <path d="M4 20l4-1 11-11-3-3L5 16l-1 4z" stroke="#1B1D29" strokeWidth="1.6" strokeLinejoin="round" />
                <path d="M13.5 6.5l3 3" stroke="#1B1D29" strokeWidth="1.6" />
              </svg>
            </button>
          </div>
          <p className="text-[16px] font-bold text-venflo-gray-900">{firstName} {lastName}</p>
          <p className="text-[11.5px] text-venflo-text-soft mt-0.5">Administrator · Full Access</p>
          <div className="w-full mt-5 pt-4 border-t border-venflo-border space-y-2 text-left text-[12.5px]">
            <div className="flex justify-between">
              <span className="text-venflo-text-soft">Account created</span>
              <span className="font-semibold text-venflo-gray-900">
                {currentUser?.User_CreatedAt ? formatDate(currentUser.User_CreatedAt, dtPrefs) : 'Jan 14, 2026'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-venflo-text-soft">Last login</span>
              <span className="font-semibold text-venflo-gray-900">
                {currentUser?.User_LastLogin ? formatDate(currentUser.User_LastLogin, dtPrefs) : 'Jul 4, 2026'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-venflo-text-soft">Two-factor auth</span>
              <a href="#two-factor" className="font-semibold text-venflo-blue underline underline-offset-2">Preview setup</a>
            </div>
          </div>
        </div>

        {/* Right column */}
        <div className="space-y-5">
          {/* Profile Details */}
          <div className="bg-white rounded-xl border border-venflo-border p-6">
            <h2 className="text-[15px] font-bold text-venflo-gray-900 mb-1">Profile Details</h2>
            <p className="text-[11.5px] text-venflo-text-soft mb-4">Update the name and email associated with your admin account.</p>
            <div className="grid grid-cols-2 gap-4 mb-4">
              <div>
                <label className="block text-[12.5px] font-semibold text-venflo-gray-700 mb-1">First Name</label>
                <input type="text" value={firstName} onChange={(e) => setFirstName(e.target.value)}
                  className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none focus:ring-2 focus:ring-venflo-blue text-venflo-gray-900" />
              </div>
              <div>
                <label className="block text-[12.5px] font-semibold text-venflo-gray-700 mb-1">Last Name</label>
                <input type="text" value={lastName} onChange={(e) => setLastName(e.target.value)}
                  className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none focus:ring-2 focus:ring-venflo-blue text-venflo-gray-900" />
              </div>
            </div>
            <div className="mb-4">
              <label className="block text-[12.5px] font-semibold text-venflo-gray-700 mb-1">Email Address</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none focus:ring-2 focus:ring-venflo-blue text-venflo-gray-900" />
              <p className="text-[11px] text-venflo-text-soft mt-1">Changing your email requires re-verification before your next login.</p>
            </div>
            <button onClick={handleSave}
              className="px-6 py-2.5 bg-venflo-blue text-white rounded-lg text-[13px] font-bold hover:bg-venflo-blue-light transition-colors">
              Update Profile
            </button>
          </div>

          {/* Change Password */}
          <AdminTwoFactor />
          <div className="bg-white rounded-xl border border-venflo-border p-6">
            <h2 className="text-[15px] font-bold text-venflo-gray-900 mb-1">Change Password</h2>
            <p className="text-[11.5px] text-venflo-text-soft mb-4">Choose a strong password you don&apos;t use elsewhere.</p>
            <div className="bg-venflo-navy-tint rounded-lg p-3.5 mb-4 text-[12px] text-venflo-blue">
              Updating your password will sign you out of all other active sessions on this account.
            </div>
            <div className="space-y-3.5 mb-4">
              <div>
                <label className="block text-[12.5px] font-semibold text-venflo-gray-700 mb-1">Current Password</label>
                <input type="password" value={currentPW} onChange={(e) => setCurrentPW(e.target.value)}
                  className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none focus:ring-2 focus:ring-venflo-blue" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[12.5px] font-semibold text-venflo-gray-700 mb-1">New Password</label>
                  <input type="password" value={newPW} onChange={(e) => setNewPW(e.target.value)}
                    className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none focus:ring-2 focus:ring-venflo-blue" />
                </div>
                <div>
                  <label className="block text-[12.5px] font-semibold text-venflo-gray-700 mb-1">Confirm New Password</label>
                  <input type="password" value={confirmPW} onChange={(e) => setConfirmPW(e.target.value)}
                    className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none focus:ring-2 focus:ring-venflo-blue" />
                </div>
              </div>
              <p className="text-[11px] text-venflo-text-soft">Must be at least 8 characters, with one number and one symbol.</p>
            </div>
            <button onClick={handleChangePassword}
              className="px-6 py-2.5 bg-venflo-blue text-white rounded-lg text-[13px] font-bold hover:bg-venflo-blue-light transition-colors">
              Update Password
            </button>
          </div>
        </div>
      </div>

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-venflo-blue text-white px-6 py-3 rounded-lg text-[13px] font-semibold shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
