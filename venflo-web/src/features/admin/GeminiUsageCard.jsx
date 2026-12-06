import { useState } from 'react';
import { formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';

const CARD_SHADOW = '0 1px 2px rgba(15,40,100,0.04), 0 8px 24px rgba(15,40,100,0.04)';

const FEATURE_LABELS = {
  assistant: 'Assistant',
  capture: 'Venue Capture',
  blueprint: 'Blueprint',
};

function formatCount(value) {
  return Number(value || 0).toLocaleString();
}

function formatCompactTokens(value) {
  const num = Number(value || 0);
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`;
  if (num >= 10_000) return `${(num / 1_000).toFixed(1)}k`;
  return num.toLocaleString();
}

function IconSpark({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2L12 3z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconCalendar({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="5" width="18" height="16" rx="2.5" stroke="currentColor" strokeWidth="1.7" />
      <path d="M3 10h18M8 3v4M16 3v4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function IconGauge({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4.5 16.5a8.5 8.5 0 1115 0"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path d="M12 13l4-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="12" cy="13" r="1.5" fill="currentColor" />
    </svg>
  );
}

function StatusBadge({ usage }) {
  if (!usage) return null;
  if (!usage.configured) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-venflo-gray-100 px-2.5 py-0.5 text-[11px] font-semibold text-venflo-gray-700">
        <span className="h-1.5 w-1.5 rounded-full bg-current" />
        No API Key
      </span>
    );
  }
  if (usage.rateLimitedRecently) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-venflo-red-tint px-2.5 py-0.5 text-[11px] font-semibold text-venflo-red">
        <span className="h-1.5 w-1.5 rounded-full bg-current" />
        Quota Reached (429)
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-venflo-green-tint px-2.5 py-0.5 text-[11px] font-semibold text-venflo-green">
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      Key Configured
    </span>
  );
}

function QuotaProgress({ used, limit, label, unit }) {
  const pct = Math.min(100, Math.round((used / limit) * 100));
  const remaining = Math.max(0, limit - used);
  const barTone =
    pct >= 90 ? 'bg-venflo-red' : pct >= 75 ? 'bg-venflo-accent' : 'bg-venflo-blue';
  const textTone =
    pct >= 90 ? 'text-venflo-red' : pct >= 75 ? 'text-[#9A6700]' : 'text-venflo-blue-dark';

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-[12px]">
        <span className="font-medium text-venflo-gray-700">{label}</span>
        <span className={`font-semibold tabular-nums ${textTone}`}>
          {formatCount(remaining)} {unit} left
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-venflo-gray-100">
        <div
          className={`h-full rounded-full transition-all duration-300 ${barTone}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="flex items-center justify-between text-[11px] tabular-nums text-venflo-text-soft">
        <span>{formatCount(used)} / {formatCount(limit)} used</span>
        <span>{pct}%</span>
      </div>
    </div>
  );
}

