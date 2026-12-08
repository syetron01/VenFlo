import { useState, useMemo, useEffect, useRef } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchArticles, fetchOccupancyFactors, runCheckAsync, togglePinAsync } from '../../store/complianceSlice';
import { resolveApiUrl } from '../../api/client';
import { toast } from '../../utils/toast';
import {
  IconBuilding, IconDoor, IconFireExtinguisher,
  IconDocument, IconUser, IconX,
} from '../../components/icons/Icons';
import TablePagination, { pageSlice } from '../../components/TablePagination';
import {
  PageHeader, SearchField, TabStrip, Sheet, SheetHead, SheetSkeleton,
  StatusMargin, DotLabel, Pill, Empty, useSlashFocus,
} from './regParts';

/* ─────────────────────────────────────────────────────────────
   A code library is only useful if it answers the question the
   planner actually has: "and does my room pass this?"

   So the page is built as an inspection sheet rather than a feed.
   The row carries the verdict — a coloured margin stripe, the
   citation, the obligation, and how this layout measures up. The
   argument for the rule itself (the requirement, why it exists,
   how it is measured, the figure in force) opens in a dialog, so
   the shelf stays scannable and the reasoning stays one click
   away rather than one click wide.

   Rules the engine does not evaluate never borrow a verdict
   colour: a manual step must not read as covered.
   ───────────────────────────────────────────────────────────── */

const CHAPTER_ICON = {
  'Egress': IconDoor,
  'Building Design': IconBuilding,
  'Occupancy': IconUser,
  'Fire Systems': IconFireExtinguisher,
  'Permits & Filing': IconDocument,
};

/* How well each figure is verified against RA 9514 RIRR 2019.
   Mirrors backend/reference/bfp_ra9514_rules.json — a conservative
   in-house rule should never be mistaken for statute. */
const VERIFICATION = {
  confirmed: {
    label: 'Verified',
    // Raw values of the palette tokens (venflo-green, venflo-accent,
    // venflo-blue, venflo-red, venflo-gray-300). They stay hex because the
    // shared DotLabel and the provenance legend feed them to backgroundColor.
    dot: '#1E8E5A',
    text: 'text-venflo-green',
    chip: 'bg-venflo-green-tint text-venflo-green',
    note: 'Figure confirmed against RA 9514 RIRR 2019.',
  },
  partial: {
    label: 'Partly verified',
    dot: '#E0A82E',
    text: 'text-[#B87A14]',
    chip: 'bg-[#FDF3E0] text-[#B87A14]',
    note: 'The legal minimum and the figure VenFlo enforces differ — read the article before relying on either.',
  },
  'design-rule': {
    label: 'VenFlo design rule',
    dot: '#1A2B6D',
    text: 'text-venflo-blue',
    chip: 'bg-venflo-blue-tint text-venflo-blue',
    note: 'RA 9514 states the requirement without fixing a number. This threshold is VenFlo’s conservative reading of it.',
  },
  unverified: {
    label: 'Pending verification',
    dot: '#D33B3B',
    text: 'text-venflo-red',
    chip: 'bg-venflo-red-tint text-venflo-red',
    note: 'Not yet confirmed against the full RIRR text. Check it with your fire station before filing.',
  },
  reference: {
    label: 'Reference',
    dot: '#CDD1DC',
    text: 'text-venflo-text-soft',
    chip: 'bg-venflo-bg text-venflo-text-soft',
    note: 'Background reference — no numeric threshold to enforce.',
  },
};

const VERDICT = {
  pass: { label: 'Passing', tone: 'pass' },
  warn: { label: 'Warning', tone: 'warn' },
  fail: { label: 'Failing', tone: 'fail' },
};

const OPERATOR = { '>=': '≥', '<=': '≤', '>': '>', '<': '<', '=': '=' };
const UNIT = { meters: 'm', metres: 'm', 'sqm/person': 'sqm/pax' };

/* Which of the three plates this rule earns. `metric` is the join to an engine
   check, so it — not the presence of a number — decides whether the rule is
   covered. A rule like the exit count is enforced without a single figure: its
   requirement scales with occupant load. */
function gaugeParts(article) {
  const automated = !!article.metric;
  if (article.threshold == null) {
    return { state: automated ? 'derived' : 'site' };
  }
  // Two decimals for anything fractional, so the column aligns down a chapter
  // instead of stepping in and out (0.90 / 1.12 / 22.70 / 45).
  const raw = Number(article.threshold);
  return {
    state: 'figure',
    operator: OPERATOR[article.thresholdOperator] || article.thresholdOperator || '',
    value: Number.isInteger(raw) ? raw : raw.toFixed(2),
    unit: UNIT[article.thresholdUnit] || article.thresholdUnit || '',
  };
}

