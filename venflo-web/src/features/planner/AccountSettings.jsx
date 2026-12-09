import { useCallback, useEffect, useRef, useState } from 'react';
import LegalModal from '../../components/LegalModal';
import { useSelector, useDispatch } from 'react-redux';
import { updateProfileAsync } from '../../store/authSlice';
import PlannerAvatar, { plannerAvatars, findPlannerAvatar } from '../../components/PlannerAvatar';
import Alert from '../../components/Alert';
import { toast } from '../../utils/toast';
import { formatDate } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import { isFirebaseConfigured, firebaseRequestEmailChange } from '../../config/firebase';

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

const FREE_FEATURES = [
  'Up to 2 active projects',
  'Manual layout setup and the Standard Asset Library',
  'Real-time RA 9514 compliance checks',
  'Fire Code References and Compliance Guidelines',
  'Mobile floor plan viewer (read-only)',
];

const PREMIUM_FEATURES_FALLBACK = [
  'Unlimited active projects & Pro Asset Library',
  'AI venue capture, blueprint generation, and heuristic auto-fix',
  'Crowd simulation, 2D heatmaps, and flow analytics',
  'Preliminary RA 9514 PDF exports and version history CSV',
  'Mobile: full viewer, issue flagging, and report sharing',
];

export default function AccountSettings() {
  const dispatch = useDispatch();
  const { currentUser } = useSelector((state) => state.auth);
  const allProjects = useSelector((state) => state.projects?.projects);
  const isFree = currentUser?.User_Tier === 'free';
  const prefs = useDateTimePrefs();

  /* Subscription summary — the same billing status the Billing page reads, so
     the Account section shows the plan, its limits, current consumption and
     expiry without making the planner leave the page. */
  const [billing, setBilling] = useState(null);
  const [planCatalog, setPlanCatalog] = useState([]);
  const [billingLoading, setBillingLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // Resolve lazily so a test that mocks only the auth endpoints does not
        // fail on a missing export before this effect can fall back gracefully.
        const api = await import('../../api/endpoints');
        if (!api.billingApi?.getStatus) return;
        const [statusRes, plansRes] = await Promise.all([
          api.billingApi.getStatus(),
          api.billingApi.getPlans?.() ?? Promise.resolve(null),
        ]);
        if (cancelled) return;
        setBilling(statusRes || null);
        setPlanCatalog(Array.isArray(plansRes?.plans) ? plansRes.plans : []);
      } catch {
        if (!cancelled) setBilling(null);
      } finally {
        if (!cancelled) setBillingLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const activeProjects = (allProjects || []).filter((p) => p.Proj_Status !== 'archived').length;

  const subscription = billing?.subscription || null;
  const isPremium = currentUser?.User_Tier === 'premium';
  const planSpec = subscription?.Sub_Plan
    ? planCatalog.find((p) => p.id === subscription.Sub_Plan)
    : planCatalog.find((p) => p.billing_cycle === 'monthly');
  const planName = isPremium
    ? (planSpec?.name || (subscription?.Sub_Plan === 'premium_annual' ? 'Premium Annual' : 'Premium Monthly'))
    : 'Free Tier';
  const subscriptionStatus = !isPremium
    ? 'Free plan'
    : subscription?.Sub_CancelAtPeriodEnd
      ? 'Cancels at period end'
      : (subscription?.Sub_Status ? String(subscription.Sub_Status).replace(/_/g, ' ') : 'Active');
  const expiresOn = subscription?.Sub_CurrentPeriodEnd
    ? formatDate(subscription.Sub_CurrentPeriodEnd, prefs)
    : null;
  const includedFeatures = isPremium
    ? (planSpec?.features?.length ? planSpec.features : PREMIUM_FEATURES_FALLBACK)
    : FREE_FEATURES;
  const usageItems = Array.isArray(billing?.usage?.items) && isPremium ? billing.usage.items : [];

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
  const [emailChangeOpen, setEmailChangeOpen] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [emailPassword, setEmailPassword] = useState('');
  const [emailChangeBusy, setEmailChangeBusy] = useState(false);
  const [emailChangeError, setEmailChangeError] = useState('');
  const [emailChangeNotice, setEmailChangeNotice] = useState('');

  /* Original values for Discard */
  const origFirstName = currentUser?.User_FirstName || '';
  const origLastName = currentUser?.User_LastName || '';
  const origEmail = currentUser?.User_Email || '';
  const origCompany = currentUser?.User_Company || '';
  const origAvatar = findPlannerAvatar(currentUser?.User_Avatar)?.id || plannerAvatars[0].id;

  const emailLockedByFirebase = isFirebaseConfigured && currentUser?.User_Type !== 'admin';
  const isDirty = firstName !== origFirstName
    || lastName !== origLastName
    || (!emailLockedByFirebase && email !== origEmail)
    || company !== origCompany
    || avatarId !== origAvatar;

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
    const payload = {
      User_FirstName: firstName,
      User_LastName: lastName,
      User_Company: company,
      User_Avatar: avatarId,
    };
    if (!emailLockedByFirebase) {
      payload.User_Email = email;
    }
    // Only report success once the server has actually accepted the change.
    const result = await dispatch(updateProfileAsync(payload));
    setSaving(false);
    if (updateProfileAsync.rejected.match(result)) {
      setSaveError(result.payload || 'Could not save your changes.');
      return;
    }
    toast.success('Changes saved successfully.');
  };

  const handleRequestEmailChange = async (e) => {
    e.preventDefault();
    if (emailChangeBusy) return;
    const trimmed = newEmail.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setEmailChangeError('Enter a valid email address.');
      return;
    }
    if (trimmed.toLowerCase() === origEmail.trim().toLowerCase()) {
      setEmailChangeError('Enter a different email address than your current one.');
      return;
    }
    if (!emailPassword) {
      setEmailChangeError('Enter your current password to verify this change.');
      return;
    }
    setEmailChangeBusy(true);
    setEmailChangeError('');
    try {
      await firebaseRequestEmailChange(emailPassword, trimmed);
      setEmailChangeNotice(
        `Verification link sent to ${trimmed}. Your account email remains ${origEmail} until you open the link and sign in again.`
      );
      setEmailChangeOpen(false);
      setNewEmail('');
      setEmailPassword('');
      toast.success(`Verification email sent to ${trimmed}.`);
    } catch (err) {
      setEmailChangeError(err?.message || 'Could not send email verification link.');
    } finally {
      setEmailChangeBusy(false);
    }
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
          <p className="mt-0.5 text-[13px] text-venflo-text-soft">Manage your profile details.</p>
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
            <div className="mb-1 flex items-center justify-between gap-2">
              <label className="block text-[12.5px] font-semibold text-venflo-gray-700">Email</label>
              {emailLockedByFirebase && (
                <button
                  type="button"
                  onClick={() => {
                    setEmailChangeOpen((open) => !open);
                    setEmailChangeError('');
                  }}
                  className="text-[11.5px] font-semibold text-venflo-blue hover:underline cursor-pointer"
                >
                  {emailChangeOpen ? 'Cancel' : 'Change email'}
                </button>
              )}
            </div>
            <input
              type="email"
              value={emailLockedByFirebase ? origEmail : email}
              onChange={(e) => setEmail(e.target.value)}
              readOnly={emailLockedByFirebase}
              aria-readonly={emailLockedByFirebase || undefined}
              className={emailLockedByFirebase
                ? `${fieldClass} bg-venflo-bg/70 text-venflo-text-soft cursor-not-allowed`
                : fieldClass}
            />
            <p className="mt-1 text-[11px] text-venflo-text-soft">
              {emailLockedByFirebase
                ? 'Changing your email sends a verification link and updates only after you verify.'
                : 'Changing your email will require re-verification.'}
            </p>
            {emailChangeNotice && (
              <p role="status" className="mt-2 rounded-lg border border-[#B6EBD0] bg-[#E6F8EF] px-3 py-2 text-[11.5px] font-medium text-[#0E7A45]">
                {emailChangeNotice}
              </p>
            )}
            {emailLockedByFirebase && emailChangeOpen && (
              <form onSubmit={handleRequestEmailChange} className="mt-2.5 space-y-2.5 rounded-xl border border-venflo-border bg-venflo-bg/50 p-3">
                {emailChangeError && (
                  <p role="alert" className="text-[11.5px] font-medium text-venflo-red">
                    {emailChangeError}
                  </p>
                )}
                <div>
                  <label htmlFor="account-new-email" className="mb-1 block text-[11.5px] font-semibold text-venflo-gray-700">
                    New Email Address
                  </label>
                  <input
                    id="account-new-email"
                    type="email"
                    required
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="new.email@example.com"
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label htmlFor="account-email-password" className="mb-1 block text-[11.5px] font-semibold text-venflo-gray-700">
                    Current Password
                  </label>
                  <input
                    id="account-email-password"
                    type="password"
                    required
                    value={emailPassword}
                    onChange={(e) => setEmailPassword(e.target.value)}
                    placeholder="Enter current password"
                    className={fieldClass}
                  />
                </div>
                <button
                  type="submit"
                  disabled={emailChangeBusy}
                  className="rounded-lg bg-venflo-blue px-3.5 py-2 text-[12px] font-semibold text-white hover:bg-venflo-blue-light disabled:opacity-60 cursor-pointer"
                >
                  {emailChangeBusy ? 'Sending verification…' : 'Send verification link'}
                </button>
              </form>
            )}
          </div>
          <div>
            <label className="mb-1 block text-[12.5px] font-semibold text-venflo-gray-700">Company</label>
            <input type="text" value={company} onChange={(e) => setCompany(e.target.value)}
              className={fieldClass} />
          </div>
        </div>
      </div>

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

      {/* Subscription — plan, entitlements, consumption and expiry. */}
      <section
        aria-labelledby="account-subscription-heading"
        data-testid="account-subscription"
        className="rounded-xl border border-venflo-border bg-white p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="account-subscription-heading" className="text-[15px] font-bold text-venflo-gray-900">
              Subscription
            </h2>
            <p className="mt-0.5 text-[12px] text-venflo-text-soft">
              Your current plan, what it includes, and how much of each allowance you have used this month.
            </p>
          </div>
          <span
            data-testid="account-subscription-status"
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.06em] ${
              !isPremium
                ? 'bg-venflo-gray-100 text-venflo-gray-700'
                : subscription?.Sub_CancelAtPeriodEnd
                  ? 'bg-[#FDF3E0] text-[#9A5B00]'
                  : 'bg-venflo-green-tint text-venflo-green'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                !isPremium
                  ? 'bg-venflo-gray-400'
                  : subscription?.Sub_CancelAtPeriodEnd
                    ? 'bg-venflo-accent'
                    : 'bg-venflo-green'
              }`}
            />
            {billingLoading ? 'Loading…' : subscriptionStatus}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-lg border border-venflo-border bg-venflo-bg px-3.5 py-3">
            <dt className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-venflo-text-soft">Current plan</dt>
            <dd data-testid="account-subscription-plan" className="mt-1 text-[13.5px] font-bold text-venflo-gray-900">
              {planName}
            </dd>
          </div>
          <div className="rounded-lg border border-venflo-border bg-venflo-bg px-3.5 py-3">
            <dt className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-venflo-text-soft">Expires</dt>
            <dd className="mt-1 text-[13.5px] font-semibold text-venflo-gray-900">
              {isPremium ? (expiresOn || 'Not available') : 'No expiry'}
            </dd>
          </div>
          <div className="rounded-lg border border-venflo-border bg-venflo-bg px-3.5 py-3">
            <dt className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-venflo-text-soft">Usage period</dt>
            <dd className="mt-1 text-[13.5px] font-semibold text-venflo-gray-900">
              {isPremium
                ? billing?.usage?.reset_label
                  ? `Resets ${billing.usage.reset_label}`
                  : 'Monthly limits'
                : 'Lifetime account limits'}
            </dd>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-5 min-[900px]:grid-cols-2">
          <div>
            <h3 className="text-[12px] font-bold uppercase tracking-[0.08em] text-venflo-text-soft">
              Included features
            </h3>
            <ul className="mt-2 space-y-1.5">
              {includedFeatures.map((feature) => (
                <li key={feature} className="flex gap-2 text-[12.5px] leading-relaxed text-venflo-gray-700">
                  <span aria-hidden="true" className="mt-[7px] h-1.5 w-1.5 flex-shrink-0 rounded-full bg-venflo-blue" />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-[12px] font-bold uppercase tracking-[0.08em] text-venflo-text-soft">
              Usage &amp; remaining
            </h3>
            {billingLoading ? (
              <p className="mt-2 text-[12.5px] text-venflo-text-soft">Loading usage…</p>
            ) : !isPremium ? (
              <div className="mt-2 rounded-lg border border-venflo-border bg-venflo-gray-50/70 p-3.5">
                <div className="flex items-center justify-between gap-2 text-[12.5px]">
                  <span className="font-semibold text-venflo-gray-900">Active projects</span>
                  <span className="font-['IBM_Plex_Mono'] text-[11px] text-venflo-text-soft tabular-nums">
                    {activeProjects} / 2
                  </span>
                </div>
                <div
                  className="mt-2 h-2 w-full overflow-hidden rounded-full bg-venflo-gray-200"
                  role="progressbar"
                  aria-label="Active project allowance"
                  aria-valuemin={0}
                  aria-valuemax={2}
                  aria-valuenow={Math.min(2, activeProjects)}
                >
                  <div
                    className={`h-full rounded-full ${activeProjects >= 2 ? 'bg-venflo-red' : 'bg-venflo-blue'}`}
                    style={{ width: `${Math.min(100, Math.round((activeProjects / 2) * 100))}%` }}
                  />
                </div>
                <p className="mt-1.5 text-[11px] text-venflo-text-soft">
                  Total 2 · {activeProjects} consumed · {Math.max(0, 2 - activeProjects)} remaining
                </p>
              </div>
            ) : usageItems.length > 0 ? (
              <div className="mt-2 space-y-3">
                {usageItems.map((item) => {
                  const limit = Number(item.limit) || 0;
                  const used = Number(item.used) || 0;
                  const remaining = item.remaining != null ? Number(item.remaining) : Math.max(0, limit - used);
                  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
                  return (
                    <div key={item.key} className="rounded-lg border border-venflo-border bg-venflo-gray-50/70 p-3">
                      <div className="flex items-center justify-between gap-2 text-[12px]">
                        <span className="font-semibold text-venflo-gray-900">{item.label}</span>
                        <span className="font-['IBM_Plex_Mono'] text-[10.5px] text-venflo-text-soft tabular-nums">
                          {used.toLocaleString()} / {limit.toLocaleString()}
                        </span>
                      </div>
                      <div
                        className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-venflo-gray-200"
                        role="progressbar"
                        aria-label={`${item.label} usage`}
                        aria-valuemin={0}
                        aria-valuemax={limit}
                        aria-valuenow={Math.min(limit, used)}
                      >
                        <div
                          className={`h-full rounded-full ${
                            used >= limit ? 'bg-venflo-red' : pct >= 85 ? 'bg-venflo-accent' : 'bg-venflo-blue'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <p className="mt-1 text-[10.5px] text-venflo-text-soft">
                        Total {limit.toLocaleString()} {item.unit || ''} · {used.toLocaleString()} consumed ·{' '}
                        {remaining.toLocaleString()} remaining
                      </p>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="mt-2 rounded-lg border border-dashed border-venflo-border px-3 py-2.5 text-[12px] text-venflo-text-soft">
                Usage details are unavailable right now. Open Billing &amp; Plan for the full breakdown.
              </p>
            )}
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
