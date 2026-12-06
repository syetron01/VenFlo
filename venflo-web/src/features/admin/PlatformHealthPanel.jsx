import { useEffect, useState } from 'react';
import { formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import { formatDuration, healthTone, isStale, overallLabel } from '../../utils/platformHealth';

const TONE_PILL = {
  green: 'bg-venflo-green-tint text-venflo-green',
  amber: 'bg-venflo-accent-light text-venflo-accent',
  red: 'bg-venflo-red-tint text-venflo-red',
};

const TONE_DOT = {
  green: 'bg-venflo-green',
  amber: 'bg-venflo-accent',
  red: 'bg-venflo-red',
};

function StatusPill({ status }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full ${TONE_PILL[healthTone(status)]}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-current" />
      {overallLabel(status)}
    </span>
  );
}

function CheckRow({ check }) {
  const categories = check.details?.categories || {};
  const provider = check.details?.provider;
  return (
    <div className="flex items-start gap-3">
      <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 mt-1 ${TONE_DOT[healthTone(check.status)]}`} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <p className="text-[13.5px] font-semibold text-venflo-gray-900">{check.label}</p>
          {provider && (
            <span className="rounded border border-venflo-border bg-venflo-gray-50 px-1.5 py-0.5 font-['IBM_Plex_Mono'] text-[10.5px] font-medium text-venflo-gray-700">
              {provider}
            </span>
          )}
          <span className="text-[11px] font-semibold text-venflo-text-soft">{formatDuration(check.durationMs)}</span>
        </div>
        <p className="text-[11.5px] text-venflo-text-soft mt-0.5">{check.message}</p>
        {Object.keys(categories).length > 0 && (
          <p className="text-[11px] text-venflo-text-soft mt-1">
            {Object.entries(categories).map(([category, count]) => `${category}: ${count}`).join(' · ')}
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * Admin Settings diagnostics: detailed per-check results with durations, a Run
 * diagnostics action, and the Additional monitoring list of figures VenFlo
 * cannot measure. Presentational only — the report comes from the admin slice.
 */
export default function PlatformHealthPanel({ report, status, error, onRefresh }) {
  const dtPrefs = useDateTimePrefs();
  const [now, setNow] = useState(() => Date.now());

  // Re-evaluate the stale indicator while the page stays open.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  const loading = status === 'loading';
  const hasReport = Boolean(report);
  const stale = hasReport && isStale(report, now);

  return (
    <div className="space-y-4" aria-live="polite">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5 flex-wrap">
          {hasReport ? (
            <StatusPill status={report.status} />
          ) : (
            <span className="text-[13px] font-semibold text-venflo-text-soft">Platform status</span>
          )}
          {hasReport && (
            <span className="text-[11.5px] text-venflo-text-soft">
              Last checked {formatDateTime(report.checkedAt, dtPrefs)}
            </span>
          )}
          {stale && (
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-venflo-accent-light text-venflo-accent">
              Stale data
            </span>
          )}
        </div>
        {onRefresh && (
          <button
            onClick={onRefresh}
            disabled={loading}
            aria-busy={loading}
            className={`px-4 py-2 rounded-lg text-[12px] font-bold transition-colors ${
              loading
                ? 'bg-venflo-gray-300 text-venflo-gray-500 cursor-not-allowed'
                : 'bg-venflo-blue text-white hover:bg-venflo-blue-light'
            }`}
          >
            {loading ? 'Running…' : 'Run diagnostics'}
          </button>
        )}
      </div>

      {error && !hasReport && (
        <div className="bg-venflo-red-tint border border-[#F3C9C9] rounded-lg p-3.5 text-[12.5px] text-venflo-red">
          Could not load platform health: {error}
          {onRefresh && (
            <button onClick={onRefresh} className="ml-2 font-bold underline">Retry</button>
          )}
        </div>
      )}
      {error && hasReport && (
        <div className="bg-venflo-red-tint border border-[#F3C9C9] rounded-lg p-3.5 text-[12.5px] text-venflo-red">
          Last refresh failed: {error} Showing the previous result.
        </div>
      )}

      {loading && !hasReport && (
        <div className="flex items-center gap-2.5 py-2">
          <span className="w-4 h-4 border-2 border-venflo-border border-t-venflo-blue rounded-full animate-spin" />
          <p className="text-[12.5px] text-venflo-text-soft">Checking platform health…</p>
        </div>
      )}

      {hasReport && (
        <div className="space-y-3 pt-1">
          {report.checks.map((check) => (
            <CheckRow key={check.id} check={check} />
          ))}
        </div>
      )}

      {hasReport && report.notMeasured?.length > 0 && (
        <div className="pt-3 border-t border-venflo-border">
          <p className="text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider">Additional monitoring</p>
          <p className="text-[11px] text-venflo-text-soft mt-1 mb-2">
            Not measured by VenFlo — listed so the gaps are explicit.
          </p>
          <div className="space-y-2">
            {report.notMeasured.map((item) => (
              <div key={item.id} className="flex flex-col sm:flex-row sm:items-start gap-0.5 sm:gap-3">
                <span className="text-[11px] font-semibold text-venflo-text-soft sm:w-[150px] flex-shrink-0">{item.label}</span>
                <p className="text-[11px] text-venflo-text-soft">
                  <span className="font-semibold">Not measured</span> — {item.reason}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