export default function RegulationsFireCode() {
  const dispatch = useDispatch();
  const { kbArticles, occupancyFactors, checkSummary, status, error } = useSelector((s) => s.compliance);
  const { projects } = useSelector((s) => s.projects);

  useEffect(() => {
    if (kbArticles.length === 0) dispatch(fetchArticles());
    if (occupancyFactors.length === 0) dispatch(fetchOccupancyFactors());
  }, [dispatch, kbArticles.length, occupancyFactors.length]);

  const [search, setSearch] = useState('');
  const [chapter, setChapter] = useState('All');
  const [projectId, setProjectId] = useState(null);

  const searchRef = useRef(null);
  useSlashFocus(searchRef);

  // The Compliance Guidelines checklist links straight to the article behind a
  // step (?article=12). Landing on a list of seventeen rules would waste that,
  // so the target opens and scrolls itself into view.
  const [searchParams] = useSearchParams();
  const focusId = Number(searchParams.get('article')) || null;

  /* Default to the project most likely to be on the planner's desk: the
     active one touched last. Only set once, so switching does not snap back. */
  useEffect(() => {
    if (projectId != null || projects.length === 0) return;
    const active = projects.filter((p) => p.Proj_Status === 'active');
    const pool = active.length ? active : projects;
    // Tie-break on id: several projects can share a null timestamp, and a sort
    // that leaves those ties to list order picks a different default on every
    // load, which reads as the page forgetting your choice.
    const newest = [...pool].sort((a, b) => {
      const diff = new Date(b.Proj_UpdatedAt || 0) - new Date(a.Proj_UpdatedAt || 0);
      return diff !== 0 ? diff : b.Proj_ID - a.Proj_ID;
    })[0];
    setProjectId(newest?.Proj_ID ?? null);
  }, [projects, projectId]);

  const project = projects.find((p) => p.Proj_ID === projectId) || null;
  const summary = projectId != null ? checkSummary[projectId] : null;

  /* Recheck the current project from this page, then report what the engine
     found. The result is kept per project so switching the selector does not
     show another project's verdict. */
  const [rechecking, setRechecking] = useState(false);
  const [recheckResult, setRecheckResult] = useState(null);

  const handleRecheck = async () => {
    if (projectId == null || rechecking) return;
    const targetId = projectId;
    setRechecking(true);
    try {
      const result = await dispatch(runCheckAsync(targetId)).unwrap();
      setRecheckResult({ projectId: targetId, summary: result.summary, at: new Date().toISOString() });
      const failing = (result.summary?.checks || []).filter((c) => c.status === 'fail').length;
      if (failing > 0) {
        toast.warning(`Recheck complete — ${failing} rule${failing === 1 ? '' : 's'} failing.`);
      } else {
        toast.success('Recheck complete — no failing rules found.');
      }
    } catch (err) {
      toast.error(typeof err === 'string' ? err : 'Could not recheck this project — is the backend running?');
    } finally {
      setRechecking(false);
    }
  };

  const recheckSummary = recheckResult?.projectId === projectId ? recheckResult.summary : summary;
  const recheckChecks = recheckSummary?.checks || [];
  const failingChecks = recheckChecks.filter((c) => c.status === 'fail');
  const warningChecks = recheckChecks.filter((c) => c.status === 'warn');
  const passingChecks = recheckChecks.filter((c) => c.status === 'pass');
  const hasRecheck = Boolean(recheckSummary);

  /* metric -> the engine's verdict on this project, for the margin on each row */
  const verdictByMetric = useMemo(() => {
    const map = {};
    (summary?.checks || []).forEach((c) => { map[c.metric] = c; });
    return map;
  }, [summary]);

  /* ---- Chapters, in the curated order the API returns ---- */
  const chapters = useMemo(() => {
    const seen = [];
    kbArticles.forEach((a) => { if (!seen.includes(a.chapter)) seen.push(a.chapter); });
    return seen.map((name) => ({
      name,
      count: kbArticles.filter((a) => a.chapter === name).length,
    }));
  }, [kbArticles]);

  /* ---- Filtering ---- */
  const query = search.trim().toLowerCase();
  const filtered = useMemo(() => kbArticles.filter((a) => {
    if (chapter !== 'All' && a.chapter !== chapter) return false;
    if (!query) return true;
    return [a.title, a.section, a.plainText, a.why, a.ruleTag, a.metric]
      .some((f) => f && f.toLowerCase().includes(query));
  }), [kbArticles, chapter, query]);

  const pinned = filtered.filter((a) => a.isPinned);
  const rest = filtered.filter((a) => !a.isPinned);

  /* Group the unpinned rules by chapter so the library reads as a walk
     through egress design rather than a flat list. */
  const grouped = useMemo(() => {
    const out = [];
    rest.forEach((a) => {
      const group = out.find((g) => g.chapter === a.chapter);
      if (group) group.articles.push(a);
      else out.push({ chapter: a.chapter, articles: [a] });
    });
    return out;
  }, [rest]);

  const loading = status === 'loading' && kbArticles.length === 0;
  const isFiltered = query !== '' || chapter !== 'All';

  /* A focused citation must be reachable: a filter that hides its chapter
     would leave the link landing on nothing. */
  useEffect(() => {
    if (focusId == null || kbArticles.length === 0) return;
    const target = kbArticles.find((a) => a.id === focusId);
    if (!target) return;
    setSearch('');
    setChapter('All');
  }, [focusId, kbArticles]);

  /* The rule whose detail is open, plus the row that opened it so focus can
     go back there on close. One dialog for the whole page: a modal per row
     would mount seventeen of them. */
  const [detail, setDetail] = useState(null);
  const openRule = (article, trigger) => setDetail({ article, trigger });
  const closeRule = () => setDetail(null);

  /* Landing from the Compliance Guidelines checklist (?article=12) asks for
     one specific rule, so open it rather than leaving the planner to find the
     row on a page of seventeen. */
  const autoOpenedRef = useRef(null);
  useEffect(() => {
    if (focusId == null || kbArticles.length === 0) return;
    if (autoOpenedRef.current === focusId) return;
    const target = kbArticles.find((a) => a.id === focusId);
    if (!target) return;
    autoOpenedRef.current = focusId;
    setDetail({ article: target, trigger: null });
  }, [focusId, kbArticles]);

  /* Resolve the open article against the live list so a pin toggle or a rule
     refresh is reflected without reopening the dialog. */
  const detailArticle = detail
    ? kbArticles.find((a) => a.id === detail.article.id) || detail.article
    : null;

  const clearFilters = () => { setSearch(''); setChapter('All'); };

  const tabs = [
    { key: 'All', label: 'All chapters', count: kbArticles.length },
    ...chapters.map((c) => ({ key: c.name, label: c.name, count: c.count })),
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Republic Act No. 9514 · 2019 Revised IRR"
        title="Fire Code References"
        lede="What the code asks for, why it asks, and the figure VenFlo enforces — in plain language. Each rule
          shows how your own layout measures up."
      />

      {/* Recheck a project against these rules from the reference itself, then
          report the engine's fresh verdict and what to do next. */}
      <section className="rounded-xl border border-venflo-border bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.16em] text-venflo-blue">
              Project check
            </p>
            <h2 className="mt-1 text-[15px] font-bold text-venflo-gray-900">
              Recheck a project against these rules
            </h2>
            <p className="mt-1 max-w-[62ch] text-[12px] leading-relaxed text-venflo-text-soft">
              Runs the same RA 9514 rule engine used by Constraint Analysis and updates each rule’s verdict below.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2">
              <span className="sr-only">Project to check</span>
              <select
                aria-label="Project to check"
                value={projectId ?? ''}
                onChange={(e) => {
                  setProjectId(e.target.value ? Number(e.target.value) : null);
                  setRecheckResult(null);
                }}
                disabled={projects.length === 0}
                className="h-10 max-w-[240px] rounded-lg border border-venflo-border bg-white px-3 text-[12.5px] text-venflo-gray-900 outline-none transition focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/30 disabled:opacity-60"
              >
                {projects.length === 0 ? (
                  <option value="">No projects yet</option>
                ) : (
                  projects.map((p) => (
                    <option key={p.Proj_ID} value={p.Proj_ID}>
                      {p.Proj_Name}
                    </option>
                  ))
                )}
              </select>
            </label>
            <button
              type="button"
              onClick={handleRecheck}
              disabled={projectId == null || rechecking}
              data-testid="fire-code-recheck"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-venflo-blue px-4 text-[12.5px] font-bold text-white transition-colors hover:bg-venflo-blue-light disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue focus-visible:ring-offset-2"
            >
              {rechecking && (
                <svg className="h-3.5 w-3.5 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" opacity="0.3" />
                  <path fill="currentColor" d="M4 12a8 8 0 018-8v3a5 5 0 00-5 5H4z" />
                </svg>
              )}
              {rechecking ? 'Checking…' : 'Recheck project'}
            </button>
          </div>
        </div>

        {projectId == null ? (
          <p className="mt-3 rounded-lg border border-dashed border-venflo-border bg-venflo-bg px-3.5 py-3 text-[12px] text-venflo-text-soft">
            Create a project first to check its layout against the fire code.
          </p>
        ) : hasRecheck ? (
          <div
            role="status"
            aria-live="polite"
            className={`mt-3 rounded-lg border px-3.5 py-3 ${
              failingChecks.length > 0
                ? 'border-venflo-red/30 bg-venflo-red-tint/60'
                : warningChecks.length > 0 || recheckSummary?.assessment_complete === false
                  ? 'border-venflo-accent/40 bg-venflo-accent-light/60'
                  : 'border-venflo-green/25 bg-venflo-green-tint/70'
            }`}
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span
                className={`text-[13px] font-bold ${
                  failingChecks.length > 0
                    ? 'text-venflo-red'
                    : warningChecks.length > 0 || recheckSummary?.assessment_complete === false
                      ? 'text-[#9A5B00]'
                      : 'text-venflo-green'
                }`}
              >
                {recheckSummary?.score != null ? `${recheckSummary.score}% compliance` : 'Recheck complete'}
              </span>
              <span className="text-[11.5px] text-venflo-text-soft">
                {passingChecks.length} passing · {warningChecks.length} needing review · {failingChecks.length} failing
              </span>
              {recheckResult?.at && recheckResult.projectId === projectId && (
                <span className="ml-auto font-mono text-[10.5px] text-venflo-text-soft">
                  Checked just now
                </span>
              )}
            </div>
            <p className="mt-1.5 text-[12px] leading-relaxed text-venflo-gray-700">
              {failingChecks.length > 0 ? (
                <>
                  This project does not yet follow every applicable rule. Open{' '}
                  <Link
                    to={`/planner/projects/${projectId}/compliance`}
                    className="rounded font-semibold text-venflo-blue underline decoration-venflo-blue/40 underline-offset-2 hover:decoration-venflo-blue focus:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue"
                  >
                    Constraint Analysis
                  </Link>{' '}
                  to see each failing measurement and fix it before filing.
                </>
              ) : warningChecks.length > 0 || recheckSummary?.assessment_complete === false ? (
                <>
                  No failing rule was reported, but some checks still need site verification or complete occupancy
                  inputs. Review them in{' '}
                  <Link
                    to={`/planner/projects/${projectId}/compliance`}
                    className="rounded font-semibold text-venflo-blue underline decoration-venflo-blue/40 underline-offset-2 hover:decoration-venflo-blue focus:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue"
                  >
                    Constraint Analysis
                  </Link>{' '}
                  before submitting.
                </>
              ) : (
                <>All evaluated rules pass. Continue with the submission checklist in Compliance Guidelines.</>
              )}
            </p>
          </div>
        ) : (
          <p className="mt-3 rounded-lg border border-venflo-border bg-venflo-bg px-3.5 py-3 text-[12px] text-venflo-text-soft">
            {project?.Proj_Name || 'This project'} has not been checked on this page yet. Recheck it to see which
            rules pass and which still need attention.
          </p>
        )}
      </section>

      <div className="space-y-3.5">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <SearchField
              inputRef={searchRef}
              value={search}
              onChange={setSearch}
              label="Search fire code references"
              placeholder="Search by rule, section, or what you are trying to fix — “aisle”, “exit width”, “how many exits”"
            />
          </div>
          <details className="relative flex-shrink-0">
            <summary
              aria-label="Where these rules come from"
              title="Where these rules come from"
              className="flex h-11 w-11 cursor-pointer list-none items-center justify-center rounded-lg border border-venflo-border bg-white text-venflo-text-soft transition-colors hover:border-venflo-blue/40 hover:text-venflo-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue [&::-webkit-details-marker]:hidden"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.7" />
                <path d="M9.6 9.2a2.5 2.5 0 114.2 1.9c-.8.7-1.5 1.2-1.5 2.4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                <circle cx="12" cy="16.8" r="1" fill="currentColor" />
              </svg>
            </summary>
            <div className="absolute right-0 top-full z-30 mt-2 w-[min(360px,calc(100vw-3rem))] rounded-xl border border-venflo-border bg-white p-4 shadow-[0_16px_40px_rgba(15,40,100,0.16)]">
              <p className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.16em] text-venflo-text-soft">
                Where these figures come from
              </p>
              <ProvenanceDetails />
            </div>
          </details>
        </div>
        {chapters.length > 0 && (
          <TabStrip tabs={tabs} active={chapter} onSelect={setChapter} ariaLabel="Filter by chapter" />
        )}
      </div>

      <div className="space-y-4">
        {loading && <SheetSkeleton />}

        {!loading && kbArticles.length === 0 && (
          <Empty
            title="No references loaded"
            body={error || 'The knowledge base is empty. Run the database migrations to seed the RA 9514 reference set.'}
          />
        )}

        {!loading && kbArticles.length > 0 && filtered.length === 0 && (
          <Empty
            title="Nothing matches that"
            body={`No rule mentions “${search || chapter}”. Try a shorter term, or open a different chapter.`}
            action={
              <button
                onClick={clearFilters}
                className="text-[12.5px] font-bold text-venflo-blue hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue rounded"
              >
                Show every chapter
              </button>
            }
          />
        )}

        {pinned.length > 0 && (
          <Sheet className="ring-1 ring-venflo-accent/25">
            <SheetHead icon={IconPinSolid} title="Pinned" meta={`${pinned.length}`} tone="solid" />
            <RuleList
              articles={pinned}
              verdictByMetric={verdictByMetric}
              hasProject={!!project}
              focusId={focusId}
              onTogglePin={(id) => dispatch(togglePinAsync(id))}
              onOpen={openRule}
            />
          </Sheet>
        )}

        {grouped.map((group) => (
          <Sheet key={group.chapter}>
            <SheetHead
              icon={CHAPTER_ICON[group.chapter] || IconDocument}
              title={group.chapter}
              meta={`${group.articles.length} ${group.articles.length === 1 ? 'rule' : 'rules'}`}
              tone="solid"
            />
            <RuleList
              articles={group.articles}
              verdictByMetric={verdictByMetric}
              hasProject={!!project}
              focusId={focusId}
              onTogglePin={(id) => dispatch(togglePinAsync(id))}
              onOpen={openRule}
            />
          </Sheet>
        ))}

        {/* Not while the library itself is empty — a populated quick reference
            under "No references loaded" reads as a half-broken page. */}
        {!isFiltered && !loading && kbArticles.length > 0 && (
          <OccupancyReference rows={occupancyFactors} />
        )}
      </div>

      {detailArticle && (
        <RuleDialog
          article={detailArticle}
          verdict={verdictByMetric[detailArticle.metric]}
          hasProject={!!project}
          returnFocus={detail.trigger}
          onClose={closeRule}
        />
      )}
    </div>
  );
}

