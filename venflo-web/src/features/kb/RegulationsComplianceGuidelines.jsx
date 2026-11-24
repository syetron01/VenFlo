import { useEffect, useState, useMemo, useRef } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchGuidelines, toggleGuidelineItemAsync } from '../../store/complianceSlice';
import { fetchProjects } from '../../store/projectSlice';
import { kbApi } from '../../api/endpoints';
import { toast } from '../../utils/toast';
import { IconDownload, IconArrowRight, IconAward } from '../../components/icons/Icons';
import { formatDate } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import {
  PageHeader, SearchField, TabStrip, Sheet, SheetSkeleton,
  StatusMargin, Pill, Chevron, Empty, useSlashFocus,
} from './regParts';

/* ─────────────────────────────────────────────────────────────
   Filing an event layout with the BFP is a sequence: you cannot
   book the inspection before the plan is cleared, and you cannot
   apply for clearance before the occupancy is classified. The
   stage numbering encodes that order rather than decorating the
   list — and every step names who has to do it, because half of
   them are not the planner's own work.

   Same sheet-and-margin language as the Fire Code references: a
   stage is one sheet, a step is one ruled row, and the margin
   carries whether it is closed out.
   ───────────────────────────────────────────────────────────── */

const FILTERS = [
  { key: 'all', label: 'Everything' },
  { key: 'open', label: 'Outstanding' },
  { key: 'done', label: 'Done' },
];

const OWNER_COLOR = {
  'Planner': '#1A2B6D',
  'Venue engineer': '#B87A14',
  'BFP': '#D33B3B',
};

const STAGE_TONE = { complete: 'pass', progress: 'warn', todo: 'quiet' };
const STATUS_LABEL = { complete: 'Complete', progress: 'In progress', todo: 'Not started' };

