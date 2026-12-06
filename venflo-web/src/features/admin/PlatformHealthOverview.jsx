import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  IconAlertCircle,
  IconCheck,
  IconDatabase,
  IconFireExtinguisher,
  IconMonitor,
  IconWarning,
} from '../../components/icons/Icons';
import { formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import { formatDuration, healthTone, isStale, summaryText } from '../../utils/platformHealth';
import {
  checkImpact,
  checkProvider,
  checkProviderNotice,
  checkSentence,
  checkStatusWord,
  checkTitle,
} from './healthPresentation';

function IconGlobe({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.6" />
      <path d="M3.6 9h16.8M3.6 15h16.8M12 3a14 14 0 010 18M12 3a14 14 0 000 18" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

const CHECK_ICONS = {
  api: IconMonitor,
  frontend: IconGlobe,
  database: IconDatabase,
  fire_code_rules: IconFireExtinguisher,
};

const STATUS_ICONS = {
  healthy: IconCheck,
  degraded: IconWarning,
  unavailable: IconAlertCircle,
};

const TONE_TEXT = {
  green: 'text-venflo-green',
  amber: 'text-venflo-accent',
  red: 'text-venflo-red',
};

function StatusIcon({ status }) {
  const Icon = STATUS_ICONS[status] || IconWarning;
  return <Icon size={15} className={TONE_TEXT[healthTone(status)]} />;
}

function CheckCard({ check }) {
  const tone = healthTone(check.status);
  const CardIcon = CHECK_ICONS[check.id] || IconMonitor;
  const impact = checkImpact(check);
  const provider = checkProvider(check);
  const providerNotice = checkProviderNotice(check);

  return (
    <div className="flex flex-col rounded-[20px] border border-venflo-border bg-white p-5 shadow-[0_1px_2px_rgba(15,40,100,0.04),0_8px_24px_rgba(15,40,100,0.04)]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-venflo-gray-100 text-venflo-gray-700">
            <CardIcon size={20} />
          </span>
          <p className="text-[15px] font-bold text-venflo-blue-dark truncate">{checkTitle(check)}</p>
        </div>
        {provider && (
          <span className="flex-shrink-0 rounded-md border border-venflo-border bg-venflo-gray-50 px-2 py-0.5 font-['IBM_Plex_Mono'] text-[10.5px] font-medium text-venflo-gray-700">
            {provider}
          </span>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 mt-4">
        <div className="flex items-center gap-2">
          <StatusIcon status={check.status} />
          <p className={`text-[13px] font-semibold ${TONE_TEXT[tone]}`}>{checkStatusWord(check)}</p>
        </div>
        {typeof check.durationMs === 'number' && check.durationMs > 0 && (
          <span className="font-['IBM_Plex_Mono'] text-[11px] text-venflo-text-soft tabular-nums">
            {formatDuration(check.durationMs)}
          </span>
        )}
      </div>
      <p className="mt-2 flex-1 text-[12.5px] leading-relaxed text-venflo-gray-700">{checkSentence(check)}</p>
      {providerNotice && (
        <p className="mt-2 rounded-lg bg-venflo-accent-light/70 px-2.5 py-1.5 text-[11.5px] font-medium text-[#8A5A00]">
          Provider status: {providerNotice.description}
        </p>
      )}
      {impact && (
        <div className="mt-3 pt-3 border-t border-venflo-border">
          <p className="text-[12px] text-venflo-gray-700 leading-relaxed">{impact.copy}</p>
          <Link to={impact.to} className="inline-block mt-2 text-[11.5px] font-semibold text-venflo-blue hover:underline">
            {impact.linkLabel} →
          </Link>
        </div>
      )}
    </div>
  );
}

function SkeletonCard() {
  return (
    <div className="bg-white rounded-xl border border-venflo-border p-4 animate-pulse">
      <div className="flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-lg bg-venflo-border" />
        <div className="h-3 w-24 rounded bg-venflo-border" />
      </div>
      <div className="h-3 w-16 rounded bg-venflo-border mt-3" />
      <div className="h-3 w-full rounded bg-venflo-border mt-2" />
    </div>
  );
}

/**
 * Dashboard Platform Health: an unframed summary plus one compact card per
 * real backend probe. Loading, failure, failed-refresh, and stale states are
 * explicit; a failed refresh is never presented as a current healthy result.
 */
export default function PlatformHealthOverview({ report, status, error, onRefresh, tourId = null }) {
  const dtPrefs = useDateTimePrefs();
  const [now, setNow] = useState(() => Date.now());

  // Re-evaluate the stale indicator while the page stays open.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  const loading = status === 'loading';
  const hasReport = Boolean(report);
  const refreshFailed = status === 'failed' && hasReport;
  const stale = hasReport && !refreshFailed && isStale(report, now);

  const hasFreshError = Boolean(error) && !hasReport;
  const buttonLabel = loading ? 'Checking…' : (refreshFailed || hasFreshError ? 'Retry' : 'Refresh');

  let summaryTone = 'amber';
  let summaryStatus = 'degraded';
  let summaryLine = null;
  let summarySubline = null;

  if (hasReport) {
    if (refreshFailed) {
      summaryTone = 'red';
      summaryStatus = 'unavailable';
      summaryLine = 'Refresh failed — showing last result';
      summarySubline = `Last successful check ${formatDateTime(report.checkedAt, dtPrefs)} · ${summaryText(report)}.`;
    } else {
      summaryTone = healthTone(report.status);
      summaryStatus = report.status;
      summaryLine = summaryText(report);
      summarySubline = loading
        ? `Last checked ${formatDateTime(report.checkedAt, dtPrefs)} · Refreshing…`
        : `Last checked ${formatDateTime(report.checkedAt, dtPrefs)}`;
    }
  }

  return (
    <section className="space-y-3" aria-live="polite" data-tour={tourId || undefined}>
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-[20px] font-bold text-venflo-blue-dark" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>Platform Health</h2>
          <p className="text-[12.5px] text-venflo-text-soft mt-1">Admin-only, read-only checks of the DigitalOcean backend, Vercel frontend, Supabase database, and Fire Code rule loading.</p>
        </div>
        {onRefresh && (
          <button
            onClick={onRefresh}
            disabled={loading}
            aria-busy={loading}
            className={`inline-flex h-9 items-center gap-2 rounded-lg px-4 text-[12px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue focus-visible:ring-offset-2 ${
              loading
                ? 'cursor-not-allowed bg-venflo-gray-200 text-venflo-gray-500'
                : 'bg-venflo-blue text-white hover:bg-venflo-blue-light active:bg-venflo-blue-dark'
            }`}
          >
            {loading && <span aria-hidden="true" className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current/30 border-t-current" />}
            {buttonLabel}
          </button>
        )}
      </div>

      {/* Fresh failure: nothing has loaded yet */}
      {hasFreshError && (
        <div className="bg-venflo-red-tint border border-[#F3C9C9] rounded-lg p-4">
          <div className="flex items-center gap-2">
            <IconAlertCircle size={16} className="text-venflo-red" />
            <p className="text-[13px] font-bold text-venflo-red">Could not load platform health</p>
          </div>
          <p className="text-[12px] text-venflo-red mt-1">{error}</p>
        </div>
      )}

      {/* Summary */}
      {hasReport && (
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <StatusIcon status={summaryStatus} />
            <p className={`text-[14px] font-semibold ${TONE_TEXT[summaryTone]}`}>{summaryLine}</p>
            {stale && (
              <span className="ml-1 inline-flex items-center gap-1.5 rounded-full bg-venflo-accent-light px-2.5 py-1 text-[11px] font-semibold text-[#8A5A00]">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.7" />
                  <path d="M12 7.5V12l3 2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                </svg>
                Stale data
              </span>
            )}
            <p className="ml-auto text-right text-[11.5px] text-venflo-gray-700">
              {summarySubline}
            </p>
          </div>
          {refreshFailed && (
            <p className="text-[11.5px] text-venflo-red">Last refresh failed: {error}</p>
          )}
        </div>
      )}

      {/* Loading with no data yet */}
      {loading && !hasReport && (
        <div className="flex items-center gap-2.5">
          <span className="w-4 h-4 border-2 border-venflo-border border-t-venflo-blue rounded-full animate-spin" />
          <p className="text-[14px] font-bold text-venflo-text-soft">Checking platform health…</p>
        </div>
      )}

      {/* Idle before the first fetch resolves */}
      {!hasReport && !hasFreshError && status === 'idle' && (
        <p className="text-[13px] text-venflo-text-soft">Platform health has not been checked yet.</p>
      )}

      {/* Check cards */}
      {hasReport && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
          {report.checks.map((check) => (
            <CheckCard key={check.id} check={check} />
          ))}
        </div>
      )}

      {loading && !hasReport && !hasFreshError && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      )}
    </section>
  );
}
