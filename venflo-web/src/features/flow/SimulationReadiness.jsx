import { Link } from 'react-router-dom';

/**
 * Readiness gate for a simulation scenario. The findings themselves are
 * detailed rule-by-rule on Violation Check, so this card only reports whether
 * the scenario can run and points there for the fixes.
 */
export default function SimulationReadiness({ readiness, projectId, checking, onRecheck }) {
  if (!readiness) return null;

  const blockers = readiness.blockers || [];
  const warnings = readiness.warnings || [];
  const hasBlockers = blockers.length > 0;
  const hasIssues = hasBlockers || warnings.length > 0;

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
        <button
          type="button"
          onClick={onRecheck}
          disabled={checking}
          className="shrink-0 rounded-md px-2 py-1 text-[11px] font-semibold text-venflo-blue hover:bg-white/80 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-venflo-blue"
        >
          {checking ? 'Checking…' : 'Check again'}
        </button>
      </div>

      {hasIssues ? (
        <p
          role={hasBlockers ? 'alert' : 'status'}
          className="mt-1.5 text-[11.5px] leading-snug text-venflo-text"
        >
          {hasBlockers
            ? 'Simulation is blocked by layout issues. Review them in '
            : 'Layout warnings were found. Review them in '}
          <Link
            to={`/planner/projects/${projectId}/compliance`}
            className="font-semibold text-venflo-blue underline hover:text-venflo-blue-light"
          >
            Violation Check
          </Link>
          .
        </p>
      ) : (
        <p className="mt-1.5 text-[11.5px] leading-snug text-venflo-green">
          No blocking layout issues found for this scenario.
        </p>
      )}
    </section>
  );
}
