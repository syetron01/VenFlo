import { useCallback, useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import { billingApi } from '../../api/endpoints';
import { setUserTier } from '../../store/authSlice';

const STATUS_STYLE = {
  paid: 'bg-[#E6F8EF] text-[#0E7A45] border-[#B6EBD0]',
  pending: 'bg-[#FFF7E6] text-[#9A5B00] border-[#F6D58E]',
  failed: 'bg-[#FDECEC] text-[#B42318] border-[#F8C2C0]',
  cancelled: 'bg-[#F1F3F9] text-[#4E5A78] border-[#DCE1EE]',
};

function formatPeso(centavos) {
  const value = (Number(centavos) || 0) / 100;
  return `₱${value.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' });
}

export default function BillingOverview() {
  const dispatch = useDispatch();
  const { currentUser } = useSelector((state) => state.auth);
  const projects = useSelector((state) => state.projects?.projects || []);

  const [sandbox, setSandbox] = useState(true);
  const [subscription, setSubscription] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const [banner, setBanner] = useState(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await billingApi.getStatus();
      setSandbox(Boolean(res?.sandbox ?? true));
      setSubscription(res?.subscription || null);
      setTransactions(Array.isArray(res?.transactions) ? res.transactions : []);
      if (res?.tier) {
        dispatch(setUserTier(res.tier));
      }
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Unable to load billing status.' });
    } finally {
      setLoading(false);
    }
  }, [dispatch]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handleCancelRenewal = async () => {
    setCancelling(true);
    setBanner(null);
    try {
      const res = await billingApi.cancelSubscription(false);
      if (res?.tier) dispatch(setUserTier(res.tier));
      setBanner({ type: 'info', text: res?.detail || 'Subscription renewal cancelled.' });
      await loadStatus();
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Could not cancel subscription.' });
    } finally {
      setCancelling(false);
    }
  };

  const isPremium = currentUser?.User_Tier === 'premium';
  const isFree = !isPremium;
  const activeProjects = projects.filter((p) => p.Proj_Status !== 'archived').length;
  const latestPaidTx = transactions.find((t) => t.Pay_Status === 'paid') || transactions[0];
  const billingName =
    latestPaidTx?.Pay_Meta?.billing_name ||
    `${currentUser?.User_FirstName || ''} ${currentUser?.User_LastName || ''}`.trim() ||
    '—';
  const billingEmail = latestPaidTx?.Pay_Meta?.billing_email || currentUser?.User_Email || '—';
  const billingCompany = latestPaidTx?.Pay_Meta?.company || currentUser?.User_Company || 'Not specified';

  return (
    <div className="mx-auto w-full max-w-[1320px] space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-[22px] font-bold tracking-[-0.02em] text-venflo-text">
              Billing &amp; Plan
            </h1>
            {sandbox && (
              <span className="rounded-full border border-[#F6D58E] bg-[#FFF7E6] px-2.5 py-0.5 text-[11px] font-semibold text-[#9A5B00]">
                Sandbox Mode
              </span>
            )}
          </div>
          <p className="mt-1 text-[13px] text-venflo-text-soft">
            View your current subscription status, billing account details, and payment history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/planner/settings/account"
            className="rounded-lg border border-venflo-border bg-white px-3.5 py-2 text-[12.5px] font-semibold text-venflo-text transition-colors hover:bg-[#F7F8FC]"
          >
            Account Settings
          </Link>
          <Link
            to="/planner/settings/billing/checkout"
            className="rounded-lg bg-venflo-accent px-4 py-2 text-[12.5px] font-bold text-venflo-blue-dark shadow-sm transition-colors hover:bg-venflo-accent-light"
          >
            {isFree ? 'Upgrade to Premium' : 'Change / Renew Plan'}
          </Link>
        </div>
      </div>

      {banner && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-[13px] font-medium ${
            banner.type === 'error'
              ? 'border-[#F8C2C0] bg-[#FDECEC] text-[#B42318]'
              : 'border-venflo-blue/20 bg-venflo-navy-tint text-venflo-text'
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* Current Subscription Status Card */}
      <section className="rounded-2xl border border-venflo-border bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-[12px] font-semibold uppercase tracking-wider text-venflo-text-soft">
                Current Plan Status
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  isPremium ? 'bg-[#E6F8EF] text-[#0E7A45]' : 'bg-[#F1F3F9] text-[#4E5A78]'
                }`}
              >
                {isPremium ? 'Premium Active' : 'Free Plan'}
              </span>
              {subscription?.Sub_CancelAtPeriodEnd && (
                <span className="rounded-full bg-[#FFF7E6] px-2.5 py-0.5 text-[11px] font-semibold text-[#9A5B00]">
                  Cancels at period end
                </span>
              )}
            </div>

            <h2 className="text-[18px] font-bold text-venflo-text">
              {isPremium
                ? subscription?.Sub_Plan === 'premium_annual'
                  ? 'Premium Annual (₱4,790 / year)'
                  : 'Premium Monthly (₱499 / month)'
                : 'Free Tier (₱0 / forever)'}
            </h2>

            <p className="text-[13px] text-venflo-text-soft">
              {loading
                ? 'Checking subscription status…'
                : isPremium && subscription
                  ? `Billing period: ${formatDate(subscription.Sub_CurrentPeriodStart)} – ${formatDate(subscription.Sub_CurrentPeriodEnd)}.`
                  : isPremium
                    ? 'Premium features are enabled on this account.'
                    : `Using ${activeProjects} of 2 active project slots. Upgrade to unlock unlimited projects, AI capture, simulation, and PDF exports.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isFree ? (
              <Link
                to="/planner/settings/billing/checkout"
                className="rounded-xl bg-venflo-accent px-5 py-2.5 text-[13px] font-bold text-venflo-blue-dark shadow-sm transition-colors hover:bg-venflo-accent-light"
              >
                Upgrade to Premium
              </Link>
            ) : (
              subscription &&
              !subscription.Sub_CancelAtPeriodEnd && (
                <button
                  type="button"
                  onClick={handleCancelRenewal}
                  disabled={cancelling}
                  className="rounded-xl border border-venflo-border px-4 py-2 text-[12.5px] font-semibold text-venflo-text transition-colors hover:bg-[#F7F8FC] disabled:opacity-50"
                >
                  {cancelling ? 'Updating…' : 'Cancel Renewal'}
                </button>
              )
            )}
          </div>
        </div>
      </section>

      {/* Billing Account & Plan Entitlements */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {/* Billing Account */}
        <section className="rounded-2xl border border-venflo-border bg-white p-5 sm:p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-bold text-venflo-text">Billing Account</h2>
            <Link
              to="/planner/settings/account"
              className="text-[12px] font-semibold text-venflo-blue hover:underline"
            >
              Edit Profile
            </Link>
          </div>
          <dl className="mt-4 space-y-3 text-[13px]">
            <div className="flex items-center justify-between gap-4 border-b border-venflo-border pb-2.5">
              <dt className="text-venflo-text-soft">Account Holder</dt>
              <dd className="font-semibold text-venflo-text">{billingName}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 border-b border-venflo-border pb-2.5">
              <dt className="text-venflo-text-soft">Receipt Email</dt>
              <dd className="font-medium text-venflo-text">{billingEmail}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 border-b border-venflo-border pb-2.5">
              <dt className="text-venflo-text-soft">Company / Organization</dt>
              <dd className="font-medium text-venflo-text">{billingCompany}</dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-venflo-text-soft">Last Payment Method</dt>
              <dd className="font-medium text-venflo-text">
                {latestPaidTx
                  ? latestPaidTx.Pay_Meta?.credential_summary?.display || latestPaidTx.Pay_Method.toUpperCase()
                  : 'None on file'}
              </dd>
            </div>
          </dl>
        </section>

        {/* Entitlements & Others */}
        <section className="rounded-2xl border border-venflo-border bg-white p-5 sm:p-6">
          <h2 className="text-[15px] font-bold text-venflo-text">Plan Entitlements &amp; Gateway</h2>
          <ul className="mt-4 space-y-2.5 text-[13px]">
            <li className="flex items-center justify-between border-b border-venflo-border pb-2">
              <span className="text-venflo-text-soft">Active Projects</span>
              <span className="font-semibold text-venflo-text">
                {isPremium ? 'Unlimited' : `${activeProjects} / 2 max`}
              </span>
            </li>
            <li className="flex items-center justify-between border-b border-venflo-border pb-2">
              <span className="text-venflo-text-soft">AI Venue Capture &amp; Auto-Fix</span>
              <span className={`font-semibold ${isPremium ? 'text-[#0E7A45]' : 'text-venflo-text-soft'}`}>
                {isPremium ? 'Unlocked' : 'Premium only'}
              </span>
            </li>
            <li className="flex items-center justify-between border-b border-venflo-border pb-2">
              <span className="text-venflo-text-soft">Crowd Simulation &amp; BFP PDF Export</span>
              <span className={`font-semibold ${isPremium ? 'text-[#0E7A45]' : 'text-venflo-text-soft'}`}>
                {isPremium ? 'Unlocked' : 'Premium only'}
              </span>
            </li>
            <li className="flex items-center justify-between">
              <span className="text-venflo-text-soft">Payment Gateway</span>
              <span className="font-medium text-venflo-text">
                {sandbox ? 'Sandbox Preview (PayMongo/Stripe ready)' : 'Live'}
              </span>
            </li>
          </ul>
        </section>
      </div>

      {/* Payment History */}
      <section className="rounded-2xl border border-venflo-border bg-white p-5 sm:p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-bold text-venflo-text">Payment History</h2>
          <span className="text-[12px] text-venflo-text-soft">
            {transactions.length} {transactions.length === 1 ? 'record' : 'records'}
          </span>
        </div>
        {transactions.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-venflo-border bg-[#FAFBFD] p-6 text-center">
            <p className="text-[13px] text-venflo-text-soft">No payment transactions yet.</p>
            {isFree && (
              <Link
                to="/planner/settings/billing/checkout"
                className="mt-3 inline-block rounded-lg bg-venflo-accent px-4 py-2 text-[12.5px] font-bold text-venflo-blue-dark hover:bg-venflo-accent-light"
              >
                Purchase Premium
              </Link>
            )}
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-[12.5px]">
              <thead>
                <tr className="border-b border-venflo-border text-[11px] font-semibold uppercase tracking-wider text-venflo-text-soft">
                  <th className="py-2.5 pr-4">Reference</th>
                  <th className="py-2.5 pr-4">Date</th>
                  <th className="py-2.5 pr-4">Plan</th>
                  <th className="py-2.5 pr-4">Method</th>
                  <th className="py-2.5 pr-4">Amount</th>
                  <th className="py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-venflo-border">
                {transactions.map((tx) => (
                  <tr key={tx.Pay_ID || tx.Pay_Reference}>
                    <td className="py-3 pr-4 font-mono text-[12px] text-venflo-text">
                      {tx.Pay_Reference}
                    </td>
                    <td className="py-3 pr-4 text-venflo-text-soft">
                      {formatDate(tx.Pay_PaidAt || tx.Pay_CreatedAt)}
                    </td>
                    <td className="py-3 pr-4 font-medium text-venflo-text">
                      {tx.Pay_Plan === 'premium_annual' ? 'Premium Annual' : 'Premium Monthly'}
                    </td>
                    <td className="py-3 pr-4 uppercase text-venflo-text-soft">{tx.Pay_Method}</td>
                    <td className="py-3 pr-4 font-semibold text-venflo-text">
                      {formatPeso(tx.Pay_AmountCentavos)}
                    </td>
                    <td className="py-3">
                      <span
                        className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                          STATUS_STYLE[tx.Pay_Status] || STATUS_STYLE.cancelled
                        }`}
                      >
                        {tx.Pay_Status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
