import { useCallback, useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import { billingApi } from '../../api/endpoints';
import { setUserTier } from '../../store/authSlice';
import PaymentSuccessAlert from '../../components/PaymentSuccessAlert';
import { IconCheck, IconX, IconWarning, IconDocument, IconAward, IconSmartphone, IconBox, IconBuilding, IconLock } from '../../components/icons/Icons';

const PREMIUM_QUOTAS = {
  ai_tokens: { label: 'AI Tokens', limit: 1000000, unit: 'tokens' },
  venue_captures: { label: 'AI Venue Captures', limit: 10, unit: 'captures' },
  blueprint_generations: { label: 'AI Blueprint Generations', limit: 5, unit: 'generations' },
  auto_fix_runs: { label: 'Heuristic Auto-Fix Runs', limit: 100, unit: 'runs' },
  simulations: { label: 'Crowd Simulations', limit: 30, unit: 'runs' },
  pdf_exports: { label: 'RA 9514 PDF Exports', limit: 25, unit: 'exports' },
};

const FALLBACK_PLANS = [
  {
    id: 'premium_monthly',
    name: 'Premium Monthly',
    tier: 'premium',
    billing_cycle: 'monthly',
    duration_days: 30,
    amount_centavos: 49900,
    amount: 499,
    currency: 'PHP',
    badge: 'Flexible',
    description: 'Full access to AI venue capture, crowd simulation, heuristic auto-fix, and RA 9514 PDF exports.',
    features: [
      'Unlimited active projects & Pro Asset Library',
      '1,000,000 AI tokens / month (Layout Assistant & Compliance Q&A)',
      '10 AI venue captures & 5 AI blueprint generations / month',
      '100 Heuristic Auto-Fix runs & Auto-Arrange / month',
      '30 crowd simulations & 2D heatmaps / month',
      '25 preliminary RA 9514 PDF exports & Version CSV export / month',
      'Mobile: full viewer and compliance report sharing',
      'Priority email support (monthly limits reset every month; no rollover)',
    ],
    monthly_quotas: PREMIUM_QUOTAS,
  },
  {
    id: 'premium_annual',
    name: 'Premium Annual',
    tier: 'premium',
    billing_cycle: 'annual',
    duration_days: 365,
    amount_centavos: 479000,
    amount: 4790,
    currency: 'PHP',
    badge: 'Save 20%',
    description: 'Same features and monthly limits as Premium Monthly — save ₱1,198 a year (limits reset monthly).',
    features: [
      'Save ₱1,198/year (~₱399/month, 20% off)',
      'Same monthly limits as Premium Monthly (reset every month; not granted upfront)',
      'Unlimited active projects & Pro Asset Library',
      '1,000,000 AI tokens / month (Layout Assistant & Compliance Q&A)',
      '10 AI venue captures & 5 AI blueprint generations / month',
      '100 Heuristic Auto-Fix runs & Auto-Arrange / month',
      '30 crowd simulations & 2D heatmaps / month',
      '25 preliminary RA 9514 PDF exports & Version CSV export / month',
      'Mobile: full viewer and compliance report sharing',
      'Priority email support (monthly limits reset every month; no rollover)',
    ],
    monthly_quotas: PREMIUM_QUOTAS,
  },
];

/* The Free tier is not a checkout option — it is shown for comparison, with
   its full entitlement list and the fact that no AI quotas are included. */
const FREE_PLAN = {
  id: 'free',
  name: 'Free',
  tier: 'free',
  billing_cycle: 'none',
  amount_centavos: 0,
  badge: 'Included',
  description: 'Draw and check a venue before committing to a layout.',
  features: [
    'Up to 2 active projects',
    'Standard floor plan and asset tools',
    'Live fire-code checks and violation details',
    'Fire Code knowledge base',
  ],
  monthly_quotas: {},
};

const FALLBACK_METHODS = [
  { id: 'gcash', label: 'GCash' },
  { id: 'maya', label: 'Maya' },
  { id: 'card', label: 'Card' },
  { id: 'bank_transfer', label: 'Bank' },
];

const METHOD_DISPLAY = {
  gcash: { label: 'GCash', tag: 'GC', bg: 'bg-[#E6F0FF] text-[#0057E7]' },
  maya: { label: 'Maya', tag: 'MY', bg: 'bg-[#E6F8EF] text-[#0E7A45]' },
  card: { label: 'Credit / Debit Card', short: 'Card', tag: 'CD', bg: 'bg-[#F2EEFF] text-[#5B21B6]' },
  bank_transfer: { label: 'Bank Transfer', short: 'Bank', tag: 'BK', bg: 'bg-[#FFF4E5] text-[#B45309]' },
};

/* No brand artwork ships with the project, so each method borrows the closest
   line icon we already have; the tinted square carries the brand colour. */
const METHOD_ICON = {
  gcash: IconSmartphone,
  maya: IconSmartphone,
  card: IconBox,
  bank_transfer: IconBuilding,
};

const METHOD_HINT = {
  gcash: 'E-wallet',
  maya: 'E-wallet',
  card: 'Visa, Mastercard',
  bank_transfer: 'Online transfer',
};

/* One-line pitches, keyed by billing cycle. */
const PLAN_PITCH = {
  monthly: 'Stay flexible, month to month.',
  annual: 'Commit for the year and pay less.',
};

/* The core entitlement list, identical on both plan cards so the two columns
   line up row for row. */
const CORE_FEATURES = [
  'Unlimited active projects',
  'AI 4-corner venue capture and blueprint import',
  'Heuristic constraint solver and AI Auto-Fix',
  'Crowd simulation',
  'RA 9514 report / PDF export',
];

const ANNUAL_EXTRAS = [
  '2 months free compared to monthly billing',
  'Priority compliance rule & template updates',
];

/* ── Shared tokens ─────────────────────────────────────────────
   Every step is rendered by this one component, but the header, stepper,
   summary, cards, buttons and motion are defined once here so the three steps
   cannot drift apart. Motion lives in index.css as --vf-dur / --vf-ease. */
const MOTION = 'transition-all duration-[var(--vf-dur)] ease-[var(--vf-ease)]';

const TITLE = 'text-[22px] font-bold leading-tight tracking-[-0.02em] text-venflo-blue';

/* Section headline, shared by both columns so their baselines match. */
const SECTION_TITLE = 'text-[15px] font-bold leading-none text-venflo-gray-900';
const SECTION_META = 'text-[12px] font-medium text-venflo-text-soft';

const LABEL = 'mb-1 block text-[11.5px] font-semibold text-venflo-gray-700';

const FIELD =
  'h-12 w-full rounded-xl border border-venflo-border bg-white px-3.5 text-[13px] text-venflo-text transition-[border-color,box-shadow] duration-[var(--vf-dur)] ease-[var(--vf-ease)] placeholder:text-venflo-gray-300 hover:border-venflo-blue/40 focus:border-venflo-blue focus:outline-none focus:ring-2 focus:ring-venflo-blue/25';

const BTN_BASE = `inline-flex items-center justify-center rounded-xl px-5 py-3 text-[12.5px] font-bold ${MOTION} disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2`;

const BTN_PRIMARY =
  `${BTN_BASE} bg-venflo-blue text-white shadow-[0_8px_20px_-10px_rgba(11,20,69,0.65)] hover:-translate-y-px hover:bg-venflo-blue-light hover:shadow-[0_14px_28px_-12px_rgba(11,20,69,0.6)] active:translate-y-0 focus-visible:ring-venflo-blue`;

const BTN_SECONDARY =
  `${BTN_BASE} border border-venflo-border bg-white text-venflo-text hover:-translate-y-px hover:border-venflo-blue/40 hover:bg-venflo-bg hover:shadow-[0_10px_22px_-16px_rgba(15,40,100,0.5)] active:translate-y-0 focus-visible:ring-venflo-blue`;

const BTN_DANGER =
  `${BTN_BASE} border border-[#F8C2C0] bg-[#FDECEC] text-[#B42318] hover:-translate-y-px hover:bg-[#FAD7D5] active:translate-y-0 focus-visible:ring-[#B42318]`;

/* Gold variant for actions that sit on the navy receipt panel. No shadow —
   the receipt is flat. */
const BTN_ACCENT =
  `${BTN_BASE} bg-venflo-accent text-venflo-blue-dark hover:-translate-y-px hover:bg-venflo-accent-light active:translate-y-0 focus-visible:ring-venflo-accent focus-visible:ring-offset-venflo-blue-dark`;

/* Greyed replacement for the Pay button while the form is not ready. */
const BTN_ACCENT_OFF =
  'inline-flex items-center justify-center rounded-xl bg-venflo-gray-200 px-5 py-3 text-[12.5px] font-bold text-venflo-gray-700 cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue focus-visible:ring-offset-2';

/* The dark receipt surface shared by the Order Summary and the selected plan
   card: a flat navy gradient, no gold glow and no drop shadow. */
const NAVY_GRADIENT =
  'linear-gradient(135deg, var(--color-venflo-blue) 0%, var(--color-venflo-blue-light) 52%, var(--color-venflo-blue-dark) 100%)';

function formatPeso(centavos) {
  const value = (Number(centavos) || 0) / 100;
  return `₱${value.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatShortDate(date) {
  if (!date || Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' });
}

/* The field carries a +63 prefix, so it stores the 10 national digits and only
   the display is grouped. The submitted value is still the raw digits. */
function normalizeMobile(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  const national = digits.startsWith('63') ? digits.slice(2) : digits;
  return national.replace(/^0/, '').slice(0, 10);
}

function formatMobileDisplay(value) {
  const d = String(value || '');
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)} ${d.slice(3)}`;
  return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
}

/* Guidance shows only when something is wrong — a green confirmation or a
   restatement of the placeholder is just noise under a short field. */
function FieldHint({ id, status, helper, error }) {
  if (status === 'error') {
    return <p id={id} className="mt-1.5 text-[11.5px] text-[#B42318]">{error}</p>;
  }
  if (status === 'ok' || !helper) return null;
  return <p id={id} className="mt-1.5 text-[11.5px] text-venflo-text-soft">{helper}</p>;
}

/* ── Stepper ──
   A wide, centred rail: solid success circles with a white check for where you
   have been, a filled navy circle with a soft halo for where you are, outlined
   and muted for what is ahead. Connectors take all the leftover width, so the
   rail spreads across the content instead of clustering, and the fill runs
   left to right by scaling a bar rather than by animating width. */
function CheckoutStepper({ steps, step, paidReceipt, onJump }) {
  return (
    <nav aria-label="Checkout steps" className="mx-auto w-full max-w-[880px]">
      <ol className="flex items-center">
        {steps.map((s, idx) => {
          const isCurrent = step === s.num;
          const isDone = step > s.num || (s.num === 3 && Boolean(paidReceipt));
          const canJump = !paidReceipt && s.num < step;
          return (
            <li
              key={s.num}
              className={`flex min-w-0 items-center ${idx < steps.length - 1 ? 'flex-1' : 'flex-none'}`}
            >
              <button
                type="button"
                disabled={!canJump}
                onClick={() => canJump && onJump(s.num)}
                aria-current={isCurrent ? 'step' : undefined}
                className={`flex shrink-0 items-center gap-2 rounded-full py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue focus-visible:ring-offset-2 ${
                  canJump ? 'cursor-pointer' : 'cursor-default'
                }`}
              >
                <span
                  className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-[12px] font-bold tabular-nums ${MOTION} ${
                    isCurrent
                      ? 'bg-venflo-blue text-white shadow-[0_0_0_4px_color-mix(in_srgb,var(--color-venflo-blue)_16%,transparent)]'
                      : isDone
                        ? 'bg-venflo-green text-white'
                        : 'border border-venflo-gray-300 bg-white text-venflo-text-soft'
                  }`}
                >
                  {isDone && !isCurrent ? (
                    <span className="vf-pop-in flex">
                      <IconCheck size={14} />
                    </span>
                  ) : (
                    s.num
                  )}
                </span>
                {/* Below sm only the active step keeps its label, so the rail
                    stays readable without wrapping. */}
                <span
                  className={`whitespace-nowrap text-[12.5px] font-semibold ${MOTION} ${
                    isCurrent ? 'inline' : 'hidden sm:inline'
                  } ${
                    isCurrent
                      ? 'text-venflo-blue'
                      : isDone
                        ? 'text-venflo-green'
                        : 'text-venflo-text-soft'
                  }`}
                >
                  {s.label}
                </span>
              </button>

              {idx < steps.length - 1 && (
                <span
                  aria-hidden="true"
                  className="relative mx-3 h-0.5 min-w-4 flex-1 overflow-hidden rounded-full bg-venflo-gray-300 sm:mx-4"
                >
                  <span
                    className={`absolute inset-0 origin-left rounded-full bg-venflo-green motion-reduce:transition-none ${MOTION} ${
                      isDone ? 'scale-x-100' : 'scale-x-0'
                    }`}
                  />
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/* ── Order Summary ──
   Steps 2 and 3. A dark receipt rather than another white content card: navy
   gradient, gold corner glow, a dashed tear line, and the total as the single
   dominant figure. On Step 2 it shows the price breakdown instead of the
   feature list; on Step 3 it keeps the plan recap. */
function OrderSummary({ plan, methodLabel, breakdown = false, monthlyCentavos = null, onChangePlan, paySlot }) {
  const isAnnual = plan?.billing_cycle === 'annual';
  const months = isAnnual ? 12 : 1;
  const unitCentavos = monthlyCentavos ?? plan?.amount_centavos ?? 0;
  const grossCentavos = unitCentavos * months;
  const discountCentavos = Math.max(0, grossCentavos - (plan?.amount_centavos ?? 0));
  const renewsOn = plan?.duration_days
    ? new Date(Date.now() + Number(plan.duration_days) * 86400000)
    : null;
  const renewsLabel = formatShortDate(renewsOn);

  return (
    <aside
      className="vf-fade-in relative isolate overflow-hidden rounded-[24px] p-6 text-white sm:p-7"
      style={{ backgroundImage: NAVY_GRADIENT }}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[16px] font-bold leading-none text-white">Order summary</h2>
        {onChangePlan && (
          <button
            type="button"
            onClick={onChangePlan}
            className="inline-flex flex-none items-center justify-center rounded-lg bg-venflo-accent px-3 py-1.5 text-[11.5px] font-bold text-venflo-blue-dark transition-colors duration-[var(--vf-dur)] ease-[var(--vf-ease)] hover:bg-venflo-accent-light focus:outline-none focus-visible:ring-2 focus-visible:ring-venflo-accent focus-visible:ring-offset-2 focus-visible:ring-offset-venflo-blue-dark"
          >
            Change plan
          </button>
        )}
      </div>

      <p className="mt-3 text-[14px] font-semibold text-white">{plan?.name}</p>
      <p className="mt-1 text-[11.5px] text-white/70">
        {isAnnual ? 'Billed once a year' : 'Billed monthly'}
        {renewsLabel ? ` · Renews ${renewsLabel}` : ''}
      </p>

      {/* The tear line — full width of the panel. */}
      <div aria-hidden="true" className="my-4 border-t border-dashed border-white/25" />

      {breakdown ? (
        <dl className="space-y-2 text-[12.5px]">
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-white/65">
              {months} {months === 1 ? 'month' : 'months'} &times; {formatPeso(unitCentavos)}
            </dt>
            <dd className="text-right font-semibold tabular-nums text-white">{formatPeso(grossCentavos)}</dd>
          </div>
          {discountCentavos > 0 && (
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-white/65">Discount</dt>
              <dd className="text-right font-semibold tabular-nums text-venflo-green-tint">
                &minus;{formatPeso(discountCentavos)}
              </dd>
            </div>
          )}
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-white/65">Payment method</dt>
            <dd className="text-right font-semibold text-white">{methodLabel}</dd>
          </div>
        </dl>
      ) : (
        <dl className="space-y-2 text-[13px]">
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-white/65">Plan</dt>
            <dd className="text-right font-bold text-white">{plan?.name}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-white/65">Cycle</dt>
            <dd className="text-right font-bold capitalize text-white">{plan?.billing_cycle}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-white/65">Method</dt>
            <dd className="text-right font-bold text-white">{methodLabel}</dd>
          </div>
        </dl>
      )}

      <div aria-hidden="true" className="mt-4 border-t border-white/15" />

      <div className="mt-4 flex items-baseline justify-between gap-3">
        <span className="text-[13px] font-semibold text-white/80">
          {breakdown ? 'Total due today' : 'Total Due'}
        </span>
        <span
          key={plan?.id}
          className="vf-fade-in text-[30px] font-extrabold leading-none tracking-tight text-venflo-accent tabular-nums"
        >
          {formatPeso(plan?.amount_centavos)}
        </span>
      </div>

      {paySlot}

      {!breakdown && (
        <>
          <div aria-hidden="true" className="mt-4 border-t border-white/15" />
          <ul className="mt-4 space-y-2.5 text-[12.5px] text-white/80">
            <li className="flex items-center gap-2.5">
              <IconCheck size={14} className="flex-shrink-0 text-venflo-green-tint" />
              <span>Unlimited active projects</span>
            </li>
            <li className="flex items-center gap-2.5">
              <IconCheck size={14} className="flex-shrink-0 text-venflo-green-tint" />
              <span>AI Capture, Solver &amp; Auto-Fix</span>
            </li>
            <li className="flex items-center gap-2.5">
              <IconCheck size={14} className="flex-shrink-0 text-venflo-green-tint" />
              <span>Crowd Simulation &amp; RA 9514 PDF</span>
            </li>
          </ul>
        </>
      )}
    </aside>
  );
}

export default function BillingCheckout() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { currentUser } = useSelector((state) => state.auth);

  const [plans, setPlans] = useState(FALLBACK_PLANS);
  const [methods, setMethods] = useState(FALLBACK_METHODS);
  const [sandbox, setSandbox] = useState(true);
  const [loading, setLoading] = useState(true);

  const [step, setStep] = useState(1); // 1: Plan, 2: Payment & Credentials, 3: Authorize / Paid
  const [selectedPlanId, setSelectedPlanId] = useState('premium_monthly');
  const [selectedMethod, setSelectedMethod] = useState('gcash');

  // Compact billing contact
  const [billingName, setBillingName] = useState('');
  const [billingEmail, setBillingEmail] = useState('');
  const [company, setCompany] = useState('');

  // Method-specific credentials
  const [cardHolder, setCardHolder] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [walletMobile, setWalletMobile] = useState('');
  const [walletName, setWalletName] = useState('');
  const [bankName, setBankName] = useState('BPI');
  const [bankAccountName, setBankAccountName] = useState('');
  const [bankAccountRef, setBankAccountRef] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [pendingSession, setPendingSession] = useState(null);
  const [paidReceipt, setPaidReceipt] = useState(null);
  const [failedResult, setFailedResult] = useState(null);
  const [banner, setBanner] = useState(null);

  useEffect(() => {
    if (!currentUser) return;
    const fullName = `${currentUser.User_FirstName || ''} ${currentUser.User_LastName || ''}`.trim();
    setBillingName((prev) => prev || fullName);
    setBillingEmail((prev) => prev || currentUser.User_Email || '');
    setCompany((prev) => prev || currentUser.User_Company || '');
    setCardHolder((prev) => prev || fullName);
    setWalletName((prev) => prev || fullName);
    setBankAccountName((prev) => prev || fullName);
  }, [currentUser]);

  const loadPlans = useCallback(async () => {
    setLoading(true);
    try {
      const planRes = await billingApi.getPlans();
      if (Array.isArray(planRes?.plans) && planRes.plans.length) setPlans(planRes.plans);
      if (Array.isArray(planRes?.payment_methods) && planRes.payment_methods.length) {
        setMethods(planRes.payment_methods);
      }
      setSandbox(Boolean(planRes?.sandbox ?? true));
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Unable to load plans.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPlans();
  }, [loadPlans]);

  const selectedPlan = useMemo(
    () => plans.find((p) => p.id === selectedPlanId) || plans[0],
    [plans, selectedPlanId]
  );

  /* Every figure on the plan cards is derived from the configured prices. */
  const monthlyCentavos = useMemo(
    () => plans.find((p) => p.billing_cycle === 'monthly')?.amount_centavos ?? null,
    [plans]
  );

  const methodInfo = METHOD_DISPLAY[selectedMethod] || { label: selectedMethod, tag: 'PY', bg: 'bg-[#F1F3F9] text-[#4E5A78]' };

  /* Display-only validation state for the helper lines. The form's own
     `required` attributes and submit path are untouched. */
  const profileFullName = `${currentUser?.User_FirstName || ''} ${currentUser?.User_LastName || ''}`.trim();
  const walletNameLocked = Boolean(profileFullName) && walletName === profileFullName;

  const cardDigits = cardNumber.replace(/\D/g, '');
  const cardHolderStatus = !cardHolder ? 'idle' : cardHolder.trim().length >= 2 ? 'ok' : 'error';
  const cardNumberStatus = !cardDigits ? 'idle' : cardDigits.length >= 15 ? 'ok' : 'error';
  const expiryMonth = Number(cardExpiry.slice(0, 2));
  const cardExpiryStatus = !cardExpiry
    ? 'idle'
    : /^\d{2}\/\d{2}$/.test(cardExpiry) && expiryMonth >= 1 && expiryMonth <= 12 ? 'ok' : 'error';
  const cardCvvStatus = !cardCvv ? 'idle' : /^\d{3,4}$/.test(cardCvv) ? 'ok' : 'error';
  const mobileStatus = !walletMobile
    ? 'idle'
    : walletMobile.length === 10 && walletMobile.startsWith('9') ? 'ok' : 'error';
  const walletNameStatus = !walletName.trim() ? 'idle' : walletName.trim().length >= 2 ? 'ok' : 'error';
  const bankNameStatus = !bankAccountName.trim() ? 'idle' : bankAccountName.trim().length >= 2 ? 'ok' : 'error';
  const bankRefStatus = !bankAccountRef.trim() ? 'idle' : bankAccountRef.trim().length >= 6 ? 'ok' : 'error';

  /* The card in the right column owns the Pay button, so the form has to know
     whether the fields it is asking for are actually filled in. */
  const canPay = selectedMethod === 'card'
    ? cardHolderStatus === 'ok' && cardNumberStatus === 'ok' && cardExpiryStatus === 'ok' && cardCvvStatus === 'ok'
    : selectedMethod === 'gcash' || selectedMethod === 'maya'
      ? mobileStatus === 'ok' && walletNameStatus === 'ok'
      : bankNameStatus === 'ok' && bankRefStatus === 'ok';

  const buildCredentialsPayload = () => {
    if (selectedMethod === 'card') {
      return {
        cardholder_name: cardHolder.trim(),
        card_number: cardNumber.replace(/\s+/g, ''),
        expiry: cardExpiry.trim(),
        cvv: cardCvv.trim(),
      };
    }
    if (selectedMethod === 'gcash' || selectedMethod === 'maya') {
      return {
        mobile_number: walletMobile.trim(),
        account_name: walletName.trim(),
      };
    }
    return {
      bank_name: bankName.trim(),
      account_name: bankAccountName.trim(),
      account_reference: bankAccountRef.trim(),
    };
  };

  const handleStartCheckout = async (e) => {
    e.preventDefault();
    if (!selectedPlan) return;
    setBanner(null);
    setPaidReceipt(null);
    setFailedResult(null);
    setSubmitting(true);
    try {
      const res = await billingApi.createCheckout({
        plan_id: selectedPlan.id,
        payment_method: selectedMethod,
        payment_credentials: buildCredentialsPayload(),
        billing_name: billingName.trim() || null,
        billing_email: billingEmail.trim() || null,
        company: company.trim() || null,
      });

      if (res.checkout_mode === 'redirect' && res.checkout_url) {
        window.location.assign(res.checkout_url);
        return;
      }

      setPendingSession(res);
      setStep(3);
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Could not initiate checkout.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmSandbox = async (outcome) => {
    const reference = pendingSession?.transaction?.Pay_Reference;
    if (!reference) return;
    setConfirming(true);
    setBanner(null);
    try {
      const res = await billingApi.confirmCheckout(reference, outcome);
      if (res?.tier) {
        dispatch(setUserTier(res.tier));
      }
      const paidPlan = pendingSession.plan || selectedPlan;
      const paidAmount = pendingSession.transaction?.Pay_AmountCentavos ?? paidPlan?.amount_centavos;
      const credentialDisplay =
        pendingSession.transaction?.Pay_Meta?.credential_summary?.display || methodInfo.label;

      if (outcome === 'paid') {
        setPendingSession(null);
        setPaidReceipt({
          reference,
          planName: paidPlan?.name || 'Premium',
          methodLabel: credentialDisplay,
          amountCentavos: paidAmount,
          detail: res?.detail || 'Payment confirmed. Premium is now active.',
        });
      } else if (outcome === 'failed') {
        setPendingSession(null);
        setFailedResult({
          reference,
          planName: paidPlan?.name || 'Premium',
          methodLabel: credentialDisplay,
          amountCentavos: paidAmount,
        });
      } else {
        setPendingSession(null);
        setStep(2);
        setBanner({ type: 'info', text: 'Checkout cancelled.' });
      }
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Unable to confirm payment.' });
    } finally {
      setConfirming(false);
    }
  };

  const steps = [
    { num: 1, label: 'Plan' },
    { num: 2, label: 'Payment' },
    { num: 3, label: paidReceipt ? 'Receipt' : failedResult ? 'Failed' : 'Confirm' },
  ];

  /* Step 1 sells the plan and wants the whole width; Steps 2 and 3 run as one
     two-column layout with the receipt panel at its own natural height. */
  const hasSummary = step !== 1;

  /* Remounting on this key is what replays the enter animation per step. */
  const stepKey = step === 3
    ? (paidReceipt ? 'paid' : failedResult ? 'failed' : 'authorize')
    : `step-${step}`;

  return (
    <div className="mx-auto w-full max-w-[1320px] space-y-6 pb-8">
      {/* ── Shared header ── */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className={TITLE}>Purchase Premium</h1>
          {sandbox && (
            <span className="inline-flex items-center rounded-full bg-venflo-accent-light px-2.5 py-1 text-[11px] font-semibold text-[#9A5B00] ring-1 ring-venflo-accent/30">
              Sandbox
            </span>
          )}
        </div>
        {step !== 2 && (
          <Link to="/planner/settings/billing" className={BTN_SECONDARY}>
            Back
          </Link>
        )}
      </div>

      {/* ── Shared stepper ── */}
      <CheckoutStepper steps={steps} step={step} paidReceipt={paidReceipt} onJump={setStep} />

      {banner && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-[12.5px] font-medium ${
            banner.type === 'error'
              ? 'border-[#F8C2C0] bg-[#FDECEC] text-[#B42318]'
              : 'border-venflo-blue/20 bg-venflo-navy-tint text-venflo-text'
          }`}
        >
          {banner.text}
        </div>
      )}

      <div
        className={
          hasSummary
            ? 'grid grid-cols-1 items-start gap-6 lg:grid-cols-[2fr_1fr]'
            : 'mx-auto w-full max-w-[880px]'
        }
      >
        {/* Both columns start at the same top edge, so the Order Summary card's
            top lines up with the section title row. */}
        <div key={stepKey} className="vf-step-in min-w-0">
          {/* ═══ STEP 1: CHOOSE BILLING CYCLE ═══ */}
          {step === 1 && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="choose-cycle-title" className={SECTION_TITLE}>Choose Billing Cycle</h2>
                <span className={SECTION_META}>Step 1 of 3</span>
              </div>

              <div
                role="radiogroup"
                aria-labelledby="choose-cycle-title"
                className="grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2"
              >
                {/* Free is shown as a plan option with its full details; it is not
                    a checkout target, so it is a plain card rather than a radio. */}
                <div className="relative flex h-full flex-col overflow-hidden rounded-[20px] border-2 border-venflo-border bg-white p-6 text-left">
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-[15px] font-bold text-venflo-gray-900">{FREE_PLAN.name}</span>
                    <span className="rounded-full bg-venflo-green-tint px-2.5 py-0.5 text-[10.5px] font-bold text-venflo-green ring-1 ring-venflo-green/20">
                      {FREE_PLAN.badge}
                    </span>
                  </div>
                  <p className="mt-1.5 min-h-[18px] text-[12px] text-venflo-text-soft">{FREE_PLAN.description}</p>
                  <div className="mt-4 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <span className="text-[32px] font-extrabold leading-none tracking-tight tabular-nums text-venflo-gray-900">
                      {formatPeso(0)}
                    </span>
                    <span className="text-[13px] text-venflo-text-soft">/ forever</span>
                  </div>
                  <div aria-hidden="true" className="mt-4 border-t border-venflo-border" />
                  <p className="mt-4 text-[10px] font-semibold uppercase tracking-[0.12em] text-venflo-text-soft">
                    What&rsquo;s included
                  </p>
                  <ul className="mt-2.5 space-y-2">
                    {FREE_PLAN.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2 text-[12px] leading-snug text-venflo-gray-700">
                        <IconCheck size={13} className="mt-0.5 flex-shrink-0 text-venflo-green" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-4 rounded-xl bg-venflo-bg p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-venflo-text-soft">Monthly limits</p>
                    <p className="mt-1.5 text-[11.5px] leading-snug text-venflo-text-soft">
                      No AI tokens or Premium quotas are included on Free — AI features are Premium-only.
                    </p>
                  </div>
                </div>

                {plans.map((plan) => {
                  const selected = plan.id === selectedPlanId;
                  const isAnnual = plan.billing_cycle === 'annual';
                  const perMonthCentavos = Math.round(
                    plan.amount_centavos / (isAnnual ? 12 : 1)
                  );
                  const savingCentavos =
                    isAnnual && monthlyCentavos != null
                      ? monthlyCentavos * 12 - plan.amount_centavos
                      : 0;

                  return (
                    <button
                      key={plan.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setSelectedPlanId(plan.id)}
                      className={`relative isolate flex h-full flex-col overflow-hidden rounded-[20px] border-2 p-6 text-left ${MOTION} focus:outline-none focus-visible:ring-2 focus-visible:ring-venflo-accent focus-visible:ring-offset-2 ${
                        selected
                          ? 'border-venflo-accent'
                          : 'border-venflo-border bg-white hover:-translate-y-0.5 hover:border-venflo-blue/40 hover:shadow-[0_16px_32px_-22px_rgba(15,40,100,0.55)]'
                      }`}
                    >
                      {/* Navy fill + gold glow fade in rather than swapping in. */}
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none absolute inset-0 ${MOTION} ${
                          selected ? 'opacity-100' : 'opacity-0'
                        }`}
                        style={{ backgroundImage: NAVY_GRADIENT }}
                      />

                      <div className="relative">
                        <div className="flex items-start justify-between gap-3">
                          <span
                            className={`text-[15px] font-bold ${MOTION} ${
                              selected ? 'text-white' : 'text-venflo-gray-900'
                            }`}
                          >
                            {plan.name}
                          </span>
                          <span className="flex flex-shrink-0 items-center gap-2">
                            {plan.badge && (
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${MOTION} ${
                                  selected
                                    ? 'bg-venflo-accent text-venflo-blue-dark'
                                    : 'bg-venflo-accent-light text-[#9A5B00]'
                                }`}
                              >
                                {plan.badge}
                              </span>
                            )}
                            <span
                              aria-hidden="true"
                              className={`flex h-5 w-5 items-center justify-center rounded-full border-2 ${MOTION} ${
                                selected
                                  ? 'border-venflo-accent bg-venflo-accent'
                                  : 'border-venflo-gray-300 bg-white'
                              }`}
                            >
                              <span
                                className={`h-2 w-2 rounded-full bg-white ${MOTION} ${
                                  selected ? 'scale-100 opacity-100' : 'scale-0 opacity-0'
                                }`}
                              />
                            </span>
                          </span>
                        </div>

                        <p
                          className={`mt-1.5 min-h-[18px] text-[12px] ${MOTION} ${
                            selected ? 'text-white/75' : 'text-venflo-text-soft'
                          }`}
                        >
                          {PLAN_PITCH[plan.billing_cycle] || ''}
                        </p>

                        <div className="mt-4 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                          <span
                            className={`text-[32px] font-extrabold leading-none tracking-tight tabular-nums ${MOTION} ${
                              selected ? 'text-white' : 'text-venflo-gray-900'
                            }`}
                          >
                            {formatPeso(plan.amount_centavos)}
                          </span>
                          <span className={`text-[13px] ${MOTION} ${selected ? 'text-white/70' : 'text-venflo-text-soft'}`}>
                            / {isAnnual ? 'year' : 'month'}
                          </span>
                        </div>

                        <p className={`mt-1 text-[12px] ${MOTION} ${selected ? 'text-white/70' : 'text-venflo-text-soft'}`}>
                          {isAnnual
                            ? `Billed once a year at ${formatPeso(plan.amount_centavos)}`
                            : 'Billed monthly'}
                        </p>

                        <div className="mt-3 flex min-h-[26px] flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-1 font-mono text-[10.5px] font-semibold tabular-nums ${MOTION} ${
                              selected
                                ? 'bg-white/15 text-white'
                                : 'bg-venflo-bg text-venflo-gray-700'
                            }`}
                          >
                            {formatPeso(perMonthCentavos)} / month
                          </span>
                          {isAnnual && savingCentavos > 0 && (
                            <span
                              className={`inline-flex items-center rounded-full px-2.5 py-1 font-mono text-[10.5px] font-bold tabular-nums ${MOTION} ${
                                selected
                                  ? 'bg-venflo-accent text-venflo-blue-dark'
                                  : 'bg-venflo-accent-light text-[#9A5B00]'
                              }`}
                            >
                              You save {formatPeso(savingCentavos)}
                            </span>
                          )}
                        </div>

                        <div
                          aria-hidden="true"
                          className={`mt-4 border-t ${MOTION} ${selected ? 'border-white/15' : 'border-venflo-border'}`}
                        />

                        <p
                          className={`mt-4 text-[10px] font-semibold uppercase tracking-[0.12em] ${MOTION} ${
                            selected ? 'text-white/60' : 'text-venflo-text-soft'
                          }`}
                        >
                          What&rsquo;s included
                        </p>
                        <ul className="mt-2.5 space-y-2">
                          {(Array.isArray(plan.features) && plan.features.length ? plan.features : CORE_FEATURES).map((feat) => (
                            <li
                              key={feat}
                              className={`flex items-start gap-2 text-[12px] leading-snug ${MOTION} ${
                                selected ? 'text-white/85' : 'text-venflo-gray-700'
                              }`}
                            >
                              <IconCheck
                                size={13}
                                className={`mt-0.5 flex-shrink-0 ${selected ? 'text-venflo-green-tint' : 'text-venflo-green'}`}
                              />
                              <span>{feat}</span>
                            </li>
                          ))}
                        </ul>

                        {plan.monthly_quotas && Object.keys(plan.monthly_quotas).length > 0 && (
                          <div className={`mt-4 rounded-xl p-3 ${MOTION} ${selected ? 'bg-white/10' : 'bg-venflo-bg'}`}>
                            <p
                              className={`text-[10px] font-semibold uppercase tracking-[0.12em] ${
                                selected ? 'text-white/60' : 'text-venflo-text-soft'
                              }`}
                            >
                              Monthly limits
                            </p>
                            <ul className="mt-2 space-y-1">
                              {Object.values(plan.monthly_quotas).map((q) => (
                                <li
                                  key={q.label}
                                  className={`flex items-baseline justify-between gap-2 text-[11.5px] ${
                                    selected ? 'text-white/85' : 'text-venflo-gray-700'
                                  }`}
                                >
                                  <span>{q.label}</span>
                                  <span className="font-semibold tabular-nums">
                                    {Number(q.limit).toLocaleString()} {q.unit}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => setStep(2)}
                  className={`${BTN_PRIMARY} px-7 py-3.5 text-[13.5px]`}
                >
                  Continue to Payment →
                </button>
              </div>
            </div>
          )}

          {/* ═══ STEP 2: PAYMENT DETAILS ═══ */}
          {step === 2 && (
            <form id="checkout-form" onSubmit={handleStartCheckout} className="rounded-[20px] border border-venflo-border bg-white">
              <div className="px-5 pt-4 sm:px-6">
                <h2 id="payment-details-title" className={SECTION_TITLE}>Payment details</h2>
                <p className="mt-1 text-[12px] text-venflo-text-soft">
                  Choose how you want to pay, then check the details below.
                </p>
              </div>

              {/* Payment method */}
              <div className="mt-4 border-t border-venflo-border px-5 pt-4 sm:px-6">
                <h3 className="text-[13px] font-bold text-venflo-gray-900">Payment method</h3>
                <div
                  role="radiogroup"
                  aria-labelledby="payment-details-title"
                  className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4"
                >
                  {methods.map((method) => {
                    const selected = method.id === selectedMethod;
                    const meta = METHOD_DISPLAY[method.id] || { label: method.label, tag: 'PY', bg: 'bg-[#F1F3F9] text-[#4E5A78]' };
                    const MethodIcon = METHOD_ICON[method.id] || IconLock;
                    return (
                      <button
                        key={method.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        aria-label={meta.label}
                        onClick={() => setSelectedMethod(method.id)}
                        className={`flex h-16 items-center gap-2.5 rounded-xl border-2 px-3 text-left ${MOTION} focus:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue focus-visible:ring-offset-2 ${
                          selected
                            ? 'border-venflo-blue bg-venflo-blue-tint/60 shadow-[0_10px_22px_-16px_rgba(15,40,100,0.55)]'
                            : 'border-venflo-border bg-white hover:-translate-y-0.5 hover:border-venflo-blue/40 hover:bg-venflo-bg hover:shadow-[0_10px_22px_-18px_rgba(15,40,100,0.45)]'
                        }`}
                      >
                        <span className={`inline-flex h-8 w-8 flex-none items-center justify-center rounded-lg ${meta.bg}`}>
                          <MethodIcon size={15} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[12px] font-bold leading-tight text-venflo-gray-900">
                            {meta.short || method.label}
                          </span>
                          <span className="mt-0.5 block text-[10px] leading-tight text-venflo-text-soft">
                            {METHOD_HINT[method.id] || ''}
                          </span>
                        </span>
                        <span
                          aria-hidden="true"
                          className={`flex h-4 w-4 flex-none items-center justify-center rounded-full border-2 ${MOTION} ${
                            selected ? 'border-venflo-blue bg-venflo-blue' : 'border-venflo-gray-300 bg-white'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full bg-white ${MOTION} ${
                              selected ? 'scale-100 opacity-100' : 'scale-0 opacity-0'
                            }`}
                          />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Fields */}
              <div className="mt-4 border-t border-venflo-border px-5 pt-4 sm:px-6">
                {selectedMethod === 'card' && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                    <div className="sm:col-span-6">
                      <label htmlFor="card-holder" className={LABEL}>
                        Cardholder Name
                      </label>
                      <input
                        id="card-holder"
                        type="text"
                        required
                        value={cardHolder}
                        onChange={(e) => setCardHolder(e.target.value)}
                        aria-describedby="card-holder-hint"
                        aria-invalid={cardHolderStatus === 'error'}
                        className={FIELD}
                        placeholder="Alex Reyes"
                      />
                      <FieldHint
                        id="card-holder-hint"
                        status={cardHolderStatus}
                        helper="As printed on the card."
                        error="Enter the name printed on the card."
                      />
                    </div>
                    <div className="sm:col-span-6">
                      <label htmlFor="card-number" className={LABEL}>
                        Card Number
                      </label>
                      <input
                        id="card-number"
                        type="text"
                        inputMode="numeric"
                        required
                        maxLength={23}
                        value={cardNumber}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/\D/g, '').slice(0, 19);
                          setCardNumber(digits.replace(/(.{4})/g, '$1 ').trim());
                        }}
                        aria-describedby="card-number-hint"
                        aria-invalid={cardNumberStatus === 'error'}
                        className={`${FIELD} font-mono`}
                        placeholder="4242 4242 4242 4242"
                      />
                      <FieldHint
                        id="card-number-hint"
                        status={cardNumberStatus}
                        helper={null}
                        error="That card number looks incomplete."
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label htmlFor="card-expiry" className={LABEL}>
                        Expiry (MM/YY)
                      </label>
                      <input
                        id="card-expiry"
                        type="text"
                        inputMode="numeric"
                        required
                        maxLength={5}
                        value={cardExpiry}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
                          setCardExpiry(digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits);
                        }}
                        aria-describedby="card-expiry-hint"
                        aria-invalid={cardExpiryStatus === 'error'}
                        className={`${FIELD} font-mono`}
                        placeholder="12/28"
                      />
                      <FieldHint
                        id="card-expiry-hint"
                        status={cardExpiryStatus}
                        helper={null}
                        error="Use MM/YY with a month from 01 to 12."
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label htmlFor="card-cvv" className={LABEL}>
                        CVV
                      </label>
                      <input
                        id="card-cvv"
                        type="password"
                        inputMode="numeric"
                        required
                        maxLength={4}
                        value={cardCvv}
                        onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        aria-describedby="card-cvv-hint"
                        aria-invalid={cardCvvStatus === 'error'}
                        className={`${FIELD} font-mono`}
                        placeholder="123"
                      />
                      <FieldHint
                        id="card-cvv-hint"
                        status={cardCvvStatus}
                        helper={null}
                        error="CVV must be 3 or 4 digits."
                      />
                    </div>
                  </div>
                )}

                {(selectedMethod === 'gcash' || selectedMethod === 'maya') && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                    <div className="sm:col-span-6">
                      <label htmlFor="wallet-mobile" className={LABEL}>
                        Mobile number
                      </label>
                      <div
                        className={`flex h-12 w-full overflow-hidden rounded-xl border bg-white transition-colors duration-[var(--vf-dur)] ease-[var(--vf-ease)] focus-within:ring-2 focus-within:ring-venflo-blue/25 ${
                          mobileStatus === 'ok'
                            ? 'border-venflo-green'
                            : mobileStatus === 'error'
                              ? 'border-[#B42318]'
                              : 'border-venflo-border'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="flex flex-none items-center border-r border-venflo-border px-3 text-[13px] font-semibold text-venflo-text-soft"
                        >
                          +63
                        </span>
                        <input
                          id="wallet-mobile"
                          type="tel"
                          required
                          value={formatMobileDisplay(walletMobile)}
                          onChange={(e) => setWalletMobile(normalizeMobile(e.target.value))}
                          aria-describedby="wallet-mobile-hint"
                          aria-invalid={mobileStatus === 'error'}
                          className="h-full w-full min-w-0 border-0 bg-transparent px-3 text-[13px] text-venflo-text placeholder:text-venflo-gray-300 focus:outline-none"
                          placeholder="917 123 4567"
                        />
                      </div>
                      <FieldHint
                        id="wallet-mobile-hint"
                        status={mobileStatus}
                        helper={null}
                        error="Enter a 10-digit mobile number starting with 9, for example 917 123 4567."
                      />
                    </div>
                    <div className="sm:col-span-6">
                      <label htmlFor="wallet-name" className={LABEL}>
                        Account name
                      </label>
                      <input
                        id="wallet-name"
                        type="text"
                        required
                        value={walletName}
                        onChange={(e) => setWalletName(e.target.value)}
                        readOnly={walletNameLocked}
                        aria-readonly={walletNameLocked || undefined}
                        aria-describedby="wallet-name-hint"
                        aria-invalid={walletNameStatus === 'error'}
                        className={`${FIELD} ${walletNameLocked ? 'cursor-not-allowed bg-venflo-bg text-venflo-text-soft' : ''}`}
                        placeholder="Alex Reyes"
                      />
                      <FieldHint
                        id="wallet-name-hint"
                        status={walletNameStatus}
                        helper={`Must match the name on your ${methodInfo.label} account.`}
                        error="Enter the name on the wallet account."
                      />
                    </div>
                  </div>
                )}

                {selectedMethod === 'bank_transfer' && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                    <div className="sm:col-span-6">
                      <label htmlFor="bank-name" className={LABEL}>
                        Bank
                      </label>
                      <select
                        id="bank-name"
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                        className={FIELD}
                      >
                        <option value="BPI">BPI</option>
                        <option value="UnionBank">UnionBank</option>
                        <option value="BDO">BDO</option>
                        <option value="Metrobank">Metrobank</option>
                        <option value="RCBC">RCBC</option>
                        <option value="InstaPay / PESONet">InstaPay / PESONet</option>
                      </select>
                    </div>
                    <div className="sm:col-span-6">
                      <label htmlFor="bank-account-name" className={LABEL}>
                        Account Holder
                      </label>
                      <input
                        id="bank-account-name"
                        type="text"
                        required
                        value={bankAccountName}
                        onChange={(e) => setBankAccountName(e.target.value)}
                        aria-describedby="bank-account-name-hint"
                        aria-invalid={bankNameStatus === 'error'}
                        className={FIELD}
                        placeholder="Alex Reyes"
                      />
                      <FieldHint
                        id="bank-account-name-hint"
                        status={bankNameStatus}
                        helper="As registered with your bank."
                        error="Enter the account holder's full name."
                      />
                    </div>
                    <div className="sm:col-span-6">
                      <label htmlFor="bank-account-ref" className={LABEL}>
                        Account / Reference Number
                      </label>
                      <input
                        id="bank-account-ref"
                        type="text"
                        required
                        value={bankAccountRef}
                        onChange={(e) => setBankAccountRef(e.target.value)}
                        aria-describedby="bank-account-ref-hint"
                        aria-invalid={bankRefStatus === 'error'}
                        className={`${FIELD} font-mono`}
                        placeholder="1234-5678-9012"
                      />
                      <FieldHint
                        id="bank-account-ref-hint"
                        status={bankRefStatus}
                        helper={null}
                        error="That reference looks too short."
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Billing details — always visible, one address each. */}
              <div className="mt-4 border-t border-venflo-border px-5 pb-5 pt-4 sm:px-6">
                <h3 className="text-[13px] font-bold text-venflo-gray-900">Billing details</h3>
                <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label htmlFor="billing-name" className={LABEL}>
                      Full name
                    </label>
                    <input
                      id="billing-name"
                      type="text"
                      value={billingName}
                      onChange={(e) => setBillingName(e.target.value)}
                      className={FIELD}
                      placeholder="Full Name"
                    />
                  </div>
                  <div>
                    <label htmlFor="billing-email" className={LABEL}>
                      Email for receipt
                    </label>
                    <input
                      id="billing-email"
                      type="email"
                      value={billingEmail}
                      onChange={(e) => setBillingEmail(e.target.value)}
                      className={FIELD}
                      placeholder="Receipt Email"
                    />
                  </div>
                  <div>
                    <label htmlFor="billing-company" className={LABEL}>
                      Company (optional)
                    </label>
                    <input
                      id="billing-company"
                      type="text"
                      value={company}
                      onChange={(e) => setCompany(e.target.value)}
                      className={FIELD}
                      placeholder="Company (optional)"
                    />
                  </div>
                </div>
              </div>
            </form>
          )}

          {/* ═══ STEP 3A: SANDBOX AUTHORIZATION ═══ */}
          {step === 3 && pendingSession && !paidReceipt && !failedResult && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className={SECTION_TITLE}>Authorize Payment</h2>
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-venflo-bg px-2.5 py-1.5 font-mono text-[11px] text-venflo-gray-700">
                  <IconDocument size={12} className="text-venflo-text-soft" />
                  {pendingSession.transaction?.Pay_Reference}
                </span>
              </div>

              <div className="rounded-[20px] border border-venflo-border bg-white px-6 py-7 sm:px-8 sm:py-8">
                <dl className="space-y-5 text-[13px]">
                  <div className="flex items-center justify-between gap-4">
                    <dt className="flex min-w-0 items-center gap-3 text-venflo-text-soft">
                      <span className="flex h-9 w-9 flex-none items-center justify-center rounded-xl bg-venflo-navy-tint text-venflo-blue">
                        <IconAward size={16} />
                      </span>
                      Plan
                    </dt>
                    <dd className="text-right text-[14px] font-semibold text-venflo-gray-900">
                      {pendingSession.plan?.name}
                    </dd>
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <dt className="flex min-w-0 items-center gap-3 text-venflo-text-soft">
                      <span
                        className={`flex h-9 w-9 flex-none items-center justify-center rounded-xl text-[10px] font-extrabold ${methodInfo.bg}`}
                      >
                        {methodInfo.tag}
                      </span>
                      Method
                    </dt>
                    <dd className="text-right text-[14px] font-semibold text-venflo-gray-900">
                      {pendingSession.transaction?.Pay_Meta?.credential_summary?.display || methodInfo.label}
                    </dd>
                  </div>
                </dl>

                <div className="mt-6 border-t border-venflo-border pt-6">
                  <div className="flex items-center justify-between gap-4">
                    <span className="flex min-w-0 items-center gap-3 text-[13px] text-venflo-text-soft">
                      <span className="flex h-9 w-9 flex-none items-center justify-center rounded-xl bg-venflo-bg text-venflo-text-soft">
                        <IconDocument size={16} />
                      </span>
                      Amount
                    </span>
                    <span className="text-[18px] font-semibold tabular-nums text-venflo-gray-900">
                      {formatPeso(pendingSession.transaction?.Pay_AmountCentavos)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <button
                  type="button"
                  disabled={confirming}
                  onClick={() => handleConfirmSandbox('paid')}
                  className={`w-full py-3.5 text-[13px] ${BTN_PRIMARY}`}
                >
                  <IconCheck size={16} className="mr-2" />
                  {confirming ? 'Processing…' : 'Simulate Successful Payment'}
                </button>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={confirming}
                    onClick={() => handleConfirmSandbox('failed')}
                    className={`py-3.5 ${BTN_DANGER}`}
                  >
                    <IconWarning size={15} className="mr-2" />
                    Simulate Failure
                  </button>
                  <button
                    type="button"
                    disabled={confirming}
                    onClick={() => handleConfirmSandbox('cancelled')}
                    className={`py-3.5 ${BTN_SECONDARY}`}
                  >
                    <IconX size={15} className="mr-2" />
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ═══ STEP 3B: PAID ═══ */}
          {step === 3 && paidReceipt && (
            <div aria-live="polite" className="flex flex-col items-start gap-4">
              <PaymentSuccessAlert
                label="Payment Paid!"
                ariaLabel="Payment successful — view billing overview"
                onClick={() => navigate('/planner/settings/billing')}
              />
              <div>
                <h2 className="text-[17px] font-bold text-[#0E7A45]">{paidReceipt.detail}</h2>
                <p className="mt-1 text-[13px] text-venflo-text-soft">
                  Ref <span className="font-mono font-semibold text-venflo-gray-900">{paidReceipt.reference}</span> ·{' '}
                  {paidReceipt.planName} ({formatPeso(paidReceipt.amountCentavos)}) via {paidReceipt.methodLabel}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <Link to="/planner/settings/billing" className={BTN_PRIMARY}>
                  View Billing &amp; History
                </Link>
                <Link to="/planner/dashboard" className={BTN_SECONDARY}>
                  Go to Dashboard
                </Link>
              </div>
            </div>
          )}

          {/* ═══ STEP 3C: FAILED ═══ */}
          {step === 3 && failedResult && (
            <div aria-live="polite" className="flex flex-col items-start gap-4">
              <PaymentSuccessAlert
                variant="failed"
                label="Payment Failed"
                onClick={() => {
                  setFailedResult(null);
                  setStep(2);
                }}
              />
              <div>
                <h2 className="text-[17px] font-bold text-[#B42318]">
                  Payment could not be completed
                </h2>
                <p className="mt-1 text-[13px] text-venflo-text-soft">
                  Try again or use a different payment method. (Ref{' '}
                  <span className="font-mono font-semibold text-venflo-gray-900">{failedResult.reference}</span> ·{' '}
                  {failedResult.methodLabel})
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setFailedResult(null);
                    setStep(2);
                  }}
                  className={BTN_PRIMARY}
                >
                  Try Again
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextMethod = methods.find((m) => m.id !== selectedMethod)?.id || 'gcash';
                    setSelectedMethod(nextMethod);
                    setFailedResult(null);
                    setStep(2);
                  }}
                  className={BTN_SECONDARY}
                >
                  Use Different Method
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Order Summary — Steps 2 and 3 only, at its own natural height. */}
        {hasSummary && (
          <div key={`summary-${step}`} className="min-w-0 lg:sticky lg:top-6">
            <OrderSummary
              plan={selectedPlan}
              methodLabel={methodInfo.label}
              breakdown={step === 2}
              monthlyCentavos={monthlyCentavos}
              onChangePlan={step === 2 ? () => setStep(1) : undefined}
              paySlot={
                step === 2 ? (
                  <>
                    <button
                      type="submit"
                      form="checkout-form"
                      disabled={!canPay || submitting || loading}
                      className={`mt-4 w-full ${!canPay ? BTN_ACCENT_OFF : BTN_ACCENT}`}
                    >
                      {submitting ? 'Creating Checkout…' : `Pay ${formatPeso(selectedPlan?.amount_centavos)}`}
                    </button>
                    <p className="mt-2 text-center text-[11px] leading-snug text-white/65">
                      Secure payment.{sandbox ? ' Sandbox mode: no real charge.' : ''}
                    </p>
                  </>
                ) : null
              }
            />
          </div>
        )}
      </div>
    </div>
  );
}