/* ───────── The ledger ───────── */
function RuleList({ articles, verdictByMetric, hasProject, focusId, onTogglePin, onOpen }) {
  return (
    <div className="divide-y divide-venflo-border">
      {articles.map((a) => (
        <RuleRow
          key={a.id}
          article={a}
          verdict={verdictByMetric[a.metric]}
          hasProject={hasProject}
          focused={a.id === focusId}
          onTogglePin={() => onTogglePin(a.id)}
          onOpen={onOpen}
        />
      ))}
    </div>
  );
}

/* The row is the summary; the argument for the rule lives in the dialog, so
   nothing is lost by keeping the row to one line of title, one of citation
   and one of the engine's own measurement. */
function RuleRow({ article, verdict, hasProject, focused, onTogglePin, onOpen }) {
  const rowRef = useRef(null);
  const verification = VERIFICATION[article.verification] || VERIFICATION.reference;
  const automated = !!article.metric;
  const marginStatus = automated && hasProject ? verdict?.status : null;

  useEffect(() => {
    if (!focused || !rowRef.current) return;
    // The CSS reduced-motion guard cannot reach a scripted scroll, so honour it here.
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    rowRef.current.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
  }, [focused]);

  const open = () => onOpen(article, rowRef.current);

  return (
    <article
      ref={rowRef}
      role="button"
      tabIndex={0}
      aria-haspopup="dialog"
      aria-labelledby={`rule-row-title-${article.id}`}
      onClick={open}
      onKeyDown={(e) => {
        // Only the row itself activates it: a keypress inside the actions
        // menu must not also open the dialog behind it.
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
          e.preventDefault();
          open();
        }
      }}
      className={`group/row relative cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-venflo-blue ${
        focused ? 'bg-venflo-blue-tint/40' : 'hover:bg-[#FBFCFE]'
      }`}
    >
      <StatusMargin status={marginStatus} />

      <div className="flex items-start gap-2.5 px-3.5 sm:px-4 py-3">
        <div className="flex-1 min-w-0">
          <h3
            id={`rule-row-title-${article.id}`}
            className="text-[14.5px] font-bold text-venflo-gray-900 leading-snug group-hover/row:text-venflo-blue transition-colors"
          >
            {article.title}
          </h3>

          {/* Citation line: everything quoted, set in the mono face */}
          <div className="flex items-center gap-x-3 gap-y-1 mt-1.5 flex-wrap">
            <span className="font-mono text-[10.5px] text-venflo-text-soft tabular-nums">{article.section}</span>
            <span
              className={`text-[10.5px] font-bold uppercase tracking-[0.08em] ${
                article.compliance === 'mandatory' ? 'text-venflo-red' : 'text-venflo-blue'
              }`}
            >
              {article.compliance}
            </span>
            <DotLabel color={verification.dot} title={verification.note}>
              {verification.label}
            </DotLabel>
          </div>

          {verdict?.detail && hasProject && automated && (
            <p className="text-[11.5px] text-venflo-text-soft mt-1.5 leading-snug">{verdict.detail}</p>
          )}
        </div>

        {/* Verdict, then the row's own action — never the other way round:
            the status pill is the answer, the pin is machinery. */}
        <div className="flex items-center gap-1.5 flex-shrink-0 pt-0.5">
          <VerdictTag automated={automated} verdict={verdict} hasProject={hasProject} />
          <PinButton article={article} onTogglePin={onTogglePin} />
        </div>
      </div>
    </article>
  );
}

