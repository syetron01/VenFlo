import { useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { updateProfile, changePassword, upgradeTier } from '../../store/authSlice';

export default function AccountSettings() {
  const dispatch = useDispatch();
  const { currentUser } = useSelector((state) => state.auth);
  const [firstName, setFirstName] = useState(currentUser?.User_FirstName || '');
  const [lastName, setLastName] = useState(currentUser?.User_LastName || '');
  const [email, setEmail] = useState(currentUser?.User_Email || '');
  const [company, setCompany] = useState(currentUser?.User_Company || '');
  const [currentPW, setCurrentPW] = useState('');
  const [newPW, setNewPW] = useState('');
  const [saved, setSaved] = useState(false);

  const handleSaveProfile = () => {
    dispatch(updateProfile({ User_FirstName: firstName, User_LastName: lastName, User_Email: email, User_Company: company }));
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

  const isFree = currentUser?.User_Tier === 'free';

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <h1 className="text-xl font-bold text-venflo-gray-900">Account Settings</h1>
      {saved && <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-sm text-green-800">✅ Changes saved successfully.</div>}

      {/* Profile */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 p-6 space-y-4">
        <h2 className="font-semibold text-venflo-gray-900">Profile</h2>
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
        <div>
          <label className="block text-sm font-medium text-venflo-gray-700 mb-1">Company</label>
          <input type="text" value={company} onChange={(e) => setCompany(e.target.value)}
            className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-venflo-blue" />
        </div>
        <button onClick={handleSaveProfile}
          className="px-6 py-2 bg-venflo-blue text-white rounded-lg text-sm font-semibold hover:bg-venflo-blue-light">
          Save Profile
        </button>
      </div>

      {/* Password */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 p-6 space-y-4">
        <h2 className="font-semibold text-venflo-gray-900">Change Password</h2>
        <div>
          <label className="block text-sm font-medium text-venflo-gray-700 mb-1">Current Password</label>
          <input type="password" value={currentPW} onChange={(e) => setCurrentPW(e.target.value)}
            className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-venflo-blue" />
        </div>
        <div>
          <label className="block text-sm font-medium text-venflo-gray-700 mb-1">New Password</label>
          <input type="password" value={newPW} onChange={(e) => setNewPW(e.target.value)}
            className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-venflo-blue" />
        </div>
        <button onClick={handleChangePassword}
          className="px-6 py-2 bg-venflo-blue text-white rounded-lg text-sm font-semibold hover:bg-venflo-blue-light">
          Update Password
        </button>
      </div>

      {/* Tier / Premium upsell */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 p-6 space-y-4">
        <h2 className="font-semibold text-venflo-gray-900">Plan</h2>
        <div className="flex items-center justify-between">
          <div>
            <p className="font-bold text-lg capitalize">{currentUser?.User_Tier} Plan</p>
            <p className="text-sm text-venflo-gray-500">
              {isFree
                ? '2 projects max, standard assets, no simulation or BFP export.'
                : 'Unlimited projects, AI capture, Pro assets, simulation, BFP export, offline sync.'}
            </p>
          </div>
          {isFree ? (
            <button onClick={() => dispatch(upgradeTier())}
              className="px-6 py-2 bg-venflo-accent text-venflo-blue-dark rounded-lg text-sm font-bold hover:bg-venflo-accent-light">
              Upgrade to Premium
            </button>
          ) : (
            <span className="px-4 py-1.5 bg-venflo-accent/20 text-venflo-accent rounded-full text-xs font-semibold">PREMIUM</span>
          )}
        </div>
        {isFree && (
          <div className="grid grid-cols-2 gap-2 text-xs text-venflo-gray-500">
            <div>✅ 2 Active Projects</div>
            <div>✅ Standard Asset Library</div>
            <div>✅ Real-Time Compliance</div>
            <div>✅ Fire Code KB</div>
            <div className="text-venflo-gray-400">🔒 AI Venue Capture</div>
            <div className="text-venflo-gray-400">🔒 Pro Asset Library</div>
            <div className="text-venflo-gray-400">🔒 Crowd Simulation</div>
            <div className="text-venflo-gray-400">🔒 BFP Audit Export</div>
          </div>
        )}
      </div>
    </div>
  );
}