export default function RegulationsComplianceGuidelines() {
  const dispatch = useDispatch();
  const [searchParams, setSearchParams] = useSearchParams();
  const { guidelineStages, error } = useSelector((s) => s.compliance);
  const { projects, status: projectsStatus } = useSelector((s) => s.projects);

  const paramProjectId = searchParams.get('projectId');
  const [selectedProjectId, setSelectedProjectId] = useState(() => {
    if (paramProjectId && Number.isFinite(Number(paramProjectId))) return Number(paramProjectId);
    return null;
  });

  useEffect(() => {
    if (projects.length === 0 && projectsStatus === 'idle') {
      dispatch(fetchProjects());
    }
  }, [dispatch, projects.length, projectsStatus]);

  useEffect(() => {
    if (paramProjectId && Number.isFinite(Number(paramProjectId))) {
      const parsed = Number(paramProjectId);
      if (projects.some((p) => p.Proj_ID === parsed)) {
        setSelectedProjectId(parsed);
        return;
      }
    }
    if (projects.length > 0 && (selectedProjectId == null || !projects.some((p) => p.Proj_ID === selectedProjectId))) {
      setSelectedProjectId(projects[0].Proj_ID);
    }
  }, [paramProjectId, projects, selectedProjectId]);

  useEffect(() => {
    dispatch(fetchGuidelines(selectedProjectId));
  }, [dispatch, selectedProjectId]);

  const selectedProject = useMemo(
    () => projects.find((p) => p.Proj_ID === selectedProjectId) || null,
    [projects, selectedProjectId]
  );

  const handleSelectProject = (nextId) => {
    const parsed = nextId ? Number(nextId) : null;
    setSelectedProjectId(parsed);
    const nextParams = new URLSearchParams(searchParams);
    if (parsed != null) nextParams.set('projectId', String(parsed));
    else nextParams.delete('projectId');
    setSearchParams(nextParams, { replace: true });
  };

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');

  const searchRef = useRef(null);
  useSlashFocus(searchRef);

  const allItems = useMemo(
    () => guidelineStages.flatMap((s) => s.items.map((i) => ({ ...i, stage: s.stage, stageId: s.id }))),
    [guidelineStages]
  );
  const doneCount = allItems.filter((i) => i.done).length;
  const total = allItems.length;
  // 0/0 is not 0% — it is "nothing loaded", and the old page rendered it as NaN%.
  const progress = total === 0 ? 0 : Math.round((doneCount / total) * 100);

  const nextUp = allItems.find((i) => !i.done) || null;

  /* Outstanding work grouped by who owns it — what you can act on yourself
     versus what you have to chase someone else for. */
  const outstandingByOwner = useMemo(() => {
    const map = new Map();
    allItems.filter((i) => !i.done).forEach((i) => {
      const owner = i.owner || 'Unassigned';
      map.set(owner, (map.get(owner) || 0) + 1);
    });
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [allItems]);

  /* The selected project (or nearest upcoming event) sets the deadline. */
  const nextEvent = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (selectedProject?.Proj_EventDate) {
      const date = new Date(`${selectedProject.Proj_EventDate}T00:00:00`);
      if (!Number.isNaN(date.getTime())) {
        const days = Math.round((date - today) / 86400000);
        return { project: selectedProject, date, days };
      }
    }
    const upcoming = projects
      .filter((p) => p.Proj_EventDate && p.Proj_Status !== 'completed')
      .map((p) => ({ project: p, date: new Date(`${p.Proj_EventDate}T00:00:00`) }))
      .filter((e) => !Number.isNaN(e.date.getTime()) && e.date >= today)
      .sort((a, b) => a.date - b.date);
    if (upcoming.length === 0) return null;
    const { project, date } = upcoming[0];
    const days = Math.round((date - today) / 86400000);
    return { project, date, days };
  }, [projects, selectedProject]);

  const query = search.trim().toLowerCase();
  const visibleStages = useMemo(() => guidelineStages.map((stage) => {
    const items = stage.items.filter((item) => {
      if (filter === 'open' && item.done) return false;
      if (filter === 'done' && !item.done) return false;
      if (!query) return true;
      return [item.text, item.detail, item.owner, stage.stage]
        .some((f) => f && f.toLowerCase().includes(query));
    });
    return { ...stage, visibleItems: items };
  }).filter((s) => s.visibleItems.length > 0), [guidelineStages, filter, query]);

  const handleToggle = (stageId, itemId) => {
    dispatch(toggleGuidelineItemAsync({ stageId, itemId, projId: selectedProjectId }));
  };

  const isFiltered = query !== '' || filter !== 'all';

  const tabs = FILTERS.map((f) => ({
    key: f.key,
    label: f.label,
    count: f.key === 'all' ? total : f.key === 'open' ? total - doneCount : doneCount,
  }));

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="BFP filing path · RA 9514"
        title="Compliance Guidelines"
        lede="Five stages from classifying the occupancy to holding the certificate, in the order the Bureau
          of Fire Protection expects them. Each step says what it involves, who has to do it, and which rule
          governs it."
        aside={<ProgressSummary stages={guidelineStages} done={doneCount} total={total} progress={progress} />}
      />

      <div className="space-y-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-[240px]">
            <SearchField
              inputRef={searchRef}
              value={search}
              onChange={setSearch}
              label="Search the compliance checklist"
              placeholder="Search steps — “extinguisher”, “FSEC”, “assembly point”"
            />
          </div>
          {projects.length > 0 && (
            <label className="flex items-center gap-2 bg-white border border-venflo-border rounded-lg px-3 h-10">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-venflo-text-soft">
                Project
              </span>
              <select
                value={selectedProjectId ?? ''}
                onChange={(e) => handleSelectProject(e.target.value)}
                aria-label="Checklist project"
                className="text-[12.5px] font-semibold text-venflo-gray-900 bg-transparent outline-none max-w-[220px]"
              >
                {projects.map((p) => (
                  <option key={p.Proj_ID} value={p.Proj_ID}>
                    {p.Proj_Name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {guidelineStages.length > 0 && (
          <TabStrip tabs={tabs} active={filter} onSelect={setFilter} ariaLabel="Filter steps by state" />
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5 items-start">
        <div className="space-y-4">
          {guidelineStages.length === 0 && !error && <SheetSkeleton rows={4} />}

          {guidelineStages.length === 0 && error && (
            <Empty
              title="No checklist loaded"
              body={error || 'Run the database migrations to seed the BFP filing checklist.'}
            />
          )}

          {guidelineStages.length > 0 && visibleStages.length === 0 && (
            <Empty
              title={filter === 'open' ? 'Nothing outstanding' : 'Nothing matches that'}
              body={
                filter === 'open'
                  ? 'Every step on the checklist is ticked off. Export the audit and file it.'
                  : `No step mentions “${search}”. Try a shorter term.`
              }
              action={
                isFiltered && (
                  <button
                    onClick={() => { setSearch(''); setFilter('all'); }}
                    className="text-[12.5px] font-bold text-venflo-blue hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue rounded"
                  >
                    Show every step
                  </button>
                )
              }
            />
          )}

          {visibleStages.map((stage) => (
            <StageSheet
              key={stage.id}
              stage={stage}
              index={guidelineStages.findIndex((s) => s.id === stage.id) + 1}
              onToggle={handleToggle}
            />
          ))}
        </div>

        {/* ── Right rail ── */}
        <div className="lg:sticky lg:top-6 self-start space-y-4 lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto lg:pr-0.5">
          <NextUpPanel nextUp={nextUp} onToggle={handleToggle} total={total} />
          <FilingPanel
            outstandingByOwner={outstandingByOwner}
            nextEvent={nextEvent}
            selectedProject={selectedProject}
            total={total}
          />
        </div>
      </div>
    </div>
  );
}

/* ───────── Progress ─────────
   One segment per stage, filled by how much of that stage is closed out.
   A single bar would say how far along you are; this says where you are. */
function ProgressSummary({ stages, done, total, progress }) {
  return (
    <div className="bg-venflo-blue border border-venflo-blue rounded-xl p-4 text-white shadow-[0_10px_24px_-14px_color-mix(in_srgb,var(--color-venflo-blue)_70%,transparent)] lg:w-[300px]">
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.16em] text-white/70">
          Filing progress
        </p>
        <p className="font-mono text-[11px] tabular-nums text-white/70">
          <span className="font-semibold text-white">{done}</span>/{total} steps
        </p>
      </div>

      <div className="flex gap-1 mt-2.5" role="progressbar" aria-valuenow={progress} aria-valuemin={0}
        aria-valuemax={100} aria-label="Checklist progress">
        {stages.length === 0 ? (
          <div className="flex-1 h-2 rounded-full bg-white/20" />
        ) : (
          stages.map((s) => {
            const stageDone = s.items.filter((i) => i.done).length;
            const pct = s.items.length === 0 ? 0 : (stageDone / s.items.length) * 100;
            const color = pct === 100 ? '#1E8E5A' : pct > 0 ? '#E0A82E' : '#EEF0F4';
            return (
              <div key={s.id} className="flex-1 h-2 rounded-full bg-white/20 overflow-hidden" title={`${s.stage} — ${stageDone}/${s.items.length}`}>
                <div className="h-2 rounded-full reg-bar" style={{ width: `${Math.max(pct, pct > 0 ? 12 : 0)}%`, backgroundColor: color }} />
              </div>
            );
          })
        )}
      </div>

      <p className="text-[11.5px] text-white/75 mt-2.5 leading-snug">
        {total === 0
          ? 'No steps loaded yet.'
          : done === total
            ? 'Every stage is closed out — export the audit and file it.'
            : `${stages.filter((s) => s.status === 'complete').length} of ${stages.length} stages closed out.`}
      </p>
    </div>
  );
}

/* ───────── Stage sheet ─────────
   The number is the filing order, not decoration: you cannot book the
   inspection before the plan is cleared. */
function StageSheet({ stage, index, onToggle }) {
  const complete = stage.status === 'complete';
  const doneCount = stage.items.filter((i) => i.done).length;

  return (
    <Sheet>
      <div className="flex items-start gap-3.5 px-4 sm:px-5 py-4 border-b border-venflo-border bg-venflo-blue-tint/70">
        <div
          className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 font-mono text-[13px] font-semibold tabular-nums border bg-venflo-blue border-venflo-blue text-white"
        >
          {complete ? (
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M7 13l3 3 7-7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          ) : (
            index
          )}
          <span className="sr-only">{complete ? `Stage ${index}, complete` : `Stage ${index}`}</span>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <h2 className="text-[14.5px] font-bold text-venflo-gray-900 leading-snug">{stage.stage}</h2>
            <div className="flex items-center gap-2 flex-shrink-0">
              <span className="font-mono text-[10.5px] tabular-nums text-venflo-text-soft">
                {doneCount}/{stage.items.length}
              </span>
              <Pill tone={STAGE_TONE[stage.status] || 'quiet'}>
                {STATUS_LABEL[stage.status] || stage.status}
              </Pill>
            </div>
          </div>
          <p className="text-[12px] text-venflo-text-soft mt-1 leading-relaxed max-w-[64ch]">{stage.description}</p>
        </div>
      </div>

      <ul className="divide-y divide-venflo-border">
        {stage.visibleItems.map((item) => (
          <ChecklistItem key={item.itemId} item={item} onToggle={() => onToggle(stage.id, item.itemId)} />
        ))}
      </ul>
    </Sheet>
  );
}

/* ───────── Checklist item ───────── */
function ChecklistItem({ item, onToggle }) {
  const [open, setOpen] = useState(false);
  const hasDetail = !!(item.detail || item.articleId);
  const ownerColor = OWNER_COLOR[item.owner] || '#6B7280';

  return (
    <li className="relative hover:bg-[#FBFCFE] transition-colors">
      <StatusMargin status={item.done ? 'done' : 'open'} />
      <div className="flex items-start gap-3 px-3.5 sm:px-5 py-3">
        <button
          onClick={onToggle}
          role="checkbox"
          aria-checked={item.done}
          className="flex items-start gap-3 flex-1 min-w-0 text-left group focus:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue rounded"
        >
          {item.done ? (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" className="flex-shrink-0 mt-px" aria-hidden="true">
              <circle cx="12" cy="12" r="10" fill="#E7F5EE" stroke="#1E8E5A" strokeWidth="1.4" />
              <path d="M8 12l3 3 5-5" stroke="#1E8E5A" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          ) : (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" className="flex-shrink-0 mt-px" aria-hidden="true">
              <circle cx="12" cy="12" r="10" stroke="#CDD1DC" strokeWidth="1.4" className="group-hover:stroke-[#1A2B6D]" />
            </svg>
          )}
          <span
            className={`text-[13px] leading-snug ${
              item.done ? 'text-venflo-text-soft line-through' : 'text-venflo-gray-900 font-medium'
            }`}
          >
            {item.text}
          </span>
        </button>

        {/* Who owns the step stays visible at every width — half of these are
            not the planner's own work, so it is not a detail to drop on mobile. */}
        {item.owner && (
          <span
            className="flex-shrink-0 inline-flex items-center gap-1.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.1em] mt-[3px]"
            style={{ color: ownerColor }}
          >
            <span className="w-[6px] h-[6px] rounded-full flex-shrink-0" style={{ backgroundColor: ownerColor }} />
            <span className="hidden sm:inline">{item.owner}</span>
            <span className="sr-only sm:hidden">Owner: {item.owner}</span>
          </span>
        )}

        {/* Steps without a detail still hold the column, so the owner labels
            line up down the stage instead of stepping in and out. */}
        {hasDetail ? (
          <button
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            aria-label={open ? `Hide details for ${item.text}` : `Show details for ${item.text}`}
            className="flex-shrink-0 w-[21px] flex justify-center text-venflo-gray-300 hover:text-venflo-blue py-1 -my-0.5 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue transition-colors"
          >
            <Chevron open={open} />
          </button>
        ) : (
          <span className="flex-shrink-0 w-[21px]" aria-hidden="true" />
        )}
      </div>

      {open && hasDetail && (
        <div className="pl-[30px] sm:pl-[46px] pr-4 pb-3.5 -mt-1 space-y-2">
          {item.detail && (
            <p className="text-[12px] text-venflo-text-soft leading-relaxed max-w-[64ch]">{item.detail}</p>
          )}
          {item.articleId && (
            <Link
              to={`/planner/regulations/fire-codes?article=${item.articleId}`}
              className="inline-flex items-center gap-1.5 text-[11.5px] font-bold text-venflo-blue hover:underline"
            >
              {item.articleTitle || 'Read the governing rule'}
              <IconArrowRight size={12} />
            </Link>
          )}
        </div>
      )}
    </li>
  );
}

/* ───────── Right rail: the one thing to do next ───────── */
function NextUpPanel({ nextUp, onToggle, total }) {
  if (total === 0) return null;

  if (!nextUp) {
    return (
      <div className="bg-venflo-green-tint border border-venflo-green/30 rounded-xl p-5">
        <p className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.16em] text-venflo-green/70">
          Checklist clear
        </p>
        <h2 className="text-[15px] font-bold text-venflo-green mt-2">Ready to file</h2>
        <p className="text-[12px] text-venflo-text-soft mt-1.5 leading-relaxed">
          Every step is ticked off. Export the preliminary RA 9514 report from Violation Check for reference
          prior to scheduling official BFP inspection.
        </p>
      </div>
    );
  }

  return (
    <div className="bg-venflo-blue rounded-xl p-5 text-white">
      <p className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.16em] text-white/55">Next up</p>
      <h2 className="text-[15px] font-bold mt-2 leading-snug">{nextUp.text}</h2>
      <p className="font-mono text-[10.5px] text-white/60 mt-2">
        {nextUp.stage}
        {nextUp.owner && ` · ${nextUp.owner}`}
      </p>
      {nextUp.detail && (
        <p className="text-[11.5px] text-white/70 leading-relaxed mt-2.5">{nextUp.detail}</p>
      )}
      <button
        onClick={() => onToggle(nextUp.stageId, nextUp.itemId)}
        className="w-full bg-white text-venflo-blue text-[13px] font-bold h-10 rounded-lg hover:bg-white/90 transition-colors mt-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
      >
        Mark it done
      </button>
    </div>
  );
}

/* ───────── Right rail: filing status ───────── */
function FilingPanel({ outstandingByOwner, nextEvent, selectedProject, total }) {
  const dtPrefs = useDateTimePrefs();
  const [downloading, setDownloading] = useState(false);

  const downloadChecklist = async () => {
    if (downloading || total === 0) return;
    setDownloading(true);
    try {
      const slug = selectedProject?.Proj_Name
        ? selectedProject.Proj_Name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
        : 'account';
      await kbApi.downloadGuidelinesPdf(
        selectedProject?.Proj_ID ?? null,
        `venflo-compliance-checklist-${slug || 'project'}.pdf`
      );
    } catch (err) {
      toast.error(err?.message || 'Could not download the compliance checklist PDF.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-venflo-border overflow-hidden">
      <div className="px-5 py-4 border-b border-venflo-border">
        <h2 className="text-[14px] font-bold text-venflo-gray-900">Filing status</h2>
        <p className="text-[11.5px] text-venflo-text-soft mt-0.5 leading-relaxed">
          {selectedProject
            ? `Checklist progress for “${selectedProject.Proj_Name}” is saved per project.`
            : 'Create a project to track BFP filing steps separately per layout.'}
        </p>
      </div>

      <div className="px-5 py-4 space-y-4">
        {nextEvent ? (
          <div>
            <p className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.16em] text-venflo-text-soft">
              Nearest event
            </p>
            <p className="text-[13px] font-bold text-venflo-gray-900 mt-1.5 leading-snug">
              {nextEvent.project.Proj_Name}
            </p>
            <p className="font-mono text-[10.5px] text-venflo-text-soft mt-1 tabular-nums">
                {formatDate(nextEvent.project.Proj_EventDate, dtPrefs)}
              {' · '}
              <span className={nextEvent.days <= 14 ? 'text-venflo-red font-semibold' : 'font-semibold'}>
                {nextEvent.days === 0 ? 'today' : `${nextEvent.days} day${nextEvent.days === 1 ? '' : 's'} away`}
              </span>
            </p>
          </div>
        ) : (
          <p className="text-[11.5px] text-venflo-text-soft leading-relaxed">
            No upcoming event dated yet. Set an event date on a project and it will show here as the deadline
            this checklist is working toward.
          </p>
        )}

        {outstandingByOwner.length > 0 && (
          <div className="border-t border-venflo-border pt-4">
            <p className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.16em] text-venflo-text-soft mb-2.5">
              Outstanding by owner
            </p>
            <ul className="space-y-2">
              {outstandingByOwner.map(([owner, count]) => (
                <li key={owner} className="flex items-center justify-between gap-3">
                  <span
                    className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.1em]"
                    style={{ color: OWNER_COLOR[owner] || '#6B7280' }}
                  >
                    <span
                      className="w-[6px] h-[6px] rounded-full flex-shrink-0"
                      style={{ backgroundColor: OWNER_COLOR[owner] || '#6B7280' }}
                    />
                    {owner}
                  </span>
                  <span className="font-mono text-[12px] font-semibold text-venflo-gray-900 tabular-nums">
                    {count}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="border-t border-venflo-border px-5 py-4 space-y-2.5">
        <button
          onClick={downloadChecklist}
          disabled={total === 0 || downloading}
          className="flex items-center gap-2.5 text-[12.5px] font-semibold text-venflo-blue hover:underline disabled:opacity-50 disabled:no-underline transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue rounded"
        >
          <IconDownload size={14} />
          {downloading ? 'Preparing checklist PDF…' : 'Download Full Checklist (PDF)'}
        </button>
        <Link
          to="/planner/regulations/fire-codes"
          className="flex items-center gap-2.5 text-[12.5px] font-semibold text-venflo-blue hover:underline transition-colors"
        >
          <IconAward size={14} />
          Browse the fire code references
        </Link>
      </div>
    </div>
  );
}