/* ───────── Row actions ─────────
   The pin is the only thing a row can do, so it is the button — no menu to
   open, no second click. Stops propagation so pinning never opens the dialog
   behind it. Pinned lights up in the theme colour; unpinned stays a ghost. */
function PinButton({ article, onTogglePin }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        // The row opens the dialog; pinning must not do both.
        e.stopPropagation();
        onTogglePin();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') e.stopPropagation();
      }}
      aria-pressed={article.isPinned}
      aria-label={article.isPinned ? `Unpin ${article.title}` : `Pin ${article.title}`}
      className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue ${
        article.isPinned
          ? 'bg-venflo-blue-tint text-venflo-blue ring-1 ring-venflo-blue/25'
          : 'text-venflo-gray-300 hover:bg-venflo-navy-tint hover:text-venflo-blue'
      }`}
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={article.isPinned ? 2.1 : 1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 17v5" />
        <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
      </svg>
    </button>
  );
}

/* ───────── The rule itself ─────────
   The same argument the inline expansion used to carry, in one place the page
   can focus-manage. Required sits next to measured so the comparison the
   planner came for is a glance, not mental arithmetic. */
function RuleDialog({ article, verdict, hasProject, returnFocus, onClose }) {
  const dialogRef = useRef(null);
  const verification = VERIFICATION[article.verification] || VERIFICATION.reference;
  const gauge = gaugeParts(article);
  const automated = !!article.metric;

  const required = gauge.state === 'figure'
    ? `${gauge.operator}${gauge.value}${gauge.unit ? ` ${gauge.unit}` : ''}`
    : null;
  const measured = automated && hasProject ? (verdict?.detail || null) : null;

  useEffect(() => { dialogRef.current?.focus(); }, []);

  /* Scroll lock: the dialog is short, but the library behind it is long and
     scrolling it out from under the modal loses the planner's place. */
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, []);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  /* Focus belongs back on the row that opened this, not at the top of the page. */
  useEffect(() => () => { returnFocus?.focus?.(); }, [returnFocus]);

  /* Tab stays inside the dialog. The page behind it is still rendered, so a
     focus ring that wanders back there leaves the planner driving a form they
     cannot see. The dialog itself carries tabIndex -1 and is excluded here. */
  useEffect(() => {
    const node = dialogRef.current;
    if (!node) return undefined;
    const onTab = (e) => {
      if (e.key !== 'Tab') return;
      const focusable = node.querySelectorAll(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    node.addEventListener('keydown', onTab);
    return () => node.removeEventListener('keydown', onTab);
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center sm:p-6">
      {/* Navy-tinted scrim derived from the theme's darkest brand value, so it
          follows the accent theme instead of being a fixed black. */}
      <div
        className="absolute inset-0 backdrop-blur-[3px]"
        style={{ backgroundColor: 'color-mix(in srgb, var(--color-venflo-blue-dark) 55%, transparent)' }}
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`rule-dialog-title-${article.id}`}
        tabIndex={-1}
        className="relative z-10 flex w-[calc(100vw-24px)] max-w-[720px] flex-col overflow-hidden rounded-lg bg-white outline-none"
        style={{
          maxHeight: '90vh',
          boxShadow:
            '0 2px 6px color-mix(in srgb, var(--color-venflo-blue-dark) 12%, transparent), 0 28px 72px color-mix(in srgb, var(--color-venflo-blue-dark) 38%, transparent)',
        }}
      >
        {/* ── Header — fixed. Title first, metadata beneath it, verdict and
            close parked at the top-right so the reading order is
            name → citation → verdict. ── */}
        <div className="flex shrink-0 items-start border-b border-venflo-border px-6 pb-4 pt-6">
          <div className="min-w-0 flex-1">
            <h2
              id={`rule-dialog-title-${article.id}`}
              className="text-[16px] font-bold leading-snug text-venflo-blue"
            >
              {article.title}
            </h2>

            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <span className="font-mono text-[10.5px] text-venflo-text-soft">{article.section}</span>

              <span
                className={`rounded-sm px-2 py-[2px] text-[10.5px] font-bold uppercase tracking-[0.08em] ${
                  article.compliance === 'mandatory'
                    ? 'bg-venflo-red-tint text-venflo-red'
                    : 'bg-venflo-navy-tint text-venflo-blue'
                }`}
              >
                {article.compliance}
              </span>

              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${verification.text}`}
                title={verification.note}
              >
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: verification.dot }}
                />
                {verification.label}
              </span>
            </div>
          </div>

          <div className="ml-4 flex shrink-0 items-center gap-2">
            <DialogStatus automated={automated} verdict={verdict} hasProject={hasProject} />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-venflo-gray-100 text-venflo-gray-700 transition-colors hover:bg-venflo-gray-200 hover:text-venflo-blue focus:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue focus-visible:ring-offset-2"
            >
              <IconX size={16} />
            </button>
          </div>
        </div>

        {/* ── Body — the only scrolling region. ── */}
        <div
          className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 py-5 [scrollbar-color:var(--color-venflo-gray-300)_transparent] [scrollbar-width:thin] [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-venflo-gray-300 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar]:w-2"
        >
          {(required || measured) && (
            <div className="grid grid-cols-1 gap-4 rounded-md border border-venflo-border px-4 py-3 sm:grid-cols-2">
              {required && <Measure label="Required" value={required} mono />}
              {measured && <Measure label="Measured" value={measured} />}
            </div>
          )}

          <p className="text-[12.5px] leading-relaxed text-venflo-text">{article.plainText}</p>

          {article.why && <Detail label="Why it exists">{article.why}</Detail>}
          {article.howChecked && (
            <Detail label={automated ? 'How VenFlo measures it' : 'Not automated in v1'} variant="callout">
              {article.howChecked}
            </Detail>
          )}

          <div className="flex flex-wrap items-center gap-3">
            {article.ruleTag && <SegmentedTag value={article.ruleTag} />}
            {article.ruleVersion != null && (
              <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-venflo-text-soft tabular-nums">
                rule v{article.ruleVersion}
              </span>
            )}
          </div>
        </div>

        {/* ── Footer — fixed provenance band. ── */}
        <div className="shrink-0 border-t border-venflo-border bg-venflo-bg px-6 py-4">
          <p className="text-[11px] leading-relaxed text-venflo-text-soft">
            {verification.note}
            {article.sourceUrl && (
              <>
                {' '}
                <a
                  href={resolveApiUrl(article.sourceUrl)}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded font-semibold text-venflo-blue underline underline-offset-2 decoration-venflo-blue/40 transition-colors hover:decoration-venflo-blue focus:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue focus-visible:ring-offset-2"
                >
                  Open the source document &rarr;
                </a>
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}

/* The header verdict. Same geometry as the spec — 11px bold, .06em, 5px 12px,
   fully rounded — in the palette the rule pills already use, so the header can
   never drift from the rows. The neutral states get a real plate: they used to
   be grey-on-white and effectively invisible. */
const STATUS_BASE = 'inline-flex items-center whitespace-nowrap rounded-full px-3 py-[5px] text-[11px] font-bold uppercase tracking-[0.06em]';
const STATUS_NEUTRAL = `${STATUS_BASE} bg-venflo-navy-tint text-venflo-gray-700`;

function DialogStatus({ automated, verdict, hasProject }) {
  if (!automated) {
    return (
      <span className={STATUS_NEUTRAL} title="VenFlo does not evaluate this rule — verify it on site.">
        manual
      </span>
    );
  }
  if (!hasProject) return null;
  if (!verdict) return <span className={STATUS_NEUTRAL}>not checked</span>;

  const tone = {
    pass: 'bg-venflo-green-tint text-venflo-green',
    warn: 'bg-[#FDF3E0] text-[#B87A14]',
    fail: 'bg-venflo-red-tint text-venflo-red',
  }[verdict.status] || 'bg-[#FDF3E0] text-[#B87A14]';

  const meta = VERDICT[verdict.status] || VERDICT.warn;
  return <span className={`${STATUS_BASE} ${tone}`} title={verdict.detail}>{meta.label}</span>;
}

/* The rule's headline value as a segmented readout. Split on the separators
   already in the string and on the trailing unit word, so "2 / 3 / 4 Exits"
   becomes 2 | 3 | 4 | Exits without a character being added or lost. */
function SegmentedTag({ value }) {
  const parts = String(value).split(/\s+\/\s+/).filter(Boolean);
  const tail = (parts.pop() || '').trim().split(/\s+/).filter(Boolean);
  const unit = tail.length > 1 ? tail.pop() : '';
  const cells = [...parts];
  if (tail.length) cells.push(tail.join(' '));

  return (
    <span className="inline-flex overflow-hidden rounded-md border border-venflo-gray-300 font-mono text-[11px] font-semibold uppercase text-venflo-blue">
      {cells.map((cell, i) => (
        <span key={`${cell}-${i}`} className={`px-3 py-2 ${i > 0 ? 'border-l border-venflo-gray-300' : ''}`}>
          {cell}
        </span>
      ))}
      {unit && (
        <span className="border-l border-venflo-gray-300 bg-venflo-navy-tint px-3 py-2">{unit}</span>
      )}
    </span>
  );
}

function Measure({ label, value, mono = false }) {
  return (
    <div className="min-w-0">
      <p className="mb-1.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.16em] text-venflo-text-soft">
        {label}
      </p>
      <p
        className={`break-words text-[12.5px] leading-relaxed ${
          mono ? 'font-mono font-semibold text-venflo-blue tabular-nums' : 'text-venflo-text'
        }`}
      >
        {value}
      </p>
    </div>
  );
}

/* Two section treatments, because the two sections do different jobs:
   "Why it exists" is narrative and gets a margin bar; "How VenFlo measures
   it" is method and gets a tinted card so the eye can find it while scanning. */
function Detail({ label, children, variant = 'accent' }) {
  if (variant === 'callout') {
    return (
      <div className="rounded-md bg-venflo-navy-tint px-4 py-3.5">
        <p className="mb-1.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.16em] text-venflo-blue">
          {label}
        </p>
        <p className="text-[12.5px] leading-relaxed text-venflo-text">{children}</p>
      </div>
    );
  }
  return (
    <div className="flex gap-3">
      <span
        aria-hidden="true"
        className="w-1 shrink-0 self-stretch rounded-full bg-venflo-gray-300"
      />
      <div className="min-w-0">
        <p className="mb-1.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.16em] text-venflo-text-soft">
          {label}
        </p>
        <p className="text-[12.5px] leading-relaxed text-venflo-text-soft">{children}</p>
      </div>
    </div>
  );
}

/* Four honest states, never a green tick the layout did not earn.
   Rows only: the dialog renders its own pill geometry via DialogStatus. */
function VerdictTag({ automated, verdict, hasProject }) {
  if (!automated) {
    return (
      <span
        className="hidden sm:inline-flex items-center font-mono text-[9.5px] font-semibold uppercase tracking-[0.12em] text-venflo-text-soft"
        title="VenFlo does not evaluate this rule — verify it on site."
      >
        manual
      </span>
    );
  }
  if (!hasProject) return null;
  if (!verdict) {
    return (
      <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.12em] text-venflo-gray-300 whitespace-nowrap">
        not checked
      </span>
    );
  }
  const meta = VERDICT[verdict.status] || VERDICT.warn;
  return <Pill tone={meta.tone} title={verdict.detail}>{meta.label}</Pill>;
}

