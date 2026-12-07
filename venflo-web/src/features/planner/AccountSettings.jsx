import { useCallback, useEffect, useRef, useState } from 'react';
import LegalModal from '../../components/LegalModal';
import { useSelector, useDispatch } from 'react-redux';
import { Link } from 'react-router-dom';
import { updateProfileAsync } from '../../store/authSlice';
import PlannerAvatar, { plannerAvatars, findPlannerAvatar } from '../../components/PlannerAvatar';
import Alert from '../../components/Alert';
import { toast } from '../../utils/toast';
import { formatDate } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';

const fieldClass =
  'w-full rounded-lg border border-venflo-border bg-white px-3 py-2.5 text-[13px] text-venflo-gray-900 outline-none transition-colors hover:border-venflo-blue/40 focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/30';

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

const EMPTY_PROJECTS = [];

export default function AccountSettings() {
  const dispatch = useDispatch();
  const { currentUser } = useSelector((state) => state.auth);
  const projects = useSelector((state) => state.projects?.projects) ?? EMPTY_PROJECTS;
  const isFree = currentUser?.User_Tier === 'free';
  const prefs = useDateTimePrefs();

  const activeProjects = projects.filter((p) => p.Proj_UserID === currentUser?.User_ID
    && (p.Proj_Status === 'active' || p.Proj_Status === 'draft')).length;
  const projectLimit = 2;
  const usageMax = isFree ? projectLimit : Math.max(activeProjects, 1);
  const usagePercent = isFree ? Math.min(100, (activeProjects / projectLimit) * 100) : 100;
  const usageLabel = isFree ? `${activeProjects} of ${projectLimit} used` : `${activeProjects} active · unlimited`;

  /* Plan accents. Both plans share one card; only the tint that marks the
     status pill and fills the usage bar changes, and both come from the
     palette. Free reads green (or amber once the two project slots are gone,
     the same "at capacity" signal the rest of the app uses). Premium reads
     gold, because that is what the upgrade is. */
  const accentGlow = isFree
    ? 'color-mix(in srgb, var(--color-venflo-green) 12%, transparent)'
    : 'color-mix(in srgb, var(--color-venflo-accent) 16%, transparent)';
  const tagClass = isFree
    ? 'bg-venflo-green/20 text-venflo-green-tint ring-venflo-green/30'
    : 'bg-venflo-accent/20 text-venflo-accent-light ring-venflo-accent/40';
  const atCapacity = isFree && usagePercent >= 100;
  const barGradient = atCapacity || !isFree
    ? 'linear-gradient(90deg, var(--color-venflo-accent) 0%, color-mix(in srgb, var(--color-venflo-accent) 55%, white) 100%)'
    : 'linear-gradient(90deg, var(--color-venflo-green) 0%, color-mix(in srgb, var(--color-venflo-green) 55%, white) 100%)';

  /* Local form state */
  const [firstName, setFirstName] = useState(currentUser?.User_FirstName || '');
  const [lastName, setLastName] = useState(currentUser?.User_LastName || '');
  const [email, setEmail] = useState(currentUser?.User_Email || '');
  const [company, setCompany] = useState(currentUser?.User_Company || '');
  const [avatarId, setAvatarId] = useState(findPlannerAvatar(currentUser?.User_Avatar)?.id || plannerAvatars[0].id);
  const [saving, setSaving] = useState(false);
  const [avatarModalOpen, setAvatarModalOpen] = useState(false);
  const [legalDoc, setLegalDoc] = useState(null);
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

      {/* Plan / Tier — plan name and status, description, actions, then the
          usage readout. The feature lists are gone: this is a summary of the
          plan you are on, not a sales page. */}
      <section
        aria-labelledby="plan-heading"
        className="relative isolate overflow-hidden rounded-[24px] px-5 py-6 text-white min-[600px]:px-8 min-[600px]:py-7"
        style={{
          backgroundImage: `radial-gradient(120% 120% at 100% 0%, ${accentGlow} 0%, transparent 55%), linear-gradient(135deg, var(--color-venflo-blue) 0%, var(--color-venflo-blue-light) 45%, var(--color-venflo-blue-dark) 100%)`,
          boxShadow:
            '0 1px 2px rgba(11,20,69,0.22), 0 14px 32px -14px rgba(11,20,69,0.50), 0 40px 70px -30px rgba(11,20,69,0.60)',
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

        <div className="relative flex flex-col gap-5 min-[720px]:flex-row min-[720px]:items-start min-[720px]:justify-between min-[720px]:gap-8">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2
                id="plan-heading"
                className="text-[22px] font-bold leading-none tracking-[-0.02em] text-white"
              >
                {isFree ? 'Free Plan' : 'Premium Plan'}
              </h2>
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-[3px] text-[10.5px] font-bold uppercase tracking-[0.08em] ring-1 ${tagClass}`}
              >
                Current plan
              </span>
            </div>
            <p className="mt-2 max-w-[52ch] text-[12.5px] leading-relaxed text-white/75">
              {isFree
                ? 'Plan layouts and check them against fire code. Upgrade for AI capture, crowd simulation, and BFP-ready exports.'
                : 'Unlimited projects, AI capture, Pro assets, simulation, BFP export, offline sync.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isFree ? (
              <Link
                to="/planner/settings/billing/checkout"
                className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-white px-5 py-2.5 text-[12.5px] font-bold text-venflo-blue shadow-[0_8px_20px_-8px_rgba(11,20,69,0.55)] transition-colors hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white min-[480px]:w-auto"
              >
                <IconStar />
                Upgrade to Premium
              </Link>
            ) : (
              <>
                <span className="inline-flex items-center rounded-full border border-white/20 bg-white/10 px-3.5 py-2 text-[11.5px] font-semibold text-white">
                  Premium active
                </span>
                <Link
                  to="/planner/settings/billing"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-white px-5 py-2.5 text-[12.5px] font-bold text-venflo-blue shadow-[0_8px_20px_-8px_rgba(11,20,69,0.55)] transition-colors hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white min-[480px]:w-auto"
                >
                  Manage Billing
                </Link>
              </>
            )}
          </div>
        </div>

        <div className="relative mt-5 rounded-2xl border border-white/10 bg-white/[0.07] px-4 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[12px]">
            <span className="text-white/70">Active projects</span>
            <span className="font-bold tabular-nums text-white">{usageLabel}</span>
          </div>
          <div
            role="progressbar"
            aria-label="Active project usage"
            aria-valuemin={0}
            aria-valuemax={usageMax}
            aria-valuenow={activeProjects}
            className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/15"
          >
            <div
              className="h-full rounded-full reg-bar"
              style={{ width: `${usagePercent}%`, backgroundImage: barGradient }}
            />
          </div>
        </div>
      </section>

      {/* Account Info — mirrors the mobile Profile screen's Account block so a
          planner sees the same plan, join date and last-login details on both
          surfaces. Creation details are read-only account metadata. */}
      <section
        aria-labelledby="account-info-heading"
        data-testid="account-info"
        className="rounded-xl border border-venflo-border bg-white p-6"
      >
        <h2 id="account-info-heading" className="text-[15px] font-bold text-venflo-gray-900">
          Account Info
        </h2>
        <dl className="mt-4 grid grid-cols-1 gap-4 min-[560px]:grid-cols-3">
          <div>
            <dt className="text-[11px] font-bold uppercase tracking-[0.08em] text-venflo-text-soft">Plan</dt>
            <dd className="mt-1.5">
              <span
                data-testid="account-info-plan"
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.04em] ${
                  isFree ? 'bg-venflo-gray-200 text-venflo-gray-700' : 'bg-[#DCFCE7] text-[#166534]'
                }`}
              >
                {isFree ? 'Free tier' : 'Premium'}
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-bold uppercase tracking-[0.08em] text-venflo-text-soft">Member since</dt>
            <dd data-testid="account-info-member-since" className="mt-1.5 text-[13px] font-semibold text-venflo-gray-900">
              {formatDate(currentUser?.User_CreatedAt, prefs)}
            </dd>
            <dd className="mt-1 text-[11px] text-venflo-text-soft">Account created</dd>
          </div>
          <div>
            <dt className="text-[11px] font-bold uppercase tracking-[0.08em] text-venflo-text-soft">Last login</dt>
            <dd data-testid="account-info-last-login" className="mt-1.5 text-[13px] font-semibold text-venflo-gray-900">
              {formatDate(currentUser?.User_LastLogin, prefs)}
            </dd>
            <dd className="mt-1 text-[11px] text-venflo-text-soft">
              {isFree ? 'Free tier · up to 2 active projects' : 'Premium · unlimited projects'}
            </dd>
          </div>
        </dl>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-venflo-border pt-4">
          <div className="text-[12px] text-venflo-text-soft">
            <span className="font-semibold text-venflo-gray-900">Terms &amp; Policies</span>
            {currentUser?.User_TermsVersion ? (
              <span className="ml-2 font-['IBM_Plex_Mono'] text-[11px] text-venflo-text-soft">
                Accepted {currentUser.User_TermsVersion}
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLegalDoc('terms')}
              className="rounded-lg border border-venflo-border bg-white px-3 py-1.5 text-[12px] font-semibold text-venflo-blue-dark hover:bg-venflo-gray-50"
            >
              Terms &amp; Conditions
            </button>
            <button
              type="button"
              onClick={() => setLegalDoc('privacy')}
              className="rounded-lg border border-venflo-border bg-white px-3 py-1.5 text-[12px] font-semibold text-venflo-text-soft hover:bg-venflo-gray-50 hover:text-venflo-blue-dark"
            >
              Privacy Policy
            </button>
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
      {legalDoc && <LegalModal doc={legalDoc} onClose={() => setLegalDoc(null)} />}
    </div>
  );
}
