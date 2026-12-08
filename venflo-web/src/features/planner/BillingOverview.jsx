import { useCallback, useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import { billingApi } from '../../api/endpoints';
import { setUserTier } from '../../store/authSlice';
import TablePagination, { pageSlice } from '../../components/TablePagination';
import { IconCheck, IconDocument } from '../../components/icons/Icons';

const HISTORY_PAGE_SIZE = 5;

const STATUS_STYLE = {
  paid: 'bg-[#E6F8EF] text-[#0E7A45] border-[#B6EBD0]',
  pending: 'bg-[#FFF7E6] text-[#9A5B00] border-[#F6D58E]',
  failed: 'bg-[#FDECEC] text-[#B42318] border-[#F8C2C0]',
  cancelled: 'bg-[#F1F3F9] text-[#4E5A78] border-[#DCE1EE]',
};

/* Card vocabulary shared by every panel on this page, so the hero, the two
   middle cards and the history all sit on the same rounding and shadow. */
const CARD = 'rounded-[20px] border border-venflo-border bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,40,100,0.05),0_10px_28px_-20px_rgba(15,40,100,0.20)]';

/* A value that reads as "nothing here" is muted, so an empty field never looks
   like a filled one. */
const EMPTY_VALUES = new Set(['—', 'None on file', 'Not specified']);
const isEmptyValue = (value) => EMPTY_VALUES.has(String(value ?? '').trim());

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

/* One label/value pair. Labels stay quiet on the left; the value is what the
   planner came to read, so it carries the weight and sits right. */
function ValueRow({ label, value, strong = true }) {
  const muted = isEmptyValue(value);
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3.5">
      <dt className="text-[12.5px] text-venflo-text-soft">{label}</dt>
      <dd
        className={`text-right text-[13px] break-words ${
          muted ? 'text-venflo-text-soft' : strong ? 'font-semibold text-venflo-gray-900' : 'font-medium text-venflo-gray-900'
        }`}
      >
        {value}
      </dd>
    </div>
  );
}

/* "Unlocked" is a state, not a word — it reads as a badge. */
function UnlockedPill() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E6F8EF] px-2.5 py-[3px] text-[11px] font-bold text-[#0E7A45] ring-1 ring-[#B6EBD0]">
      <IconCheck size={12} />
      Unlocked
    </span>
  );
}

