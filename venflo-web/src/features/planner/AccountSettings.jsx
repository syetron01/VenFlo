import { useCallback, useEffect, useRef, useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { Link } from 'react-router-dom';
import { updateProfileAsync } from '../../store/authSlice';
import PlannerAvatar, { plannerAvatars, findPlannerAvatar } from '../../components/PlannerAvatar';
import Alert from '../../components/Alert';
import { toast } from '../../utils/toast';

const fieldClass =
  'w-full rounded-lg border border-venflo-border bg-white px-3 py-2.5 text-[13px] text-venflo-gray-900 outline-none transition-colors hover:border-venflo-blue/40 focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/30';

const FREE_FEATURES = [
  '2 Active Projects',
  'Real-Time Compliance',
  'Standard Asset Library',
  'Fire Code KB',
];

const PREMIUM_FEATURES = [
  { label: 'AI Venue Capture', desc: 'Generate a layout from venue photos.' },
  { label: 'Crowd Simulation', desc: 'Test how people move and exit.' },
  { label: 'Pro Asset Library', desc: 'Extended set of venue and safety assets.' },
  { label: 'RA 9514 Report Export', desc: 'Download a report ready for BFP submission.' },
];

function IconPencil({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3zM13.5 7.5l3 3"
        stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconClose({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function IconStar({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.4L12 17.4 6.2 20.4l1.1-6.4L2.6 9.4l6.5-.9L12 2.6z" />
    </svg>
  );
}

function IconCheck({ size = 13 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5 12.5l4.2 4.2L19 7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconLock({ size = 12 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="4.5" y="10" width="15" height="10.5" rx="2" stroke="currentColor" strokeWidth="1.9" />
      <path d="M8 10V7.5a4 4 0 018 0V10" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}

function AvatarPickerModal({ selectedId, onSelect, onConfirm, onCancel }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const previous = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancel();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = dialogRef.current.querySelectorAll(
        'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKey);
    const focusTimer = window.setTimeout(() => {
      dialogRef.current?.querySelector('button')?.focus();
    }, 0);

    return () => {
      document.removeEventListener('keydown', onKey);
      window.clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
      previous?.focus?.();
    };
  }, [onCancel]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-black/45 backdrop-blur-sm" onClick={onCancel} aria-hidden="true" />

      <div
        ref={dialogRef}
        id="avatar-picker-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="avatar-picker-title"
        data-testid="avatar-picker-modal"
        className="relative z-10 max-h-[90vh] w-full overflow-y-auto rounded-t-2xl border border-venflo-border bg-white p-5 shadow-[0_24px_60px_rgba(15,40,100,0.2)] sm:max-w-2xl sm:rounded-2xl sm:p-6"
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2 id="avatar-picker-title" className="text-[17px] font-bold text-venflo-gray-900" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>
              Choose your planner avatar
            </h2>
            <p className="mt-1 text-[12px] text-venflo-text-soft">Pick a face for your VenFlo profile.</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close avatar picker"
            className="rounded-lg p-1.5 text-venflo-text-soft transition-colors hover:bg-venflo-blue-tint hover:text-venflo-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue"
          >
            <IconClose />
          </button>
        </div>

        <div role="group" aria-label="Planner avatars" className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {plannerAvatars.map((avatar) => {
            const selected = selectedId === avatar.id;
            return (
              <button
                key={avatar.id}
                type="button"
                aria-label={`Choose ${avatar.name}`}
                aria-pressed={selected}
                title={avatar.description}
                onClick={() => onSelect(avatar.id)}
                data-testid={`avatar-option-${avatar.id}`}
                className={`relative flex flex-col items-center gap-2 rounded-xl border-2 p-3 text-[10px] font-semibold transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue ${
                  selected
                    ? 'border-venflo-blue bg-venflo-blue-tint/70 text-venflo-blue shadow-sm'
                    : 'border-venflo-border bg-white text-venflo-text-soft hover:border-venflo-blue/40 hover:bg-[#F7F9FD]'
                }`}
              >
                <PlannerAvatar avatarId={avatar.id} size={52} />
                <span>{avatar.name}</span>
                {selected && (
                  <span aria-hidden="true" className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-venflo-blue text-[10px] text-white">
                    ✓
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-venflo-border pt-4">
          <p aria-live="polite" className="text-[12px] font-semibold text-venflo-blue">
            {findPlannerAvatar(selectedId)?.name}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-venflo-border bg-white px-4 py-2.5 text-[12.5px] font-semibold text-venflo-text transition-colors hover:bg-[#F7F8FC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onConfirm}
              className="rounded-lg bg-venflo-blue px-4 py-2.5 text-[12.5px] font-bold text-white transition-colors hover:bg-venflo-blue-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue focus-visible:ring-offset-2"
            >
              Use this avatar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AccountSettings() {
  const dispatch = useDispatch();
  const { currentUser } = useSelector((state) => state.auth);
  const { projects } = useSelector((state) => state.projects);
  const isFree = currentUser?.User_Tier === 'free';

  const activeProjects = projects.filter((p) => p.Proj_UserID === currentUser?.User_ID
    && (p.Proj_Status === 'active' || p.Proj_Status === 'draft')).length;
  const projectLimit = 2;
  const usageMax = isFree ? projectLimit : Math.max(activeProjects, 1);
  const usagePercent = isFree ? Math.min(100, (activeProjects / projectLimit) * 100) : 100;
  const usageLabel = isFree ? `${activeProjects} of ${projectLimit} used` : `${activeProjects} active · unlimited`;

  /* Local form state */
  const [firstName, setFirstName] = useState(currentUser?.User_FirstName || '');
  const [lastName, setLastName] = useState(currentUser?.User_LastName || '');
  const [email, setEmail] = useState(currentUser?.User_Email || '');
  const [company, setCompany] = useState(currentUser?.User_Company || '');
  const [avatarId, setAvatarId] = useState(findPlannerAvatar(currentUser?.User_Avatar)?.id || plannerAvatars[0].id);
  const [saving, setSaving] = useState(false);
  const [avatarModalOpen, setAvatarModalOpen] = useState(false);
  const [avatarDraft, setAvatarDraft] = useState(avatarId);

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
    toast.success('Changes saved successfully.');
  };

  const openAvatarModal = () => {
    setAvatarDraft(avatarId);
    setAvatarModalOpen(true);
  };

  const closeAvatarModal = useCallback(() => {
    setAvatarModalOpen(false);
  }, []);

  const confirmAvatar = () => {
    setAvatarId(avatarDraft);
    setAvatarModalOpen(false);
  };

  return (
    <div className="space-y-5">
      {saveError && (
        <Alert variant="error" onDismiss={() => setSaveError('')} autoDismiss={6000}>
          {saveError}
        </Alert>
      )}

      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[22px] font-bold text-venflo-gray-900" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>Account Settings</h1>
          <p className="mt-0.5 text-[13px] text-venflo-text-soft">Manage your profile and plan.</p>
        </div>
      </div>

      {/* Profile Card */}
      <div className="rounded-xl border border-venflo-border bg-white p-6">
        <h2 className="mb-4 text-[15px] font-bold text-venflo-gray-900">Profile</h2>

        {/* Avatar */}
        <div className="mb-6 rounded-xl border border-venflo-border bg-gradient-to-br from-venflo-blue-tint/70 via-white to-white p-4">
          <div className="flex flex-wrap items-center gap-4">
            <div className="rounded-full bg-white p-1 shadow-sm ring-2 ring-venflo-blue/15">
              <PlannerAvatar avatarId={avatarId} size={72} />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="text-[14px] font-bold text-venflo-text">Choose your planner avatar</h3>
              <p className="mt-1 text-[12px] text-venflo-text-soft">Pick a face for your VenFlo profile.</p>
              <p aria-live="polite" className="mt-1 text-[12px] font-semibold text-venflo-blue">{findPlannerAvatar(avatarId)?.name}</p>
            </div>
            <button
              type="button"
              onClick={openAvatarModal}
              aria-haspopup="dialog"
              aria-expanded={avatarModalOpen}
              aria-controls="avatar-picker-dialog"
              data-testid="avatar-change-trigger"
              disabled={saving}
              className="inline-flex flex-shrink-0 items-center gap-2 rounded-lg bg-venflo-blue px-3.5 py-2.5 text-[12.5px] font-semibold text-white shadow-[0_8px_20px_color-mix(in_srgb,var(--color-venflo-blue)_30%,transparent)] transition-colors hover:bg-venflo-blue-light focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45 focus-visible:ring-offset-2 disabled:opacity-60"
            >
              <IconPencil />
              Change avatar
            </button>
          </div>
        </div>

        {/* Form fields */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="mb-1 block text-[12.5px] font-semibold text-venflo-gray-700">First Name</label>
            <input type="text" value={firstName} onChange={(e) => setFirstName(e.target.value)}
              className={fieldClass} />
          </div>
          <div>
            <label className="mb-1 block text-[12.5px] font-semibold text-venflo-gray-700">Last Name</label>
            <input type="text" value={lastName} onChange={(e) => setLastName(e.target.value)}
              className={fieldClass} />
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-4">
          <div>
            <label className="mb-1 block text-[12.5px] font-semibold text-venflo-gray-700">Email</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
              className={fieldClass} />
            <p className="mt-1 text-[11px] text-venflo-text-soft">Changing your email will require re-verification.</p>
          </div>
          <div>
            <label className="mb-1 block text-[12.5px] font-semibold text-venflo-gray-700">Company</label>
            <input type="text" value={company} onChange={(e) => setCompany(e.target.value)}
              className={fieldClass} />
          </div>
        </div>
      </div>

      {/* Plan / Tier */}
      <section
        aria-labelledby="plan-heading"
        className="relative isolate overflow-hidden rounded-[20px] px-5 py-5 text-white min-[600px]:rounded-[24px] min-[600px]:px-9 min-[600px]:py-9"
        style={{
          backgroundImage: 'radial-gradient(120% 120% at 100% 0%, rgba(227,168,47,0.14) 0%, rgba(227,168,47,0) 55%), linear-gradient(135deg, var(--color-venflo-blue) 0%, var(--color-venflo-blue-light) 45%, var(--color-venflo-blue-dark) 100%)',
          boxShadow: '0 24px 48px -16px rgba(11,20,69,0.55)',
        }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage: 'radial-gradient(rgba(255,255,255,0.07) 1px, transparent 1px)',
            backgroundSize: '22px 22px',
            maskImage: 'linear-gradient(135deg, #000 0%, transparent 70%)',
            WebkitMaskImage: 'linear-gradient(135deg, #000 0%, transparent 70%)',
          }}
        />

        <div className="relative">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-3">
                <h2 id="plan-heading" className="text-[18px] font-bold tracking-[-0.02em] text-white">
                  {isFree ? 'Free Plan' : 'Premium Plan'}
                </h2>
                <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] font-semibold text-white/70">
                  Current plan
                </span>
              </div>
              <p className="mt-2 max-w-[52ch] text-[12.5px] text-white/70" style={{ lineHeight: 1.5 }}>
                {isFree
                  ? 'Plan layouts and check them against fire code. Upgrade for AI capture, crowd simulation, and BFP-ready exports.'
                  : 'Unlimited projects, AI capture, Pro assets, simulation, BFP export, offline sync.'}
              </p>

              <div className="mt-5 max-w-[360px]">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="text-white/70">Active projects</span>
                  <span className="font-bold text-white">{usageLabel}</span>
                </div>
                <div
                  role="progressbar"
                  aria-label="Active project usage"
                  aria-valuemin={0}
                  aria-valuemax={usageMax}
                  aria-valuenow={activeProjects}
                  className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/15"
                >
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${usagePercent}%`,
                      backgroundImage: 'linear-gradient(90deg, var(--color-venflo-green) 0%, #7ae6b6 100%)',
                    }}
                  />
                </div>
              </div>
            </div>

            {isFree ? (
              <Link
                to="/planner/settings/billing/checkout"
                className="inline-flex w-full items-center justify-center gap-2 rounded-[14px] bg-venflo-accent px-[26px] py-[14px] text-[13px] font-semibold text-venflo-blue-dark shadow-[0_10px_24px_-8px_rgba(227,168,47,0.75),inset_0_1px_0_rgba(255,255,255,0.45)] transition-transform hover:-translate-y-px hover:bg-venflo-accent-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white min-[600px]:w-auto"
              >
                <IconStar />
                Upgrade to Premium
              </Link>
            ) : (
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="rounded-full border border-white/15 bg-white/5 px-4 py-2 text-[12px] font-semibold text-white">
                  Premium active
                </span>
                <Link
                  to="/planner/settings/billing"
                  className="rounded-full border border-white/20 bg-white/10 px-4 py-2 text-[12px] font-semibold text-white transition-colors hover:bg-white/20"
                >
                  Manage Billing
                </Link>
              </div>
            )}
          </div>

          <div className="mt-[30px] grid grid-cols-1 gap-10 border-t border-white/10 pt-7 min-[900px]:grid-cols-[1fr_1.6fr]">
            <div>
              <div className="flex items-baseline gap-2">
                <h3 className="text-[13px] font-semibold text-white">Included</h3>
                <span className="text-[11px] text-white/45">4 features</span>
              </div>
              <ul className="mt-4 space-y-2.5">
                {FREE_FEATURES.map((feature) => (
                  <li
                    key={feature}
                    className="flex items-center gap-3 rounded-[14px] border border-white/10 bg-white/5 px-3.5 py-3"
                  >
                    <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-venflo-green/20 text-venflo-green">
                      <IconCheck />
                    </span>
                    <span className="text-[12px] font-medium text-white">{feature}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <div className="flex items-baseline gap-2">
                <h3 className="text-[13px] font-semibold text-white">Unlock with Premium</h3>
                <span className="text-[11px] text-white/45">4 features</span>
              </div>
              <ul className="mt-4 grid grid-cols-1 gap-2.5 min-[600px]:grid-cols-2">
                {PREMIUM_FEATURES.map((feature) => (
                  <li
                    key={feature.label}
                    className="rounded-[14px] border border-dashed border-white/20 px-3.5 py-3 transition-colors hover:border-venflo-accent hover:bg-venflo-accent/10"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-venflo-accent/20 text-venflo-accent">
                        <IconLock />
                      </span>
                      <span className="flex flex-wrap items-center gap-1.5 text-[12px] font-semibold text-white">
                        {feature.label}
                        <span className="rounded-[6px] bg-venflo-accent px-1.5 py-0.5 text-[9.5px] font-bold text-venflo-blue-dark">PRO</span>
                      </span>
                    </div>
                    <p className="mt-2 text-[11.5px] text-white/45">{feature.desc}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Footer Bar */}
      <div className="flex items-center justify-end gap-3 border-t border-venflo-border pt-4">
        <button onClick={handleDiscard}
          className={`rounded-lg border border-venflo-border px-5 py-2.5 text-[13px] font-semibold transition-colors ${
            isDirty ? 'text-venflo-text hover:bg-[#F7F8FC]' : 'cursor-not-allowed text-venflo-gray-300'
          }`}
          disabled={!isDirty || saving}>
          Discard Changes
        </button>
        <button onClick={handleSaveAll}
          className={`rounded-lg px-6 py-2.5 text-[13px] font-bold transition-colors ${
            isDirty ? 'bg-venflo-blue text-white hover:bg-venflo-blue-light' : 'cursor-not-allowed bg-venflo-blue/50 text-white/70'
          }`}
          disabled={!isDirty || saving}>
          {saving ? 'Saving…' : 'Save All Changes'}
        </button>
      </div>

      {avatarModalOpen && (
        <AvatarPickerModal
          selectedId={avatarDraft}
          onSelect={setAvatarDraft}
          onConfirm={confirmAvatar}
          onCancel={closeAvatarModal}
        />
      )}
    </div>
  );
}
