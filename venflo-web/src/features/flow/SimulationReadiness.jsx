import { Link } from 'react-router-dom';

export default function SimulationReadiness({ readiness, projectId, checking, onRecheck }) {
  if (!readiness) return null;
  const issues = [...readiness.blockers, ...readiness.warnings];
  return (
    <section id="simulation-readiness" aria-label="Layout checks" className="mb-4 border-b border-venflo-border pb-4">
      <h3 className="text-sm font-semibold text-venflo-text mb-2">Layout checks</h3>
      {issues.length === 0 ? (
        <p className="text-sm text-venflo-green leading-relaxed">No blocking layout issues found for this scenario.</p>
      ) : (
        <div role={readiness.ready ? 'status' : 'alert'} className="space-y-3">
          {issues.map((issue) => (
            <div key={`${issue.code}-${issue.door_id || ''}`} className="text-sm leading-relaxed break-words">
              <p className={`font-semibold ${readiness.blockers.includes(issue) ? 'text-venflo-red' : 'text-venflo-text'}`}>{issue.title}</p>
              <p className="text-venflo-text">{issue.message}</p>
              <p className="mt-1 text-venflo-text-soft">{issue.action}</p>
            </div>
          ))}
          <p className="text-sm text-venflo-text-soft">Usable exits: {readiness.usable_exit_count}.</p>
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm font-semibold">
        {issues.length > 0 && <Link to={`/planner/projects/${projectId}/editor`} className="text-venflo-blue underline underline-offset-2">Review floor plan</Link>}
        <button type="button" onClick={onRecheck} disabled={checking} className="text-venflo-blue underline underline-offset-2 disabled:opacity-50">
          {checking ? 'Checking layout…' : 'Check again'}
        </button>
      </div>
    </section>
  );
}
