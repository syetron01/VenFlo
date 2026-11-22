import { useCallback, useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import { billingApi } from '../../api/endpoints';
import { setUserTier } from '../../store/authSlice';
import PaymentSuccessAlert from '../../components/PaymentSuccessAlert';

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
    features: ['Unlimited projects', 'AI Capture & Auto-Fix', 'Simulation & PDF export'],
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
    features: ['Everything in Monthly', '2 months free', 'Priority updates'],
  },
];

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

function formatPeso(centavos) {
  const value = (Number(centavos) || 0) / 100;
  return `₱${value.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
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
  const [showBillingExtra, setShowBillingExtra] = useState(false);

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

  const methodInfo = METHOD_DISPLAY[selectedMethod] || { label: selectedMethod, tag: 'PY', bg: 'bg-[#F1F3F9] text-[#4E5A78]' };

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

  const fieldClass =
    'w-full rounded-lg border border-venflo-border bg-white px-3 py-2 text-[13px] text-venflo-text focus:border-venflo-blue focus:outline-none';

  const steps = [
    { num: 1, label: 'Plan' },
    { num: 2, label: 'Payment' },
    { num: 3, label: paidReceipt ? 'Receipt' : failedResult ? 'Failed' : 'Confirm' },
  ];

  return (
    <div className="mx-auto w-full max-w-[1320px] space-y-6 pb-8">
      {/* Compact Header + Stepper */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <h1 className="text-[24px] font-bold tracking-[-0.02em] text-venflo-text">
            Purchase Premium
          </h1>
          {sandbox && (
            <span className="rounded-full border border-[#F6D58E] bg-[#FFF7E6] px-2.5 py-0.5 text-[11px] font-semibold text-[#9A5B00]">
              Sandbox
            </span>
          )}
        </div>

        <div className="flex items-center gap-3">
          {/* Compact Stepper */}
          <nav aria-label="Checkout steps" className="hidden items-center gap-1.5 sm:flex">
            {steps.map((s, idx) => {
              const isCurrent = step === s.num;
              const isDone = step > s.num || (s.num === 3 && Boolean(paidReceipt));
              const canJump = !paidReceipt && s.num < step;
              return (
                <div key={s.num} className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!canJump}
                    onClick={() => canJump && setStep(s.num)}
                    className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold transition-colors ${
                      isCurrent
                        ? 'bg-venflo-blue text-white'
                        : isDone
                          ? 'bg-[#E6F8EF] text-[#0E7A45] hover:bg-[#D4F3E3]'
                          : 'bg-[#F1F3F9] text-venflo-text-soft'
                    }`}
                  >
                    <span>{isDone && !isCurrent ? '✓' : s.num}</span>
                    <span>{s.label}</span>
                  </button>
                  {idx < steps.length - 1 && <span className="text-venflo-gray-300">›</span>}
                </div>
              );
            })}
          </nav>

          <Link
            to="/planner/settings/billing"
            className="rounded-lg border border-venflo-border bg-white px-3 py-1.5 text-[12px] font-semibold text-venflo-text transition-colors hover:bg-[#F7F8FC]"
          >
            Back
          </Link>
        </div>
      </div>

      {banner && (
        <div
          role="status"
          className={`rounded-xl border px-3.5 py-2.5 text-[12.5px] font-medium ${
            banner.type === 'error'
              ? 'border-[#F8C2C0] bg-[#FDECEC] text-[#B42318]'
              : 'border-venflo-blue/20 bg-venflo-navy-tint text-venflo-text'
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* Main 2-Column Viewport Grid */}
      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-[1.6fr_1fr]">
        {/* Left Panel: Single Active Step */}
        <div className="flex min-h-[430px] flex-col justify-between rounded-2xl border border-venflo-border bg-white p-6 sm:p-8">
          {/* STEP 1: PLAN */}
          {step === 1 && (
            <div className="flex h-full flex-col justify-between space-y-6">
              <div>
                <div className="flex items-center justify-between">
                  <h2 className="text-[17px] font-bold text-venflo-text">Choose Billing Cycle</h2>
                  <span className="text-[12.5px] font-medium text-venflo-text-soft">Step 1 of 3</span>
                </div>

                <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {plans.map((plan) => {
                    const selected = plan.id === selectedPlanId;
                    return (
                      <button
                        key={plan.id}
                        type="button"
                        onClick={() => setSelectedPlanId(plan.id)}
                        aria-pressed={selected}
                        className={`flex flex-col justify-between rounded-2xl border p-6 text-left transition-all ${
                          selected
                            ? 'border-venflo-blue bg-venflo-navy-tint ring-2 ring-venflo-blue/20'
                            : 'border-venflo-border bg-white hover:border-venflo-blue/40'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[16px] font-bold text-venflo-text">{plan.name}</span>
                            {plan.badge && (
                              <span className="rounded-full bg-venflo-accent px-2.5 py-0.5 text-[10.5px] font-bold text-venflo-blue-dark">
                                {plan.badge}
                              </span>
                            )}
                          </div>
                          <div className="mt-3 flex items-baseline gap-1.5">
                            <span className="text-[28px] font-extrabold tracking-tight text-venflo-text">
                              {formatPeso(plan.amount_centavos)}
                            </span>
                            <span className="text-[13px] text-venflo-text-soft">
                              / {plan.billing_cycle === 'annual' ? 'year' : 'month'}
                            </span>
                          </div>
                        </div>

                        {plan.features?.length > 0 && (
                          <ul className="mt-5 space-y-2 border-t border-venflo-border/70 pt-4">
                            {plan.features.slice(0, 3).map((feat) => (
                              <li key={feat} className="flex items-center gap-2 text-[12.5px] text-venflo-text-soft">
                                <span className="text-venflo-green">✓</span>
                                <span>{feat}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => setStep(2)}
                  className="rounded-xl bg-venflo-blue px-6 py-3 text-[13.5px] font-bold text-white transition-colors hover:bg-venflo-blue-light disabled:opacity-60"
                >
                  Continue to Payment →
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: PAYMENT METHOD + CREDENTIALS */}
          {step === 2 && (
            <form onSubmit={handleStartCheckout} className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-bold text-venflo-text">Payment Details</h2>
                <span className="text-[12px] text-venflo-text-soft">Step 2 of 3</span>
              </div>

              {/* Compact 4-Method Pill Row */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {methods.map((method) => {
                  const selected = method.id === selectedMethod;
                  const meta = METHOD_DISPLAY[method.id] || { label: method.label, tag: 'PY', bg: 'bg-[#F1F3F9] text-[#4E5A78]' };
                  return (
                    <button
                      key={method.id}
                      type="button"
                      onClick={() => setSelectedMethod(method.id)}
                      aria-pressed={selected}
                      aria-label={meta.label}
                      className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left transition-all ${
                        selected
                          ? 'border-venflo-blue bg-venflo-navy-tint ring-2 ring-venflo-blue/20'
                          : 'border-venflo-border bg-white hover:border-venflo-blue/40'
                      }`}
                    >
                      <span className={`inline-flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md text-[10px] font-extrabold ${meta.bg}`}>
                        {meta.tag}
                      </span>
                      <span className="truncate text-[12.5px] font-bold text-venflo-text">
                        {meta.short || method.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Dynamic Credentials */}
              {selectedMethod === 'card' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label htmlFor="card-holder" className="mb-1 block text-[11.5px] font-semibold text-venflo-gray-700">
                      Cardholder Name
                    </label>
                    <input
                      id="card-holder"
                      type="text"
                      required
                      value={cardHolder}
                      onChange={(e) => setCardHolder(e.target.value)}
                      className={fieldClass}
                      placeholder="Alex Reyes"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="card-number" className="mb-1 block text-[11.5px] font-semibold text-venflo-gray-700">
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
                      className={`${fieldClass} font-mono`}
                      placeholder="4242 4242 4242 4242"
                    />
                  </div>
                  <div>
                    <label htmlFor="card-expiry" className="mb-1 block text-[11.5px] font-semibold text-venflo-gray-700">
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
                      className={`${fieldClass} font-mono`}
                      placeholder="12/28"
                    />
                  </div>
                  <div>
                    <label htmlFor="card-cvv" className="mb-1 block text-[11.5px] font-semibold text-venflo-gray-700">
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
                      className={`${fieldClass} font-mono`}
                      placeholder="123"
                    />
                  </div>
                </div>
              )}

              {(selectedMethod === 'gcash' || selectedMethod === 'maya') && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="wallet-mobile" className="mb-1 block text-[11.5px] font-semibold text-venflo-gray-700">
                      {methodInfo.label} Number
                    </label>
                    <input
                      id="wallet-mobile"
                      type="tel"
                      required
                      value={walletMobile}
                      onChange={(e) => setWalletMobile(e.target.value)}
                      className={`${fieldClass} font-mono`}
                      placeholder="09171234567"
                    />
                  </div>
                  <div>
                    <label htmlFor="wallet-name" className="mb-1 block text-[11.5px] font-semibold text-venflo-gray-700">
                      Account Name
                    </label>
                    <input
                      id="wallet-name"
                      type="text"
                      required
                      value={walletName}
                      onChange={(e) => setWalletName(e.target.value)}
                      className={fieldClass}
                      placeholder="Alex Reyes"
                    />
                  </div>
                </div>
              )}

              {selectedMethod === 'bank_transfer' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="bank-name" className="mb-1 block text-[11.5px] font-semibold text-venflo-gray-700">
                      Bank
                    </label>
                    <select
                      id="bank-name"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      className={fieldClass}
                    >
                      <option value="BPI">BPI</option>
                      <option value="UnionBank">UnionBank</option>
                      <option value="BDO">BDO</option>
                      <option value="Metrobank">Metrobank</option>
                      <option value="RCBC">RCBC</option>
                      <option value="InstaPay / PESONet">InstaPay / PESONet</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="bank-account-name" className="mb-1 block text-[11.5px] font-semibold text-venflo-gray-700">
                      Account Holder
                    </label>
                    <input
                      id="bank-account-name"
                      type="text"
                      required
                      value={bankAccountName}
                      onChange={(e) => setBankAccountName(e.target.value)}
                      className={fieldClass}
                      placeholder="Alex Reyes"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="bank-account-ref" className="mb-1 block text-[11.5px] font-semibold text-venflo-gray-700">
                      Account / Reference Number
                    </label>
                    <input
                      id="bank-account-ref"
                      type="text"
                      required
                      value={bankAccountRef}
                      onChange={(e) => setBankAccountRef(e.target.value)}
                      className={`${fieldClass} font-mono`}
                      placeholder="1234-5678-9012"
                    />
                  </div>
                </div>
              )}

              {/* Compact Receipt Contact */}
              <div className="border-t border-venflo-border pt-3">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="text-venflo-text-soft">
                    Receipt to <strong className="text-venflo-text">{billingEmail || 'your email'}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowBillingExtra((v) => !v)}
                    className="font-semibold text-venflo-blue hover:underline"
                  >
                    {showBillingExtra ? 'Hide' : 'Edit billing info'}
                  </button>
                </div>

                {showBillingExtra && (
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <input
                      type="text"
                      aria-label="Billing Full Name"
                      value={billingName}
                      onChange={(e) => setBillingName(e.target.value)}
                      className={fieldClass}
                      placeholder="Full Name"
                    />
                    <input
                      type="email"
                      aria-label="Receipt Email"
                      value={billingEmail}
                      onChange={(e) => setBillingEmail(e.target.value)}
                      className={fieldClass}
                      placeholder="Receipt Email"
                    />
                    <input
                      type="text"
                      aria-label="Company"
                      value={company}
                      onChange={(e) => setCompany(e.target.value)}
                      className={fieldClass}
                      placeholder="Company (optional)"
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="rounded-xl border border-venflo-border px-4 py-2 text-[12.5px] font-semibold text-venflo-text hover:bg-[#F7F8FC]"
                >
                  ← Back
                </button>
                <button
                  type="submit"
                  disabled={submitting || loading}
                  className="rounded-xl bg-venflo-accent px-5 py-2.5 text-[13px] font-bold text-venflo-blue-dark shadow-sm transition-colors hover:bg-venflo-accent-light disabled:opacity-60"
                >
                  {submitting ? 'Creating Checkout…' : `Proceed to Payment (${formatPeso(selectedPlan?.amount_centavos)})`}
                </button>
              </div>
            </form>
          )}

          {/* STEP 3A: SANDBOX AUTHORIZATION */}
          {step === 3 && pendingSession && !paidReceipt && !failedResult && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-bold text-venflo-text">Authorize Payment</h2>
                <span className="font-mono text-[11.5px] text-venflo-text-soft">
                  {pendingSession.transaction?.Pay_Reference}
                </span>
              </div>

              <div className="rounded-xl border border-venflo-border bg-[#F7F8FC] p-4 text-[13px]">
                <div className="flex justify-between">
                  <span className="text-venflo-text-soft">Plan</span>
                  <span className="font-semibold text-venflo-text">{pendingSession.plan?.name}</span>
                </div>
                <div className="mt-2 flex justify-between">
                  <span className="text-venflo-text-soft">Method</span>
                  <span className="font-semibold text-venflo-text">
                    {pendingSession.transaction?.Pay_Meta?.credential_summary?.display || methodInfo.label}
                  </span>
                </div>
                <div className="mt-2 flex justify-between border-t border-venflo-border pt-2">
                  <span className="font-semibold text-venflo-text">Amount</span>
                  <span className="text-[15px] font-extrabold text-venflo-text">
                    {formatPeso(pendingSession.transaction?.Pay_AmountCentavos)}
                  </span>
                </div>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={confirming}
                  onClick={() => handleConfirmSandbox('paid')}
                  className="w-full rounded-xl bg-venflo-blue px-4 py-2.5 text-[13px] font-bold text-white transition-colors hover:bg-venflo-blue-light disabled:opacity-60"
                >
                  {confirming ? 'Processing…' : 'Simulate Successful Payment'}
                </button>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={confirming}
                    onClick={() => handleConfirmSandbox('failed')}
                    className="rounded-xl border border-[#F8C2C0] bg-[#FDECEC] px-3 py-2 text-[12.5px] font-semibold text-[#B42318] hover:bg-[#FAD7D5] disabled:opacity-60"
                  >
                    Simulate Failure
                  </button>
                  <button
                    type="button"
                    disabled={confirming}
                    onClick={() => handleConfirmSandbox('cancelled')}
                    className="rounded-xl border border-venflo-border bg-white px-3 py-2 text-[12.5px] font-semibold text-venflo-text hover:bg-[#F7F8FC] disabled:opacity-60"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3B: PAID SUCCESS RECEIPT WITH UIVERSE ANIMATED CARD */}
          {step === 3 && paidReceipt && (
            <div aria-live="polite" className="flex flex-col items-start gap-4 py-1">
              <PaymentSuccessAlert
                label="Payment Paid!"
                ariaLabel="Payment successful — view billing overview"
                onClick={() => navigate('/planner/settings/billing')}
              />
              <div>
                <h2 className="text-[17px] font-bold text-[#0E7A45]">{paidReceipt.detail}</h2>
                <p className="mt-1 text-[13px] text-venflo-text-soft">
                  Ref <span className="font-mono font-semibold text-venflo-text">{paidReceipt.reference}</span> ·{' '}
                  {paidReceipt.planName} ({formatPeso(paidReceipt.amountCentavos)}) via {paidReceipt.methodLabel}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <Link
                  to="/planner/settings/billing"
                  className="rounded-xl bg-venflo-blue px-4 py-2 text-[12.5px] font-bold text-white hover:bg-venflo-blue-light"
                >
                  View Billing &amp; History
                </Link>
                <Link
                  to="/planner/dashboard"
                  className="rounded-xl border border-venflo-border bg-white px-4 py-2 text-[12.5px] font-semibold text-venflo-text hover:bg-[#F7F8FC]"
                >
                  Go to Dashboard
                </Link>
              </div>
            </div>
          )}

          {/* STEP 3C: FAILED PAYMENT WITH ANIMATED ALERT */}
          {step === 3 && failedResult && (
            <div aria-live="polite" className="flex flex-col items-start gap-4 py-1">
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
                  <span className="font-mono font-semibold text-venflo-text">{failedResult.reference}</span> ·{' '}
                  {failedResult.methodLabel})
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setFailedResult(null);
                    setStep(2);
                  }}
                  className="rounded-xl bg-venflo-blue px-5 py-2.5 text-[12.5px] font-bold text-white hover:bg-venflo-blue-light"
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
                  className="rounded-xl border border-venflo-border bg-white px-4 py-2.5 text-[12.5px] font-semibold text-venflo-text hover:bg-[#F7F8FC]"
                >
                  Use Different Method
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Panel: Compact Order Summary */}
        <aside className="flex flex-col justify-between rounded-2xl border border-venflo-border bg-white p-6 sm:p-8">
          <div>
            <h2 className="text-[17px] font-bold text-venflo-text">Order Summary</h2>
            <div className="mt-5 space-y-3.5 border-b border-venflo-border pb-5 text-[13.5px]">
              <div className="flex items-center justify-between">
                <span className="text-venflo-text-soft">Plan</span>
                <span className="font-semibold text-venflo-text">{selectedPlan?.name}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-venflo-text-soft">Cycle</span>
                <span className="capitalize text-venflo-text">{selectedPlan?.billing_cycle}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-venflo-text-soft">Method</span>
                <span className="font-medium text-venflo-text">{methodInfo.label}</span>
              </div>
            </div>

            <div className="mt-5 flex items-baseline justify-between">
              <span className="text-[14px] font-semibold text-venflo-text">Total Due</span>
              <span className="text-[26px] font-extrabold tracking-tight text-venflo-text">
                {formatPeso(selectedPlan?.amount_centavos)}
              </span>
            </div>
          </div>

          <ul className="mt-6 space-y-2.5 border-t border-venflo-border pt-5 text-[13px] text-venflo-text-soft">
            <li className="flex items-center gap-2.5">
              <span className="text-venflo-green">✓</span>
              <span>Unlimited active projects</span>
            </li>
            <li className="flex items-center gap-2.5">
              <span className="text-venflo-green">✓</span>
              <span>AI Capture, Solver &amp; Auto-Fix</span>
            </li>
            <li className="flex items-center gap-2.5">
              <span className="text-venflo-green">✓</span>
              <span>Crowd Simulation &amp; RA 9514 PDF</span>
            </li>
          </ul>
        </aside>
      </div>
    </div>
  );
}
