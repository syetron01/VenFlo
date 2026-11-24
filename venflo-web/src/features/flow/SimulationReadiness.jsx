import { useState } from 'react';
import { Link } from 'react-router-dom';

export default function SimulationReadiness({ readiness, projectId, checking, onRecheck }) {
  const [expanded, setExpanded] = useState(true);
  if (!readiness) return null;

  const blockers = readiness.blockers || [];
  const warnings = readiness.warnings || [];
  const issues = [...blockers, ...warnings];
  const hasBlockers = blockers.length > 0;
  const hasIssues = issues.length > 0;

  const tone = !hasIssues
    ? {
        card: 'border-venflo-green/25 bg-venflo-green-tint/45',
        dot: 'bg-venflo-green',
        pill: 'bg-venflo-green-tint text-venflo-green',
        pillLabel: 'Ready',
      }
    : hasBlockers
      ? {
          card: 'border-venflo-red/30 bg-venflo-red-tint/45',
          dot: 'bg-venflo-red',
          pill: 'bg-venflo-red-tint text-venflo-red',
          pillLabel: `${blockers.length} blocked`,
        }
      : {
          card: 'border-amber-200 bg-amber-50/75',
          dot: 'bg-venflo-accent',
          pill: 'bg-venflo-accent-light text-[#8A6413]',
          pillLabel: `${warnings.length} warning${warnings.length === 1 ? '' : 's'}`,
        };

  return (
    <section
      id="simulation-readiness"
      aria-label="Layout checks"
      className={`rounded-xl border p-3 transition-colors ${tone.card}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className={`h-2 w-2 shrink-0 rounded-full ${tone.dot}`} aria-hidden="true" />
          <h3 className="text-[12px] font-bold text-venflo-text whitespace-nowrap">Layout checks</h3>
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${tone.pill}`}>
            {tone.pillLabel}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {!hasIssues && (
            <button
              type="button"
              onClick={onRecheck}
              disabled={checking}
              className="rounded-md px-2 py-1 text-[11px] font-semibold text-venflo-blue hover:bg-white/80 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-venflo-blue"
            >
              {checking ? 'Checking…' : 'Check again'}
            </button>
          )}
          {hasIssues && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={expanded}
              aria-label={expanded ? 'Collapse layout checks' : 'Expand layout checks'}
              className="flex h-6 w-6 items-center justify-center rounded-md text-venflo-text-soft hover:bg-white/80 hover:text-venflo-text focus-visible:outline-2 focus-visible:outline-venflo-blue"
            >
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
                className={`transition-transform ${expanded ? 'rotate-180' : ''}`}
              >
                <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {!hasIssues ? (
        <p className="mt-1.5 text-[11.5px] leading-snug text-venflo-green">
          No blocking layout issues found for this scenario.
        </p>
      ) : (
        <div role={readiness.ready ? 'status' : 'alert'} className="mt-2 space-y-2">
          {expanded && (
            <div className="space-y-1.5">
              {issues.map((issue) => {
                const isBlocker = blockers.includes(issue);
                return (
                  <div
                    key={`${issue.code}-${issue.door_id || ''}`}
                    className={`rounded-lg border border-venflo-border/80 bg-white/90 px-2.5 py-2 text-[11.5px] leading-snug break-words border-l-2 ${
                      isBlocker ? 'border-l-venflo-red' : 'border-l-venflo-accent'
                    }`}
                  >
                    <p className={`font-bold ${isBlocker ? 'text-venflo-red' : 'text-[#8A6413]'}`}>
                      {issue.title}
                    </p>
                    <p className="mt-0.5 text-venflo-text">{issue.message}</p>
                    {issue.action && (
                      <p className="mt-0.5 text-[11px] text-venflo-text-soft">{issue.action}</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span className="text-[11px] font-medium text-venflo-text-soft">
              Usable exits: <b className="text-venflo-text">{readiness.usable_exit_count}</b>
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onRecheck}
                disabled={checking}
                className="rounded-lg border border-venflo-border bg-white px-2.5 py-1 text-[11px] font-semibold text-venflo-text hover:bg-venflo-bg disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-venflo-blue"
              >
                {checking ? 'Checking…' : 'Check again'}
              </button>
              <Link
                to={`/planner/projects/${projectId}/editor`}
                className="inline-flex items-center gap-1 rounded-lg border border-venflo-border bg-white px-2.5 py-1 text-[11px] font-semibold text-venflo-blue shadow-2xs hover:bg-venflo-blue-tint focus-visible:outline-2 focus-visible:outline-venflo-blue"
              >
                Review floor plan
              </Link>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
