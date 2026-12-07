import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { fetchViolations } from '../../store/complianceSlice';
import { formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';

const scoreText = (value) => (value == null ? 'Not measured' : `${Math.round(value)}%`);

export default function ComplianceAuditPanel({ project, isFree, generating, onGenerate }) {
  const dispatch = useDispatch();
  const prefs = useDateTimePrefs();
  const { violations, fireCodeRules, checkSummary } = useSelector((state) => state.compliance);
  const projectViolations = violations[project.Proj_ID];
  const summary = checkSummary[project.Proj_ID] || null;
  const unresolved = (projectViolations || []).filter((v) => !v.CmpV_Resolved);
  const unverified = (summary?.checks || []).filter((c) => c.status === 'warn');
  const ruleFor = (v) => fireCodeRules.find((r) => String(r.Frcode_ID) === String(v.CmpV_FrcodeID));

  useEffect(() => {
    dispatch(fetchViolations(project.Proj_ID));
  }, [dispatch, project.Proj_ID]);

  const lockTitle = isFree ? 'Premium feature — upgrade in Account Settings' : undefined;

  return (
    <div className="flex flex-col gap-4">
      {/* Declaration */}
      <div className="rounded-xl border border-venflo-accent/40 bg-[#FFF8E7] p-3.5 text-[12px] leading-relaxed text-venflo-text">
        <b>Preliminary layout check — not an official BFP certification.</b> This report is produced by the
        RA 9514 compliance engine from the current canvas layout. Official fire safety certification (FSIC/FSEC) is
        issued solely by the Bureau of Fire Protection following mandatory on-site physical inspection.
      </div>

      {summary?.disabled_rules?.length > 0 && (
        <div
          role="status"
          className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-[12px] leading-relaxed text-amber-950"
        >
          <b>Partial ruleset notice:</b> {summary.disabled_rules.length} built-in RA 9514{' '}
          {summary.disabled_rules.length === 1 ? 'rule is' : 'rules are'} currently archived by an administrator and not
          evaluated ({summary.disabled_rules.map((r) => r.title || r.metric).join(', ')}).
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Evaluated layout */}
        <section className="rounded-xl border border-venflo-border bg-white p-4">
          <h2 className="text-[13px] font-bold text-venflo-text mb-3">Evaluated Layout</h2>
          <dl className="grid grid-cols-[150px_1fr] gap-y-2 text-[12.5px]">
            <dt className="text-venflo-text-soft font-semibold">Source</dt>
            <dd className="text-venflo-text">Current canvas layout</dd>
            <dt className="text-venflo-text-soft font-semibold">Last saved version</dt>
            <dd className="text-venflo-text">v{project.Proj_Version}</dd>
            <dt className="text-venflo-text-soft font-semibold">Last checked</dt>
            <dd className="text-venflo-text">
              {project.Proj_LastCheckedAt ? formatDateTime(project.Proj_LastCheckedAt, prefs) : 'Never checked'}
            </dd>
            <dt className="text-venflo-text-soft font-semibold">Stored score</dt>
            <dd className="text-venflo-text">{scoreText(project.Proj_ComplianceScore)}</dd>
            <dt className="text-venflo-text-soft font-semibold">Geometry source</dt>
            <dd className="text-venflo-text">{summary?.geometry_source || 'Not recorded'}</dd>
          </dl>
          {summary?.geometry_limitations?.length > 0 && (
            <div className="mt-3 rounded-lg bg-venflo-bg p-2.5">
              <div className="text-[10.5px] font-bold text-venflo-text-soft uppercase tracking-[0.04em] mb-1">Geometry limitations</div>
              <ul className="list-disc pl-4 text-[11.5px] text-venflo-text-soft leading-relaxed">
                {summary.geometry_limitations.map((line) => <li key={line}>{line}</li>)}
              </ul>
            </div>
          )}
        </section>

        {/* Occupant load */}
        <section className="rounded-xl border border-venflo-border bg-white p-4">
          <h2 className="text-[13px] font-bold text-venflo-text mb-3">Occupant Load</h2>
          {summary ? (
            <dl className="grid grid-cols-[150px_1fr] gap-y-2 text-[12.5px]">
              <dt className="text-venflo-text-soft font-semibold">Occupancy Classification</dt>
              <dd className="text-venflo-text">{summary.occupancy_class_label || summary.occupancy_class || 'Not set'}</dd>
              <dt className="text-venflo-text-soft font-semibold">Occupant load</dt>
              <dd className="text-venflo-text">
                {summary.occupant_load != null ? `${summary.occupant_load} persons` : 'Not measured'}
              </dd>
              <dt className="text-venflo-text-soft font-semibold">Code maximum</dt>
              <dd className="text-venflo-text">
                {summary.max_occupant_load != null ? `${summary.max_occupant_load} persons` : 'Not measured'}
              </dd>
              <dt className="text-venflo-text-soft font-semibold">Load factor</dt>
              <dd className="text-venflo-text">
                {summary.load_factor != null ? `${summary.load_factor} m² per person` : 'Not measured'}
              </dd>
            </dl>
          ) : (
            <p className="text-[12px] text-venflo-text-soft leading-relaxed">
              No compliance check is on record for this layout in this session.
              <Link to={`/planner/projects/${project.Proj_ID}/compliance`} className="text-venflo-blue font-semibold"> Run a check in Violation Check</Link>
              {' '}to measure occupant load and per-rule results.
            </p>
          )}
        </section>
      </div>

      {/* Findings */}
      <section className="rounded-xl border border-venflo-border bg-white overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-venflo-border">
          <h2 className="text-[13px] font-bold text-venflo-text">Findings Requiring Correction</h2>
          <div className="flex items-center gap-2">
            <Link
              to={`/planner/projects/${project.Proj_ID}/compliance`}
              className="rounded-lg border border-venflo-border px-3.5 py-2 text-[12px] font-semibold text-venflo-text hover:bg-venflo-gray-50"
            >
              Open Violation Check
            </Link>
            <button
              onClick={() => onGenerate({ Rprt_Type: 'Compliance Audit', Rprt_Format: 'PDF' })}
              disabled={isFree || generating}
              title={lockTitle}
              className="rounded-lg bg-venflo-blue px-3.5 py-2 text-[12px] font-semibold text-white hover:bg-venflo-blue-light disabled:opacity-50"
            >
              {generating ? 'Generating…' : `${isFree ? '🔒 ' : ''}Export Preliminary RA 9514 Report (PDF)`}
            </button>
          </div>
        </div>

        {projectViolations === undefined ? (
          <div className="space-y-2 p-6">
            {[0, 1].map((i) => <div key={i} className="h-5 animate-pulse rounded bg-venflo-gray-100" />)}
          </div>
        ) : unresolved.length === 0 ? (
          <p className="p-6 text-[12.5px] text-venflo-text-soft">
            No unresolved findings on record for this layout. Run a fresh check in Constraint
            Analysis to re-evaluate after edits.
          </p>
        ) : (
          <ul className="divide-y divide-venflo-gray-100">
            {unresolved.map((v) => (
              <li key={v.CmpV_ID} className="px-4 py-3">
                <div className={`text-[11.5px] font-bold mb-0.5 ${v.CmpV_Severity === 'critical' ? 'text-venflo-red' : 'text-[#9A6B00]'}`}>
                  {v.CmpV_Severity === 'critical' ? 'Critical' : 'Warning'} — {ruleFor(v)?.Frcode_Title || 'RA 9514 finding'}
                </div>
                <p className="text-[12.5px] text-venflo-text leading-relaxed">{v.CmpV_Message}</p>
                <div className="mt-1 flex flex-wrap gap-x-4 text-[10.5px] text-venflo-text-soft">
                  <span>{ruleFor(v)?.Frcode_Section || 'RA 9514 RIRR 2019'}</span>
                  {v.CmpV_X != null && v.CmpV_Y != null && <span>at {v.CmpV_X}, {v.CmpV_Y} m</span>}
                  {v.CmpV_DetectedAt && <span>detected {formatDateTime(v.CmpV_DetectedAt, prefs)}</span>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Unverified checks */}
      <section className="rounded-xl border border-venflo-border bg-white p-4">
        <h2 className="text-[13px] font-bold text-venflo-text mb-2">Unverified Checks</h2>
        {summary ? (
          unverified.length === 0 ? (
            <p className="text-[12px] text-venflo-text-soft">
              Every rule the engine evaluates produced a pass or fail result.
            </p>
          ) : (
            <ul className="list-disc pl-4 text-[12px] text-venflo-text-soft leading-relaxed">
              {unverified.map((c) => (
                <li key={c.rule_id}>{c.title}: {c.detail}</li>
              ))}
            </ul>
          )
        ) : (
          <p className="text-[12px] text-venflo-text-soft">
            Per-rule verification appears here after a compliance check is run.
          </p>
        )}
      </section>
    </div>
  );
}