export default function GeminiUsageCard({
  usage,
  status,
  error,
  onRefresh,
  onSaveLimits,
  tourId = null,
}) {
  const dtPrefs = useDateTimePrefs();
  const [editingLimits, setEditingLimits] = useState(false);
  const [dailyInput, setDailyInput] = useState('');
  const [monthlyInput, setMonthlyInput] = useState('');
  const [savingLimits, setSavingLimits] = useState(false);
  const [saveLimitsError, setSaveLimitsError] = useState('');

  const loading = status === 'loading';
  const today = usage?.consumed?.today;
  const month = usage?.consumed?.month;
  const allTime = usage?.consumed?.allTime;
  const byFeature = usage?.consumed?.byFeatureMonth || [];
  const dailyLimit = usage?.limits?.dailyRequests ?? null;
  const monthlyLimit = usage?.limits?.monthlyTokens ?? null;
  const hasAnyLimit = dailyLimit != null || monthlyLimit != null;

  const openEditor = () => {
    setDailyInput(dailyLimit != null ? String(dailyLimit) : '');
    setMonthlyInput(monthlyLimit != null ? String(monthlyLimit) : '');
    setSaveLimitsError('');
    setEditingLimits(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!onSaveLimits) return;
    const parsedDaily = dailyInput.trim() ? Math.max(0, parseInt(dailyInput, 10) || 0) : null;
    const parsedMonthly = monthlyInput.trim() ? Math.max(0, parseInt(monthlyInput, 10) || 0) : null;
    setSavingLimits(true);
    setSaveLimitsError('');
    try {
      await onSaveLimits({
        geminiDailyRequestLimit: parsedDaily && parsedDaily > 0 ? parsedDaily : null,
        geminiMonthlyTokenLimit: parsedMonthly && parsedMonthly > 0 ? parsedMonthly : null,
      });
      setEditingLimits(false);
    } catch (err) {
      setSaveLimitsError(typeof err === 'string' ? err : err?.message || 'Failed to save quota limits.');
    } finally {
      setSavingLimits(false);
    }
  };

  return (
    <section aria-label="Gemini API Usage" className="space-y-3" data-tour={tourId || undefined}>
      {/* Unframed section header — matches PlatformHealthOverview */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2
              className="text-[20px] font-bold text-venflo-blue-dark"
              style={{ fontFamily: "'Space Grotesk', sans-serif" }}
            >
              Gemini API Usage
            </h2>
            {usage?.model && (
              <span className="rounded-md border border-venflo-border bg-white px-2 py-0.5 font-['IBM_Plex_Mono'] text-[11px] font-medium text-venflo-gray-700">
                {usage.model}
              </span>
            )}
            <StatusBadge usage={usage} />
          </div>
          <p className="mt-1 text-[12.5px] text-venflo-text-soft">
            Request and token consumption across Layout Assistant, Venue Capture, and Blueprint Capture.
            {usage?.lastCallAt && (
              <span className="ml-2 text-venflo-gray-700">
                · Last call {formatDateTime(usage.lastCallAt, dtPrefs)}
              </span>
            )}
          </p>
        </div>

        {(onSaveLimits || onRefresh) && (
          <div className="flex items-center gap-2">
            {onSaveLimits && (
              <button
                type="button"
                onClick={() => (editingLimits ? setEditingLimits(false) : openEditor())}
                className="inline-flex h-9 items-center rounded-lg border border-venflo-border bg-white px-3.5 text-[12px] font-semibold text-venflo-gray-700 transition-colors hover:bg-venflo-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue focus-visible:ring-offset-2"
              >
                {editingLimits ? 'Close' : hasAnyLimit ? 'Edit Limits' : 'Set Quota Limits'}
              </button>
            )}
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={loading}
                aria-busy={loading}
                className={`inline-flex h-9 items-center gap-2 rounded-lg px-4 text-[12px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue focus-visible:ring-offset-2 ${
                  loading
                    ? 'cursor-not-allowed bg-venflo-gray-200 text-venflo-gray-500'
                    : 'bg-venflo-blue text-white hover:bg-venflo-blue-light active:bg-venflo-blue-dark'
                }`}
              >
                {loading && (
                  <span
                    aria-hidden="true"
                    className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current/30 border-t-current"
                  />
                )}
                {loading ? 'Refreshing…' : 'Refresh'}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Inline quota configuration drawer */}
      {editingLimits && (
        <form
          onSubmit={handleSave}
          className="rounded-[16px] border border-venflo-border bg-white p-5"
          style={{ boxShadow: CARD_SHADOW }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <p className="text-[13.5px] font-bold text-venflo-blue-dark">Configure Quota Caps</p>
              <p className="text-[12px] text-venflo-text-soft">
                Set your Google AI Studio daily request or monthly token cap to track remaining budget. Leave blank to clear.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
            <div>
              <label className="mb-1 block font-['IBM_Plex_Mono'] text-[10.5px] font-semibold uppercase tracking-[0.06em] text-venflo-gray-700">
                Daily Request Limit
              </label>
              <input
                type="number"
                min="1"
                placeholder="e.g. 1500"
                value={dailyInput}
                onChange={(e) => setDailyInput(e.target.value)}
                className="w-full rounded-lg border border-venflo-border bg-white px-3 py-2 text-[13px] outline-none focus:border-venflo-blue"
              />
            </div>
            <div>
              <label className="mb-1 block font-['IBM_Plex_Mono'] text-[10.5px] font-semibold uppercase tracking-[0.06em] text-venflo-gray-700">
                Monthly Token Limit
              </label>
              <input
                type="number"
                min="1"
                placeholder="e.g. 1000000"
                value={monthlyInput}
                onChange={(e) => setMonthlyInput(e.target.value)}
                className="w-full rounded-lg border border-venflo-border bg-white px-3 py-2 text-[13px] outline-none focus:border-venflo-blue"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={savingLimits}
                className="inline-flex h-9 items-center rounded-lg bg-venflo-blue px-4 text-[12px] font-semibold text-white hover:bg-venflo-blue-light disabled:opacity-60"
              >
                {savingLimits ? 'Saving…' : 'Save Limits'}
              </button>
              <button
                type="button"
                onClick={() => setEditingLimits(false)}
                className="inline-flex h-9 items-center rounded-lg border border-venflo-border px-3.5 text-[12px] font-semibold text-venflo-gray-700 hover:bg-venflo-gray-50"
              >
                Cancel
              </button>
            </div>
          </div>
          {saveLimitsError && (
            <p className="mt-3 text-[12px] font-medium text-venflo-red" role="alert">
              {saveLimitsError}
            </p>
          )}
        </form>
      )}

      {error && !usage ? (
        <div className="rounded-[16px] border border-[#F3C9C9] bg-venflo-red-tint p-4 text-[13px] text-venflo-red">
          {error}
        </div>
      ) : !usage ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="animate-pulse space-y-3 rounded-[20px] border border-venflo-border bg-white p-5"
              style={{ boxShadow: CARD_SHADOW }}
            >
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-lg bg-venflo-border" />
                <div className="h-3.5 w-28 rounded bg-venflo-border" />
              </div>
              <div className="h-8 w-20 rounded bg-venflo-border" />
              <div className="h-3 w-40 rounded bg-venflo-border" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {/* Card 1: Consumed Today */}
          <div
            className="flex flex-col justify-between rounded-[20px] border border-venflo-border bg-white p-5"
            style={{ boxShadow: CARD_SHADOW }}
          >
            <div>
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-venflo-blue-tint text-venflo-blue">
                  <IconSpark />
                </span>
                <div>
                  <p className="font-['IBM_Plex_Mono'] text-[10px] font-semibold uppercase tracking-[0.06em] text-venflo-text-soft">
                    Today
                  </p>
                  <p className="text-[15px] font-bold text-venflo-blue-dark">Consumed Today</p>
                </div>
              </div>

              <div className="mt-4 flex items-baseline gap-2">
                <span className="text-[32px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-venflo-blue-dark">
                  {formatCount(today?.requests)}
                </span>
                <span className="text-[13px] font-medium text-venflo-text-soft">
                  {today?.requests === 1 ? 'request' : 'requests'}
                </span>
              </div>
            </div>

            <div className="mt-4 border-t border-venflo-border pt-3">
              <div className="flex items-center justify-between text-[12px] tabular-nums">
                <span className="font-semibold text-venflo-gray-700">
                  {formatCompactTokens(today?.totalTokens)} tokens
                </span>
                <span className="text-venflo-text-soft">
                  {formatCompactTokens(today?.promptTokens)} in · {formatCompactTokens(today?.candidatesTokens)} out
                </span>
              </div>
              {(today?.failedRequests > 0 || today?.rateLimitedRequests > 0) && (
                <p className="mt-1.5 text-[11.5px] font-semibold text-venflo-red">
                  {today.rateLimitedRequests > 0 ? `${today.rateLimitedRequests} rate-limited` : ''}
                  {today.rateLimitedRequests > 0 && today.failedRequests > 0 ? ' · ' : ''}
                  {today.failedRequests > 0 ? `${today.failedRequests} failed` : ''}
                </p>
              )}
            </div>
          </div>

          {/* Card 2: Consumed This Month */}
          <div
            className="flex flex-col justify-between rounded-[20px] border border-venflo-border bg-white p-5"
            style={{ boxShadow: CARD_SHADOW }}
          >
            <div>
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-venflo-navy-tint text-venflo-blue">
                  <IconCalendar />
                </span>
                <div>
                  <p className="font-['IBM_Plex_Mono'] text-[10px] font-semibold uppercase tracking-[0.06em] text-venflo-text-soft">
                    This Month
                  </p>
                  <p className="text-[15px] font-bold text-venflo-blue-dark">Monthly Volume</p>
                </div>
              </div>

              <div className="mt-4 flex items-baseline gap-2">
                <span className="text-[32px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-venflo-blue-dark">
                  {formatCompactTokens(month?.totalTokens)}
                </span>
                <span className="text-[13px] font-medium text-venflo-text-soft">tokens</span>
              </div>
            </div>

            <div className="mt-4 border-t border-venflo-border pt-3">
              <div className="flex items-center justify-between text-[12px] tabular-nums text-venflo-gray-700">
                <span className="font-semibold">
                  {formatCount(month?.requests)} {month?.requests === 1 ? 'request' : 'requests'}
                </span>
                <span className="text-venflo-text-soft">{formatCount(allTime?.requests)} all-time</span>
              </div>
              {byFeature.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {byFeature.map((item) => (
                    <span
                      key={item.feature}
                      className="rounded-md bg-venflo-gray-50 px-2 py-0.5 text-[11px] font-medium text-venflo-gray-700"
                    >
                      {FEATURE_LABELS[item.feature] || item.feature}: {formatCount(item.requests)}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Card 3: Remaining Quota */}
          <div
            className="flex flex-col justify-between rounded-[20px] border border-venflo-border bg-white p-5"
            style={{ boxShadow: CARD_SHADOW }}
          >
            <div>
              <div className="flex items-center gap-3">
                <span
                  className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg ${
                    usage.rateLimitedRecently
                      ? 'bg-venflo-red-tint text-venflo-red'
                      : hasAnyLimit
                        ? 'bg-venflo-green-tint text-venflo-green'
                        : 'bg-venflo-gray-100 text-venflo-gray-700'
                  }`}
                >
                  <IconGauge />
                </span>
                <div>
                  <p className="font-['IBM_Plex_Mono'] text-[10px] font-semibold uppercase tracking-[0.06em] text-venflo-text-soft">
                    Quota
                  </p>
                  <p className="text-[15px] font-bold text-venflo-blue-dark">Remaining Budget</p>
                </div>
              </div>

              {usage.rateLimitedRecently && (
                <div className="mt-3 rounded-lg border border-[#F3C9C9] bg-venflo-red-tint px-3 py-2 text-[12px] font-semibold text-venflo-red">
                  Quota exhausted (HTTP 429) in the last hour.
                </div>
              )}

              {hasAnyLimit ? (
                <div className="mt-4 space-y-3">
                  {dailyLimit != null && (
                    <QuotaProgress
                      used={today?.requests || 0}
                      limit={dailyLimit}
                      label="Daily Requests"
                      unit="requests"
                    />
                  )}
                  {monthlyLimit != null && (
                    <QuotaProgress
                      used={month?.totalTokens || 0}
                      limit={monthlyLimit}
                      label="Monthly Tokens"
                      unit="tokens"
                    />
                  )}
                </div>
              ) : (
                <div className="mt-4 rounded-xl border border-dashed border-venflo-border bg-venflo-gray-50/70 p-3.5">
                  <p className="text-[12.5px] font-semibold text-venflo-blue-dark">
                    No quota cap configured
                  </p>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-venflo-text-soft">
                    Google&apos;s API key does not expose remaining credits directly.
                  </p>
                  {onSaveLimits && (
                    <button
                      type="button"
                      onClick={openEditor}
                      className="mt-2.5 text-[12px] font-semibold text-venflo-blue hover:underline"
                    >
                      Configure Quota Cap →
                    </button>
                  )}
                </div>
              )}
            </div>

            {error && (
              <p className="mt-3 text-[11.5px] text-venflo-red">Refresh failed: {error}</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