function IconPinSolid({ size = 14, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M12 2L3 7v6c0 5 4 8.5 9 9 5-.5 9-4 9-9V7l-9-5z" />
    </svg>
  );
}

/* ───────── Occupant load quick reference ─────────
   Rows come from the rules the engine reads, so an admin who edits a
   load factor moves this table with it. */
function OccupancyReference({ rows }) {
  const [page, setPage] = useState(1);
  if (!rows || rows.length === 0) return null;
  const pagedRows = pageSlice(rows, page);
  return (
    <Sheet>
      <div className="bg-venflo-blue px-4 sm:px-5 py-4 border-b border-venflo-blue text-white">
        <h2 className="text-[14px] font-bold text-white">Occupant load at a glance</h2>
        <p className="text-[11.5px] text-white/70 mt-1 leading-relaxed">
          How the room is used decides the factor, not how big it is — these are the rules in force, so edit them in Fire Code Rules and this table moves with them.
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-[12.5px] min-w-[520px]">
          <thead>
            <tr className="bg-[#FAFBFD] text-venflo-text-soft text-left border-b border-venflo-border">
              <th className="px-5 py-2.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em]">Classification</th>
              <th className="px-5 py-2.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-right">Floor area / person</th>
              <th className="px-5 py-2.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-right">Exit width</th>
              <th className="px-5 py-2.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em]">Level</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-venflo-border">
            {pagedRows.map((row) => (
              <tr key={row.code} className="align-top hover:bg-[#FBFCFE] transition-colors">
                <td className="px-5 py-3">
                  <p className="font-semibold text-venflo-gray-900">{row.label}</p>
                  <p className="text-[11.5px] text-venflo-text-soft mt-0.5 max-w-[38ch] leading-relaxed">{row.description}</p>
                </td>
                <td className="px-5 py-3 font-mono tabular-nums text-venflo-gray-900 font-semibold whitespace-nowrap text-right">
                  {row.areaPerPerson.toFixed(2)} <span className="text-venflo-text-soft font-normal">sqm</span>
                </td>
                <td className="px-5 py-3 font-mono tabular-nums text-venflo-text-soft whitespace-nowrap text-right">
                  {row.exitWidthMm != null ? `${row.exitWidthMm} mm` : '—'}
                </td>
                <td className="px-5 py-3">
                  {/* Obligation, not a verdict — the tinted verdict colours are
                      reserved for what the engine actually found. */}
                  <Pill tone={row.complianceLevel === 'mandatory' ? 'neutral' : 'quiet'}>
                    {row.complianceLevel}
                  </Pill>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <TablePagination page={page} total={rows.length} onPageChange={setPage} />
      </div>
    </Sheet>
  );
}

/* ───────── Provenance details ─────────
   The library carries figures of four different standings. Saying which is
   which is the difference between a reference and an assertion — surfaced
   from the help button beside the search field. */
function ProvenanceDetails() {
  const order = ['confirmed', 'partial', 'design-rule', 'unverified'];
  return (
    <>
      <p className="text-[11.5px] text-venflo-text-soft leading-relaxed mt-2.5">
        Every rule carries one of these standings. Not all of them are statute.
      </p>
      <ul className="mt-3 space-y-3">
        {order.map((key) => (
          <li key={key} className="flex gap-2.5">
            <span
              className="w-[6px] h-[6px] rounded-full flex-shrink-0 mt-[5px]"
              style={{ backgroundColor: VERIFICATION[key].dot }}
            />
            <div>
              <p className="text-[11.5px] font-bold text-venflo-gray-900">{VERIFICATION[key].label}</p>
              <p className="text-[11px] text-venflo-text-soft leading-relaxed mt-0.5">{VERIFICATION[key].note}</p>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