export default function BillingOverview() {
  const dispatch = useDispatch();
  const { currentUser } = useSelector((state) => state.auth);
  const projects = useSelector((state) => state.projects?.projects || []);

  const [sandbox, setSandbox] = useState(true);
  const [subscription, setSubscription] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [usage, setUsage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const [banner, setBanner] = useState(null);
  const [historyPage, setHistoryPage] = useState(1);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await billingApi.getStatus();
      setSandbox(Boolean(res?.sandbox ?? true));
      setSubscription(res?.subscription || null);
      setTransactions(Array.isArray(res?.transactions) ? res.transactions : []);
      setUsage(res?.usage || null);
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
  const historyPageCount = Math.max(1, Math.ceil(transactions.length / HISTORY_PAGE_SIZE));
  const historySafePage = Math.min(historyPage, historyPageCount);
  const pagedTransactions = pageSlice(transactions, historySafePage, HISTORY_PAGE_SIZE);
  const latestPaidTx = transactions.find((t) => t.Pay_Status === 'paid') || transactions[0];
  const billingName =
    latestPaidTx?.Pay_Meta?.billing_name ||
    `${currentUser?.User_FirstName || ''} ${currentUser?.User_LastName || ''}`.trim() ||
    '—';
  const billingEmail = latestPaidTx?.Pay_Meta?.billing_email || currentUser?.User_Email || '—';
  const billingCompany = latestPaidTx?.Pay_Meta?.company || currentUser?.User_Company || 'Not specified';

  /* The plan line is one string today. It is split for presentation only —
     name in display type, the bracketed price set beside it in the accent —
     without a character being added, dropped, or reordered. */
  const planLine = isPremium
    ? subscription?.Sub_Plan === 'premium_annual'
      ? 'Premium Annual (₱4,790 / year)'
      : 'Premium Monthly (₱499 / month)'
    : 'Free Tier (₱0 / forever)';
  const priceStart = planLine.lastIndexOf(' (');
  const planName = priceStart > 0 ? planLine.slice(0, priceStart) : planLine;
  const planPrice = priceStart > 0 ? planLine.slice(priceStart + 1) : '';

  /* The hero borrows the Account settings plan card's gradient, and the glow in
     its top corner follows the plan: green for free, gold for premium. */
  const accentGlow = isPremium
    ? 'color-mix(in srgb, var(--color-venflo-accent) 16%, transparent)'
    : 'color-mix(in srgb, var(--color-venflo-green) 12%, transparent)';

  return (
    <div className="mx-auto w-full max-w-[1320px] space-y-6 pb-10">
      {/* ── Header ── */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[26px] font-bold leading-tight tracking-[-0.02em] text-venflo-blue">
              Billing &amp; Plan
            </h1>
            {sandbox && (
              <span className="inline-flex items-center rounded-full bg-venflo-accent-light px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#9A5B00] ring-1 ring-venflo-accent/40">
                Sandbox Mode
              </span>
            )}
          </div>
          <p className="mt-2 max-w-[66ch] text-[13px] leading-relaxed text-venflo-gray-700">
            View your current subscription status, billing account details, and payment history.
          </p>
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

      {/* ── Current plan: the hero. Same treatment as the plan card on
          Account settings, so the two pages read as one product. ── */}
      <section
        className="relative isolate overflow-hidden rounded-[24px] px-5 py-6 text-white sm:px-8 sm:py-8"
        style={{
          backgroundImage: `radial-gradient(120% 120% at 100% 0%, ${accentGlow} 0%, transparent 55%), linear-gradient(135deg, var(--color-venflo-blue) 0%, var(--color-venflo-blue-light) 45%, var(--color-venflo-blue-dark) 100%)`,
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

        <div className="relative flex flex-col gap-6 min-[900px]:flex-row min-[900px]:items-start min-[900px]:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-white/60">
                Current Plan Status
              </span>
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-[3px] text-[10.5px] font-bold uppercase tracking-[0.08em] ring-1 ${
                  isPremium
                    ? 'bg-venflo-green/20 text-venflo-green-tint ring-venflo-green/40'
                    : 'bg-white/10 text-white/80 ring-white/20'
                }`}
              >
                {isPremium ? 'Premium Active' : 'Free Plan'}
              </span>
              {subscription?.Sub_CancelAtPeriodEnd && (
                <span className="inline-flex items-center rounded-full bg-venflo-accent/20 px-2.5 py-[3px] text-[10.5px] font-semibold text-venflo-accent-light ring-1 ring-venflo-accent/40">
                  Cancels at period end
                </span>
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 className="text-[28px] font-bold leading-none tracking-[-0.02em] text-white sm:text-[32px]">
                {planName}
              </h2>
              {planPrice && (
                <span className={`text-[14px] font-semibold ${isPremium ? 'text-venflo-accent' : 'text-white/70'}`}>
                  {planPrice}
                </span>
              )}
            </div>

            <p className="mt-3 max-w-[62ch] text-[13px] leading-relaxed text-white/75">
              {loading
                ? 'Checking subscription status…'
                : isPremium && subscription
                  ? `Billing period: ${formatDate(subscription.Sub_CurrentPeriodStart)} – ${formatDate(subscription.Sub_CurrentPeriodEnd)}.`
                  : isPremium
                    ? 'Premium features are enabled on this account.'
                    : `Using ${activeProjects} of 2 active project slots. Upgrade to unlock unlimited projects, AI capture, simulation, and PDF exports.`}
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            {isFree ? (
              <Link
                to="/planner/settings/billing/checkout"
                className="inline-flex w-full items-center justify-center rounded-full bg-white px-5 py-2.5 text-[12.5px] font-bold text-venflo-blue shadow-[0_8px_20px_-8px_rgba(11,20,69,0.55)] transition-colors hover:bg-white/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-venflo-blue-dark min-[480px]:w-auto"
              >
                Upgrade to Premium
              </Link>
            ) : (
              <>
                <Link
                  to="/planner/settings/billing/checkout"
                  className="inline-flex w-full items-center justify-center rounded-full bg-white px-5 py-2.5 text-[12.5px] font-bold text-venflo-blue shadow-[0_8px_20px_-8px_rgba(11,20,69,0.55)] transition-colors hover:bg-white/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-venflo-blue-dark min-[480px]:w-auto"
                >
                  Change Plan
                </Link>
                {subscription && !subscription.Sub_CancelAtPeriodEnd && (
                  <button
                    type="button"
                    onClick={handleCancelRenewal}
                    disabled={cancelling}
                    className="inline-flex w-full items-center justify-center px-2 py-1 text-[11.5px] font-semibold text-white/70 underline underline-offset-2 transition-colors hover:text-white disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-venflo-blue-dark min-[480px]:w-auto"
                  >
                    {cancelling ? 'Updating…' : 'Cancel Renewal'}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </section>

      {/* ── Billing account and entitlements, side by side and equal height.
          They stack until 900px so the rows never squeeze. ── */}
      <div className="grid grid-cols-1 items-stretch gap-6 min-[900px]:grid-cols-2">
        <section className={`${CARD} flex flex-col`}>
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-[15px] font-bold text-venflo-gray-900">Billing Account</h2>
            <Link
              to="/planner/settings/account"
              className="rounded text-[12px] font-semibold text-venflo-blue underline decoration-venflo-blue/40 underline-offset-2 transition-colors hover:decoration-venflo-blue focus:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue focus-visible:ring-offset-2"
            >
              Edit Profile
            </Link>
          </div>
          <dl className="mt-4 flex-1 divide-y divide-venflo-border text-[13px]">
            <ValueRow label="Account Holder" value={billingName} />
            <ValueRow label="Receipt Email" value={billingEmail} strong={false} />
            <ValueRow label="Company / Organization" value={billingCompany} strong={false} />
            <ValueRow
              label="Last Payment Method"
              value={
                latestPaidTx
                  ? latestPaidTx.Pay_Meta?.credential_summary?.display || latestPaidTx.Pay_Method.toUpperCase()
                  : 'None on file'
              }
              strong={false}
            />
          </dl>
        </section>

        <section className={`${CARD} flex flex-col`}>
          <h2 className="text-[15px] font-bold text-venflo-gray-900">Plan Entitlements &amp; Gateway</h2>
          <ul className="mt-4 flex-1 divide-y divide-venflo-border text-[13px]">
            <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-3.5">
              <span className="text-[12.5px] text-venflo-text-soft">Active Projects</span>
              <span className="text-right text-[13px] font-semibold text-venflo-gray-900">
                {isPremium ? 'Unlimited' : `${activeProjects} / 2 max`}
              </span>
            </li>
            <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-3.5">
              <span className="text-[12.5px] text-venflo-text-soft">AI Venue Capture &amp; Auto-Fix</span>
              {isPremium ? (
                <UnlockedPill />
              ) : (
                <span className="text-right text-[13px] text-venflo-text-soft">Premium only</span>
              )}
            </li>
            <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-3.5">
              <span className="text-[12.5px] text-venflo-text-soft">Crowd Simulation &amp; BFP PDF Export</span>
              {isPremium ? (
                <UnlockedPill />
              ) : (
                <span className="text-right text-[13px] text-venflo-text-soft">Premium only</span>
              )}
            </li>
            <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-3.5">
              <span className="text-[12.5px] text-venflo-text-soft">Payment Gateway</span>
              <span className="text-right text-[13px] font-semibold text-venflo-gray-900">
                {sandbox ? 'Sandbox Preview (PayMongo/Stripe ready)' : 'Live'}
              </span>
            </li>
          </ul>
        </section>
      </div>

      {/* ── Monthly Usage & Quotas (Premium) ── */}
      {isPremium && usage?.items?.length > 0 && (
        <section className={CARD}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-bold text-venflo-gray-900">Monthly Usage &amp; Quotas</h2>
              <p className="mt-0.5 text-[12px] text-venflo-text-soft">
                Limits reset on the 1st of each calendar month (Asia/Manila). Unused quotas do not roll over.
              </p>
            </div>
            <span className="inline-flex items-center rounded-full bg-venflo-blue-tint px-3 py-1 text-[11px] font-semibold text-venflo-blue">
              Resets {usage.reset_label}
            </span>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {usage.items.map((item) => {
              const pct = item.limit > 0 ? Math.min(100, Math.round((item.used / item.limit) * 100)) : 0;
              const isNearLimit = pct >= 85;
              const isAtLimit = item.used >= item.limit;
              return (
                <div
                  key={item.key}
                  className="rounded-xl border border-venflo-border bg-venflo-gray-50/70 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2 text-[12.5px]">
                    <span className="font-semibold text-venflo-gray-900">{item.label}</span>
                    <span className="font-['IBM_Plex_Mono'] text-[11px] text-venflo-text-soft tabular-nums">
                      {item.used.toLocaleString()} / {item.limit.toLocaleString()}
                    </span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-venflo-gray-200">
                    <div
                      className={`h-full rounded-full transition-all ${
                        isAtLimit
                          ? 'bg-venflo-red'
                          : isNearLimit
                            ? 'bg-venflo-accent'
                            : 'bg-venflo-blue'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] text-venflo-text-soft">
                    {(item.remaining ?? Math.max(0, (Number(item.limit) || 0) - (Number(item.used) || 0))).toLocaleString()} {item.unit || ''} remaining
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ── Payment history ── */}
      <section className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[15px] font-bold text-venflo-gray-900">Payment History</h2>
          <span className="inline-flex items-center rounded-full bg-venflo-gray-100 px-2.5 py-[3px] text-[11px] font-semibold tabular-nums text-venflo-gray-700">
            {transactions.length} {transactions.length === 1 ? 'record' : 'records'}
          </span>
        </div>

        {transactions.length === 0 ? (
          <div className="mt-4 flex flex-col items-center rounded-[16px] border border-dashed border-venflo-gray-300 bg-venflo-bg px-6 py-10 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-venflo-navy-tint text-venflo-blue">
              <IconDocument size={22} />
            </span>
            <p className="mt-3 text-[13px] text-venflo-text-soft">No payment transactions yet.</p>
            {isFree && (
              <Link
                to="/planner/settings/billing/checkout"
                className="mt-4 inline-flex items-center justify-center rounded-lg bg-venflo-blue px-4 py-2 text-[12.5px] font-bold text-white transition-colors hover:bg-venflo-blue-light focus:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue focus-visible:ring-offset-2"
              >
                Purchase Premium
              </Link>
            )}
          </div>
        ) : (
          <div className="mt-4 overflow-hidden rounded-[14px] border border-venflo-border">
            <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-[12.5px]">
              <thead>
                <tr className="bg-venflo-bg text-[10.5px] font-bold uppercase tracking-[0.1em] text-venflo-text-soft">
                  <th className="px-4 py-3 font-bold">Reference</th>
                  <th className="px-4 py-3 font-bold">Date</th>
                  <th className="px-4 py-3 font-bold">Plan</th>
                  <th className="px-4 py-3 font-bold">Method</th>
                  <th className="px-4 py-3 font-bold">Amount</th>
                  <th className="px-4 py-3 font-bold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-venflo-border">
                {pagedTransactions.map((tx) => (
                  <tr key={tx.Pay_ID || tx.Pay_Reference} className="transition-colors hover:bg-venflo-bg/70">
                    <td className="px-4 py-3.5 font-mono text-[12px] text-venflo-gray-900">
                      {tx.Pay_Reference}
                    </td>
                    <td className="px-4 py-3.5 text-venflo-text-soft">
                      {formatDate(tx.Pay_PaidAt || tx.Pay_CreatedAt)}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-venflo-gray-900">
                      {tx.Pay_Plan === 'premium_annual' ? 'Premium Annual' : 'Premium Monthly'}
                    </td>
                    <td className="px-4 py-3.5 uppercase text-venflo-text-soft">{tx.Pay_Method}</td>
                    <td className="px-4 py-3.5 font-semibold text-venflo-gray-900">
                      {formatPeso(tx.Pay_AmountCentavos)}
                    </td>
                    <td className="px-4 py-3.5">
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
            <TablePagination
              page={historySafePage}
              total={transactions.length}
              pageSize={HISTORY_PAGE_SIZE}
              onPageChange={setHistoryPage}
            />
          </div>
        )}
      </section>
    </div>
  );
}
