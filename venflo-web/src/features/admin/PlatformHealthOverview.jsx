import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  IconAlertCircle,
  IconCheck,
  IconFireExtinguisher,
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
  checkServiceLink,
  checkStatusWord,
  checkTitle,
  formatRelativeAgo,
} from './healthPresentation';

function LogoDigitalOcean({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12.04 2C6.54 2 2.04 6.48 2.04 12h3.88a6.12 6.12 0 1 1 6.12 6.12v3.88c5.52 0 10-4.48 10-10S17.56 2 12.04 2z"
        fill="#0080FF"
      />
      <path d="M12.04 18.12H8.96v-3.08h3.08v3.08z" fill="#0080FF" />
      <path d="M8.96 20.5H6.58v-2.38h2.38v2.38z" fill="#0080FF" />
      <path d="M6.58 18.12H4.6v-1.98h1.98v1.98z" fill="#0080FF" />
    </svg>
  );
}

function LogoVercel({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 3.5L22 20.5H2L12 3.5Z" fill="#0F172A" />
    </svg>
  );
}

function LogoSupabase({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M13.3 21.3c-.55.7-1.68.31-1.69-.58l-.19-7.9h8.18c1.1 0 1.72 1.26 1.05 2.13L13.3 21.3Z"
        fill="#3ECF8E"
      />
      <path
        d="M10.7 2.7c.55-.7 1.68-.31 1.69.58l.19 7.9H4.4c-1.1 0-1.72-1.26-1.05-2.13L10.7 2.7Z"
        fill="#24B47E"
      />
    </svg>
  );
}

function LogoFireCode({ size = 20 }) {
  return <IconFireExtinguisher size={size} className="text-[#DC2626]" />;
}

function IconExternalArrow({ size = 14, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M7 17L17 7M17 7H9M17 7V15"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const CHECK_BRAND = {
  api: { Icon: LogoDigitalOcean, bg: 'bg-[#EBF5FF]' },
  frontend: { Icon: LogoVercel, bg: 'bg-venflo-gray-100' },
  database: { Icon: LogoSupabase, bg: 'bg-[#ECFDF5]' },
  fire_code_rules: { Icon: LogoFireCode, bg: 'bg-[#FEF2F2]' },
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

function CheckCard({ check, now }) {
  const tone = healthTone(check.status);
  const brand = CHECK_BRAND[check.id] || CHECK_BRAND.api;
  const BrandLogo = brand.Icon;
  const impact = checkImpact(check);
  const provider = checkProvider(check);
  const providerNotice = checkProviderNotice(check);
  const serviceLink = checkServiceLink(check);
  const verifiedAgo =
    check.id === 'fire_code_rules' ? formatRelativeAgo(check.details?.lastVerifiedAt, now) : null;

  const handleCardClick = (e) => {
    if (!serviceLink) return;
    if (e.target.closest('a, button')) return;
    window.open(serviceLink.href, '_blank', 'noopener,noreferrer');
  };

  return (
    <div
      onClick={handleCardClick}
      className={`group relative flex flex-col rounded-[20px] border border-venflo-border bg-white p-5 shadow-[0_1px_2px_rgba(15,40,100,0.04),0_8px_24px_rgba(15,40,100,0.04)] transition-all duration-150 hover:border-venflo-blue/40 hover:shadow-[0_4px_16px_rgba(15,40,100,0.08)]${serviceLink ? ' cursor-pointer' : ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <span className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl ${brand.bg}`}>
            <BrandLogo />
          </span>
          <div className="min-w-0">
            {serviceLink ? (
              <a
                href={serviceLink.href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={serviceLink.label}
                className="block text-[15px] font-bold text-venflo-blue-dark leading-tight group-hover:text-venflo-blue focus-visible:outline-none after:absolute after:inset-0 after:rounded-[20px] focus-visible:after:ring-2 focus-visible:after:ring-venflo-blue focus-visible:after:ring-offset-2"
              >
                {checkTitle(check)}
              </a>
            ) : (
              <p className="text-[15px] font-bold text-venflo-blue-dark leading-tight">{checkTitle(check)}</p>
            )}
            {provider && (
              <p className="mt-0.5 font-['IBM_Plex_Mono'] text-[11px] font-medium text-venflo-text-soft leading-snug">
                {provider}
              </p>
            )}
          </div>
        </div>
        {serviceLink && (
          <span
            aria-hidden="true"
            className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg text-venflo-text-soft transition-colors group-hover:bg-venflo-gray-100 group-hover:text-venflo-blue"
          >
            <IconExternalArrow size={14} />
          </span>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 mt-4">
        <div className="flex items-center gap-2">
          <StatusIcon status={check.status} />
          <p className={`text-[13px] font-semibold ${TONE_TEXT[tone]}`}>{checkStatusWord(check)}</p>
        </div>
        {check.id === 'fire_code_rules' ? (
          verifiedAgo && (
            <span className="font-['IBM_Plex_Mono'] text-[11px] text-venflo-text-soft tabular-nums">
              {verifiedAgo}
            </span>
          )
        ) : (
          typeof check.durationMs === 'number' && check.durationMs > 0 && (
            <span className="font-['IBM_Plex_Mono'] text-[11px] text-venflo-text-soft tabular-nums">
              {formatDuration(check.durationMs)}
            </span>
          )
        )}
      </div>
      <p className="mt-2 flex-1 text-[12.5px] leading-relaxed text-venflo-gray-700">{checkSentence(check)}</p>
      {providerNotice && (
        <p className="mt-2 rounded-lg bg-venflo-accent-light/70 px-2.5 py-1.5 text-[11.5px] font-medium text-[#8A5A00]">
          Provider status: {providerNotice.description}
        </p>
      )}
      {impact && (
        <div className="relative z-10 mt-3 pt-3 border-t border-venflo-border">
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
  const isOfflineFailure = Boolean(error && /no internet connection/i.test(error));

  const displayedChecks = hasReport
    ? report.checks.map((check) => {
        if (refreshFailed && !isOfflineFailure && check.id === 'api') {
          return {
            ...check,
            status: 'unavailable',
            durationMs: 0,
            message: error || 'The backend API could not be reached.',
          };
        }
        return check;
      })
    : [];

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
          {displayedChecks.map((check) => (
            <CheckCard key={check.id} check={check} now={now} />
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
