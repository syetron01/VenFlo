import { useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { updateProfile, changePassword } from '../../store/authSlice';

export default function AdminProfile() {
  const dispatch = useDispatch();
  const { currentUser } = useSelector((state) => state.auth);
  const [firstName, setFirstName] = useState(currentUser?.User_FirstName || '');
  const [lastName, setLastName] = useState(currentUser?.User_LastName || '');
  const [email, setEmail] = useState(currentUser?.User_Email || '');
  const [currentPW, setCurrentPW] = useState('');
  const [newPW, setNewPW] = useState('');
  const [saved, setSaved] = useState(false);

  const handleSave = () => {
    dispatch(updateProfile({ User_FirstName: firstName, User_LastName: lastName, User_Email: email }));
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const handleChangePassword = () => {
    if (newPW.length >= 6) {
      dispatch(changePassword(newPW));
      setCurrentPW('');
      setNewPW('');
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <h1 className="text-xl font-bold text-venflo-gray-900">Admin Profile</h1>
      {saved && <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-sm text-green-800">✅ Changes saved.</div>}

      <div className="bg-white rounded-xl border border-venflo-gray-200 p-6 space-y-4">
        <h2 className="font-semibold text-venflo-gray-900">Personal Details</h2>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-venflo-gray-700 mb-1">First Name</label>
            <input type="text" value={firstName} onChange={(e) => setFirstName(e.target.value)}
              className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-venflo-blue" />
          </div>
          <div>
            <label className="block text-sm font-medium text-venflo-gray-700 mb-1">Last Name</label>
            <input type="text" value={lastName} onChange={(e) => setLastName(e.target.value)}
              className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-venflo-blue" />
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-venflo-gray-700 mb-1">Email</label>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
            className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-venflo-blue" />
        </div>
        <div className="text-xs text-venflo-gray-500 space-y-1">
          <p>Account created: {new Date(currentUser?.User_CreatedAt || '').toLocaleDateString()}</p>
          <p>Last login: {new Date(currentUser?.User_LastLogin || '').toLocaleString()}</p>
          <p>2FA: {currentUser?.User_2FAEnabled ? 'Enabled' : 'Disabled'}</p>
        </div>
        <button onClick={handleSave}
          className="px-6 py-2 bg-venflo-blue text-white rounded-lg text-sm font-semibold hover:bg-venflo-blue-light">
          Save Profile
        </button>
      </div>

      <div className="bg-white rounded-xl border border-venflo-gray-200 p-6 space-y-4">
        <h2 className="font-semibold text-venflo-gray-900">Change Password</h2>
        <p className="text-xs text-venflo-gray-500">Changing your password will sign out all other active sessions.</p>
        <div>
          <label className="block text-sm font-medium text-venflo-gray-700 mb-1">Current Password</label>
          <input type="password" value={currentPW} onChange={(e) => setCurrentPW(e.target.value)}
            className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none" />
        </div>
        <div>
          <label className="block text-sm font-medium text-venflo-gray-700 mb-1">New Password</label>
          <input type="password" value={newPW} onChange={(e) => setNewPW(e.target.value)}
            className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none" />
        </div>
        <button onClick={handleChangePassword}
          className="px-6 py-2 bg-venflo-blue text-white rounded-lg text-sm font-semibold hover:bg-venflo-blue-light">
          Update Password
        </button>
      </div>
    </div>
  );
}
