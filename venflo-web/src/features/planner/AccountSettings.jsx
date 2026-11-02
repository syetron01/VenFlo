import { useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { updateProfileAsync, upgradeTierAsync } from '../../store/authSlice';
import PlannerAvatar, { plannerAvatars, findPlannerAvatar } from '../../components/PlannerAvatar';

export default function AccountSettings() {
  const dispatch = useDispatch();
  const { currentUser } = useSelector((state) => state.auth);
  const isFree = currentUser?.User_Tier === 'free';

  /* Local form state */
  const [firstName, setFirstName] = useState(currentUser?.User_FirstName || '');
  const [lastName, setLastName] = useState(currentUser?.User_LastName || '');
  const [email, setEmail] = useState(currentUser?.User_Email || '');
  const [company, setCompany] = useState(currentUser?.User_Company || '');
  const [saved, setSaved] = useState(false);
  const [avatarId, setAvatarId] = useState(findPlannerAvatar(currentUser?.User_Avatar)?.id || plannerAvatars[0].id);
  const [saving, setSaving] = useState(false);

  /* Original values for Discard */
  const origFirstName = currentUser?.User_FirstName || '';
  const origLastName = currentUser?.User_LastName || '';
  const origEmail = currentUser?.User_Email || '';
  const origCompany = currentUser?.User_Company || '';
  const origAvatar = findPlannerAvatar(currentUser?.User_Avatar)?.id || plannerAvatars[0].id;

  const isDirty = firstName !== origFirstName || lastName !== origLastName || email !== origEmail || company !== origCompany || avatarId !== origAvatar;

  const handleDiscard = () => {
    setFirstName(origFirstName);
    setLastName(origLastName);
    setEmail(origEmail);
    setCompany(origCompany);
    setAvatarId(origAvatar);
  };

  const [saveError, setSaveError] = useState('');

  const handleSaveAll = async () => {
    if (saving) return;
    setSaving(true);
    setSaveError('');
    // Only report success once the server has actually accepted the change.
    const result = await dispatch(updateProfileAsync({
      User_FirstName: firstName, User_LastName: lastName,
      User_Email: email, User_Company: company,
      User_Avatar: avatarId,
    }));
    setSaving(false);
    if (updateProfileAsync.rejected.match(result)) {
      setSaveError(result.payload || 'Could not save your changes.');
      return;
    }
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {saved && <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-sm text-green-800 font-medium">Changes saved successfully.</div>}
      {saveError && <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-800 font-medium">{saveError}</div>}

      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[22px] font-bold text-venflo-gray-900" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>Account Settings</h1>
          <p className="text-[13px] text-venflo-text-soft mt-0.5">Manage your profile and plan.</p>
        </div>
        <button onClick={handleSaveAll} disabled={saving}
          className="px-6 py-2.5 bg-venflo-blue text-white rounded-lg text-[13px] font-bold hover:bg-venflo-blue-light transition-colors">
          {saving ? 'Saving…' : 'Save All Changes'}
        </button>
      </div>

      {/* Profile Card */}
      <div className="bg-white rounded-xl border border-venflo-border p-6">
        <h2 className="text-[15px] font-bold text-venflo-gray-900 mb-4">Profile</h2>
        {/* Avatar */}
        <div className="mb-6 rounded-xl border border-venflo-border bg-[#F7F9FD] p-4">
          <div className="flex items-center gap-4 mb-4">
            <PlannerAvatar avatarId={avatarId} size={72} />
            <div>
              <h3 className="text-[14px] font-bold text-venflo-text">Choose your planner avatar</h3>
              <p className="text-[12px] text-venflo-text-soft mt-1">Pick a face for your VenFlo profile.</p>
              <p aria-live="polite" className="text-[12px] font-semibold text-venflo-blue mt-1">{findPlannerAvatar(avatarId)?.name}</p>
            </div>
          </div>
          <div role="group" aria-label="Planner avatars" className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {plannerAvatars.map((avatar) => <button key={avatar.id} type="button" aria-label={`Choose ${avatar.name}`}
              aria-pressed={avatarId === avatar.id} title={avatar.description} disabled={saving}
              onClick={() => { setAvatarId(avatar.id); setSaved(false); }}
              className={`relative flex flex-col items-center gap-2 rounded-xl border-2 p-2 text-[10px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue ${avatarId === avatar.id ? 'border-venflo-blue bg-white text-venflo-blue' : 'border-transparent text-venflo-text-soft hover:bg-white'}`}>
              <PlannerAvatar avatarId={avatar.id} size={52} />
              <span>{avatar.name}</span>
              {avatarId === avatar.id && <span aria-hidden="true" className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-venflo-blue text-white text-[10px]">✓</span>}
            </button>)}
          </div>
          <p className="mt-3 text-[11px] text-venflo-text-soft">Your avatar is saved with your profile and used on web and mobile.</p>
        </div>
        {/* Form fields */}
        <div className="grid grid-cols-2 gap-4">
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
        <div className="grid grid-cols-2 gap-4 mt-4">
          <div>
            <label className="block text-[12.5px] font-semibold text-venflo-gray-700 mb-1">Email</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none focus:ring-2 focus:ring-venflo-blue text-venflo-gray-900" />
            <p className="text-[11px] text-venflo-text-soft mt-1">Changing your email will require re-verification.</p>
          </div>
          <div>
            <label className="block text-[12.5px] font-semibold text-venflo-gray-700 mb-1">Company</label>
            <input type="text" value={company} onChange={(e) => setCompany(e.target.value)}
              className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none focus:ring-2 focus:ring-venflo-blue text-venflo-gray-900" />
          </div>
        </div>
      </div>

      {/* Plan / Tier */}
      <div className="bg-white rounded-xl border border-venflo-border p-6">
        <h2 className="text-[15px] font-bold text-venflo-gray-900 mb-3">Plan</h2>
        <div className="flex items-center justify-between">
          <div>
            <p className="font-bold text-lg capitalize text-venflo-gray-900">{currentUser?.User_Tier} Plan</p>
            <p className="text-[12.5px] text-venflo-text-soft">
              {isFree
                ? '2 projects max, standard assets, no AI capture, simulation or BFP export.'
                : 'Unlimited projects, AI capture, Pro assets, simulation, BFP export, offline sync.'}
            </p>
          </div>
          {isFree ? (
            <button onClick={() => dispatch(upgradeTierAsync())}
              className="px-6 py-2.5 bg-venflo-accent text-venflo-blue-dark rounded-lg text-[13px] font-bold hover:bg-venflo-accent-light transition-colors flex-shrink-0">
              Upgrade to Premium
            </button>
          ) : (
            <span className="px-4 py-1.5 bg-venflo-accent/20 text-venflo-accent rounded-full text-xs font-semibold">PREMIUM</span>
          )}
        </div>
        {isFree && (
          <div className="grid grid-cols-2 gap-2 text-[12px] text-venflo-text-soft mt-4 pt-4 border-t border-venflo-border">
            <div>✅ 2 Active Projects</div>
            <div>✅ Standard Asset Library</div>
            <div>✅ Real-Time Compliance</div>
            <div>✅ Fire Code KB</div>
            <div className="text-venflo-gray-300">🔒 AI Venue Capture</div>
            <div className="text-venflo-gray-300">🔒 Pro Asset Library</div>
            <div className="text-venflo-gray-300">🔒 Crowd Simulation</div>
            <div className="text-venflo-gray-300">🔒 RA 9514 Report Export</div>
          </div>
        )}
      </div>

      {/* Footer Bar */}
      <div className="flex items-center justify-end gap-3 pt-1">
        <button onClick={handleDiscard}
          className={`px-5 py-2.5 border border-venflo-border rounded-lg text-[13px] font-semibold transition-colors ${
            isDirty ? 'text-venflo-text hover:bg-[#F7F8FC]' : 'text-venflo-gray-300 cursor-not-allowed'
          }`}
          disabled={!isDirty || saving}>
          Discard Changes
        </button>
        <button onClick={handleSaveAll}
          className={`px-6 py-2.5 rounded-lg text-[13px] font-bold transition-colors ${
            isDirty ? 'bg-venflo-blue text-white hover:bg-venflo-blue-light' : 'bg-venflo-blue/50 text-white/70 cursor-not-allowed'
          }`}
          disabled={!isDirty || saving}>
          {saving ? 'Saving…' : 'Save All Changes'}
        </button>
      </div>
    </div>
  );
}
