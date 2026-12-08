import { useState, useMemo, useRef, useEffect } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { Link } from 'react-router-dom';
import {
  deleteProjectAsync, duplicateProjectAsync, fetchProjects, updateProjectAsync,
} from '../../store/projectSlice';
import { formatDate } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import EditProjectModal from './EditProjectModal';
import VersionHistoryModal from './VersionHistoryModal';
import Alert from '../../components/Alert';
import { toast } from '../../utils/toast';

/**
 * Project register.
 *
 * The index sheet of the set: every venue, what it is measured at, and when
 * that measurement was taken. Compliance is one reading here rather than the
 * two columns it used to occupy — a coloured word at one end of the row and
 * the same number at the other — and it carries its own age, because a 92%
 * from three months ago is not the same claim as a 92% from this morning.
 */

/* ---------------------------------------------------------------- helpers */

const CLEAR = 75;
const WATCH = 50;
const PAGE_SIZE = 10;

const band = (score) =>
  score == null ? 'unchecked' : score >= CLEAR ? 'clear' : score >= WATCH ? 'watch' : 'fail';

const BAND_TEXT = {
  clear: 'text-[#0F6B43]',
  watch: 'text-[#B45309]',
  fail: 'text-[#B42318]',
  unchecked: 'text-venflo-text-soft',
};

/* Three tiers, fixed by the spec: 75–100 green, 50–75 yellow, 0–49 red. */
const BAND_BAR = {
  clear: 'linear-gradient(90deg, #34A853 0%, #0F6B43 100%)',
  watch: 'linear-gradient(90deg, #F5B83D 0%, #E8920C 100%)',
  fail: 'linear-gradient(90deg, #E5675A 0%, #B42318 100%)',
};

const BAND_WORD = {
  clear: 'Passed',
  watch: 'Needs review',
  fail: 'Critical',
  unchecked: 'Not measured',
};

const STATUSES = [
  { value: 'active', label: 'Active' },
  { value: 'draft', label: 'Draft' },
  { value: 'completed', label: 'Completed' },
  { value: 'archived', label: 'Archived' },
];

const STATUS_CHIP = {
  active: 'bg-venflo-blue-tint text-venflo-blue',
  draft: 'bg-[#FBF2E1] text-[#B45309]',
  completed: 'bg-[#E3F6EC] text-[#0F6B43]',
  archived: 'bg-venflo-gray-100 text-venflo-text-soft',
};

const STATUS_DOT = {
  active: 'bg-venflo-blue',
  draft: 'bg-[#F2A71B]',
  completed: 'bg-[#0F6B43]',
  archived: 'bg-venflo-gray-300',
};

/* Date leads the register, so it leads the sort too. */
const SORTS = [
  { value: 'date', label: 'Event date, newest first' },
  { value: 'event', label: 'Event date, soonest first' },
  { value: 'attention', label: 'Needing attention first' },
  { value: 'checked', label: 'Recently checked first' },
  { value: 'name', label: 'Name, A to Z' },
];

const GRID_STYLE = {
  gridTemplateColumns: '140px minmax(180px, 1.5fr) 72px minmax(180px, 1.4fr) 120px 140px 220px 96px',
};

/* Numbered pager: first, last and the current page's neighbours stay visible,
   with an ellipsis standing in for each skipped run. */
function pageNumberList(current, total) {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);

  const pages = new Set([1, total, current - 1, current, current + 1]);
  if (current <= 3) [2, 3, 4].forEach((p) => pages.add(p));
  if (current >= total - 2) [total - 3, total - 2, total - 1].forEach((p) => pages.add(p));

  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const result = [];
  let previous = 0;
  for (const page of sorted) {
    if (page - previous === 2) result.push(previous + 1);
    else if (page - previous > 2) result.push('ellipsis');
    result.push(page);
    previous = page;
  }
  return result;
}

/** Rank worst-first. An unmeasured venue outranks a passing one. */
const risk = (p) => (p.Proj_ComplianceScore == null ? 70 : p.Proj_ComplianceScore);

function ago(iso) {
  if (!iso) return null;
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return null;
  const s = Math.max(0, (Date.now() - then) / 1000);
  if (s < 3600) return 'just now';
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  const d = Math.round(s / 86400);
  if (d < 31) return `${d}d ago`;
  return `${Math.round(d / 30)}mo ago`;
}

/* Date-only strings are read from their parts. Parsing them as UTC and
   formatting them locally slides the event a day west of the meridian. */
function eventParts(iso, prefs) {
  if (!iso) return null;
  const [y, m, d] = String(iso).split('-').map(Number);
  if (!y || !m || !d) return null;
  const at = Date.UTC(y, m - 1, d);
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((at - today) / 86400000);
  return {
    date: formatDate(iso, prefs),
    days,
    relative:
      days === 0 ? 'today'
        : days === 1 ? 'tomorrow'
          : days > 0 ? (days < 31 ? `in ${days} days` : `in ${Math.round(days / 30)} months`)
            : days === -1 ? 'yesterday'
              : (days > -31 ? `${-days} days ago` : `${Math.round(-days / 30)} months ago`),
  };
}

/* ------------------------------------------------------------------ marks */

const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' };

function IconCopy({ size = 15 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="8.5" y="8.5" width="12" height="12" rx="1.8" {...line} />
      <path d="M15.5 4.5h-11a1.8 1.8 0 0 0-1.8 1.8v11" {...line} />
    </svg>
  );
}

function IconTrash({ size = 15 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4.5 6.8h15M9.5 6.8V4.6h5v2.2M6.5 6.8l.9 12.1a1.7 1.7 0 0 0 1.7 1.6h5.8a1.7 1.7 0 0 0 1.7-1.6l.9-12.1" {...line} />
    </svg>
  );
}

function IconEdit({ size = 15 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4.5 19.5h4.2L19 9.2a2.1 2.1 0 0 0 0-3l-1.2-1.2a2.1 2.1 0 0 0-3 0L4.5 15.3v4.2Z" {...line} />
      <path d="M13.7 6.1l4.2 4.2" {...line} />
    </svg>
  );
}

function IconSearch({ size = 15 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="10.8" cy="10.8" r="6.6" {...line} />
      <path d="M15.6 15.6L20 20" {...line} />
    </svg>
  );
}

function IconReport({ size = 15 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 3.5h8l4.5 4.5v12a1.5 1.5 0 0 1-1.5 1.5H6a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 6 3.5Z" {...line} />
      <path d="M8.5 12.5h7M8.5 16h4.5" {...line} />
    </svg>
  );
}

function IconMore({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="5" r="1.7" fill="currentColor" />
      <circle cx="12" cy="12" r="1.7" fill="currentColor" />
      <circle cx="12" cy="19" r="1.7" fill="currentColor" />
    </svg>
  );
}

/* ------------------------------------------------------------------- page */

export default function ProjectList() {
  const dispatch = useDispatch();
  const { currentUser } = useSelector((state) => state.auth);
  const { projects, status: fetchStatus } = useSelector((state) => state.projects);
  const { venueTypes } = useSelector((state) => state.assets);
  // Free tier: 2 active projects. The backend returns 402 past that, so this
  // only saves the planner a round trip and explains why.
  const isFree = currentUser?.User_Tier === 'free';
  const atProjectLimit = isFree && projects.length >= 2;

  const [filterStatus, setFilterStatus] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('date');
  const [pending, setPending] = useState(null);      // project id mid-action
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [editing, setEditing] = useState(null);      // project open in the edit modal
  const [viewingVersions, setViewingVersions] = useState(null); // project open in the version modal
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    dispatch(fetchProjects());
  }, [dispatch]);

  const userProjects = useMemo(
    () => projects.filter((p) => p.Proj_UserID === currentUser?.User_ID),
    [projects, currentUser],
  );

  const counts = useMemo(() => {
    const c = { '': userProjects.length, draft: 0, active: 0, completed: 0, archived: 0 };
    for (const p of userProjects) if (c[p.Proj_Status] != null) c[p.Proj_Status] += 1;
    return c;
  }, [userProjects]);

  const needingAttention = userProjects.filter(
    (p) => p.Proj_ComplianceScore != null && p.Proj_ComplianceScore < CLEAR,
  ).length;

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = userProjects.filter((p) => {
      if (filterStatus && p.Proj_Status !== filterStatus) return false;
      if (!q) return true;
      // Venue name was not searchable, which made the box useless for the
      // way planners actually remember a project: by the room.
      return `${p.Proj_Name || ''} ${p.Proj_VenueName || ''}`.toLowerCase().includes(q);
    });

    const sorted = [...rows];
    if (sort === 'date') {
      sorted.sort((a, b) => {
        // Undated projects sink rather than claiming the top of the list.
        if (!a.Proj_EventDate) return 1;
        if (!b.Proj_EventDate) return -1;
        return String(b.Proj_EventDate).localeCompare(String(a.Proj_EventDate));
      });
    }
    if (sort === 'attention') sorted.sort((a, b) => risk(a) - risk(b));
    if (sort === 'name') sorted.sort((a, b) => (a.Proj_Name || '').localeCompare(b.Proj_Name || ''));
    if (sort === 'event') {
      sorted.sort((a, b) => {
        // Undated projects sink rather than claiming the top of the list.
        if (!a.Proj_EventDate) return 1;
        if (!b.Proj_EventDate) return -1;
        return String(a.Proj_EventDate).localeCompare(String(b.Proj_EventDate));
      });
    }
    if (sort === 'checked') {
      sorted.sort((a, b) => {
        if (!a.Proj_LastCheckedAt) return 1;
        if (!b.Proj_LastCheckedAt) return -1;
        return new Date(b.Proj_LastCheckedAt) - new Date(a.Proj_LastCheckedAt);
      });
    }
    return sorted;
  }, [userProjects, filterStatus, search, sort]);

  /* Ten projects per page. A filter, a search or a new sort starts over on the
     first page, and a deletion that shortens the list clamps the current page
     instead of leaving the table blank. */
  useEffect(() => { setPage(1); }, [filterStatus, search, sort]);
  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);
  const pageStart = (safePage - 1) * PAGE_SIZE;
  const pageItems = visible.slice(pageStart, pageStart + PAGE_SIZE);

  const loading = fetchStatus === 'loading' && projects.length === 0;
  const filtering = Boolean(filterStatus || search.trim());

  /* ---- actions ---- */

  const run = async (id, thunk, done) => {
    setPending(id);
    setError('');
    try {
      const result = await dispatch(thunk).unwrap();
      done(result);
    } catch (err) {
      setError(typeof err === 'string' ? err : 'That did not work. Try again.');
    } finally {
      setPending(null);
    }
  };

  const duplicate = (p) =>
    run(p.Proj_ID, duplicateProjectAsync(p.Proj_ID), (copy) =>
      toast.success(`Copied “${p.Proj_Name}” to “${copy?.Proj_Name || 'a new project'}”.`));

  const setStatus = (p, next) =>
    run(p.Proj_ID, updateProjectAsync({ projectId: p.Proj_ID, updates: { Proj_Status: next } }), () =>
      toast.success(`“${p.Proj_Name}” is now ${next}.`));

  /* Details are saved from the modal, so failures are rethrown for the modal
     to show beside the form rather than the page banner behind the overlay. */
  const saveDetails = async (project, updates) => {
    try {
      const updated = await dispatch(
        updateProjectAsync({ projectId: project.Proj_ID, updates }),
      ).unwrap();
      setEditing(null);
      showToast(`Saved changes to “${updated?.Proj_Name ?? project.Proj_Name}”.`);
    } catch (err) {
      throw typeof err === 'string' ? err : 'Could not save those changes. Try again.';
    }
  };

  const remove = (p) =>
    run(p.Proj_ID, deleteProjectAsync(p.Proj_ID), () => {
      setConfirmDelete(null);
      toast.success(`Removed “${p.Proj_Name}” from your projects.`);
    });

  const clearFilters = () => { setSearch(''); setFilterStatus(''); };

  return (
    <div className="pb-10">
      {error && (
        <Alert variant="error" onDismiss={() => setError('')} autoDismiss={6000} className="mb-4">
          {error}
        </Alert>
      )}

      <header className="mb-5 flex flex-col items-start justify-between gap-4 min-[640px]:flex-row">
        <div>
          <h1 className="text-[22px] font-bold leading-tight text-venflo-blue-dark">Projects</h1>
          <p className="mt-1.5 text-[13px] text-venflo-text-soft">
            {loading ? 'Loading your venues…'
              : userProjects.length === 0 ? 'Nothing here yet.'
                : (
                  <>
                    {userProjects.length} venue{userProjects.length === 1 ? '' : 's'}
                    {needingAttention > 0 && (
                      <> · <b className="font-bold text-[#B42318]">{needingAttention} below the compliance threshold</b></>
                    )}
                  </>
                )}
          </p>
        </div>
        {atProjectLimit ? (
          <span
            title="Free plan is limited to 2 projects. Upgrade to Premium, or delete one to free a slot."
            className="inline-flex shrink-0 cursor-not-allowed items-center gap-2 rounded-full border border-dashed border-venflo-blue/40 bg-venflo-navy-tint px-[18px] py-[11px] text-[13px] font-semibold text-venflo-gray-500"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="4.5" y="10.5" width="15" height="10" rx="2" stroke="currentColor" strokeWidth="1.7" />
              <path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
            Create new project
            <span className="rounded-full bg-white px-2 py-0.5 text-[10.5px] font-bold text-venflo-blue">2 / 2</span>
          </span>
        ) : (
          <Link
            to="/planner?new=1"
            className="inline-flex shrink-0 items-center gap-2 rounded-full bg-venflo-blue px-[18px] py-[11px] text-[13px] font-semibold text-white shadow-[0_8px_20px_color-mix(in_srgb,var(--color-venflo-blue)_30%,transparent)] transition-colors hover:bg-venflo-blue-light focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45"
          >
            Create new project
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M2 6h8M6 2l4 4-4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
        )}
      </header>

      {/* ---- Toolbar ---- */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {/* Counts are free here and they answer the question the filter is
            really asking: is there anything in that bucket at all. */}
        <div className="flex flex-wrap gap-1 rounded-full border border-venflo-border bg-white p-1">
          {[{ value: '', label: 'All' }, ...STATUSES].map((s) => (
            <button
              key={s.value || 'all'}
              onClick={() => setFilterStatus(s.value)}
              aria-pressed={filterStatus === s.value}
              className={`rounded-full px-3 py-1.5 text-[12px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45 ${
                filterStatus === s.value
                  ? 'bg-venflo-blue text-white shadow-[0_4px_12px_color-mix(in_srgb,var(--color-venflo-blue)_30%,transparent)]'
                  : 'text-venflo-text-soft hover:bg-venflo-blue-tint'
              }`}
            >
              {s.label}
              <span className={`ml-1.5 text-[10.5px] font-semibold ${filterStatus === s.value ? 'text-white/70' : 'text-venflo-text-soft'}`}>
                {counts[s.value] ?? 0}
              </span>
            </button>
          ))}
        </div>

        <label className="flex items-center gap-2">
          <span className="font-['JetBrains_Mono'] text-[10.5px] font-semibold uppercase tracking-[0.12em] text-venflo-text-soft">
            Sort
          </span>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="h-10 rounded-full border border-venflo-border bg-white px-3 text-[12.5px] text-venflo-blue-dark outline-none transition focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/45"
          >
            {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </label>

        <div className="relative ml-auto w-full min-w-[220px] max-w-[400px]">
          <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-venflo-text-soft">
            <IconSearch />
          </span>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by project or venue"
            aria-label="Search projects by name or venue"
            className="h-10 w-full rounded-full border border-venflo-border bg-white pl-10 pr-3.5 text-[13px] text-venflo-blue-dark outline-none transition focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/45"
          />
        </div>
      </div>

      {/* ---- Register ---- */}
      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-[84px] animate-pulse rounded-[20px] border border-venflo-border bg-white" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <Empty filtering={filtering} onClear={clearFilters} />
      ) : (
        <>
          {/* Desktop: the register proper */}
          <div className="hidden rounded-[20px] border border-venflo-border bg-white shadow-[0_1px_2px_rgba(15,40,100,0.05),0_8px_24px_rgba(15,40,100,0.05)] md:block">
            <p className="sr-only">
              Your projects, {SORTS.find((s) => s.value === sort)?.label.toLowerCase()}
            </p>
            <div className="overflow-x-auto">
              <div className="min-w-[1300px]">
                <div
                  className="grid items-center gap-5 rounded-t-[19px] bg-venflo-blue-tint/40 px-4 py-2.5"
                  style={GRID_STYLE}
                >
                  <div className="font-['JetBrains_Mono'] text-[10.5px] font-semibold uppercase tracking-[0.12em] text-venflo-text-soft">Date</div>
                  <div className="font-['JetBrains_Mono'] text-[10.5px] font-semibold uppercase tracking-[0.12em] text-venflo-text-soft">Name</div>
                  <div className="font-['JetBrains_Mono'] text-[10.5px] font-semibold uppercase tracking-[0.12em] text-venflo-text-soft">Version</div>
                  <div className="font-['JetBrains_Mono'] text-[10.5px] font-semibold uppercase tracking-[0.12em] text-venflo-text-soft">Venue</div>
                  <div className="font-['JetBrains_Mono'] text-[10.5px] font-semibold uppercase tracking-[0.12em] text-venflo-text-soft">Occupants</div>
                  <div className="font-['JetBrains_Mono'] text-[10.5px] font-semibold uppercase tracking-[0.12em] text-venflo-text-soft">Status</div>
                  <div className="font-['JetBrains_Mono'] text-[10.5px] font-semibold uppercase tracking-[0.12em] text-venflo-text-soft">Safety score</div>
                  <div className="text-right font-['JetBrains_Mono'] text-[10.5px] font-semibold uppercase tracking-[0.12em] text-venflo-text-soft">More</div>
                </div>

                {pageItems.map((p) => (
                  <div
                    key={p.Proj_ID}
                    className={`grid items-center gap-5 border-t border-venflo-border px-4 py-3.5 transition-colors hover:bg-venflo-blue-tint/30 ${pending === p.Proj_ID ? 'opacity-50' : ''}`}
                    style={GRID_STYLE}
                  >
                    <div><EventCell iso={p.Proj_EventDate} /></div>
                    <div className="min-w-0"><NameCell project={p} /></div>
                    <div><VersionCell project={p} onOpen={setViewingVersions} /></div>
                    <div className="min-w-0"><VenueCell project={p} /></div>
                    <div><OccupancyCell project={p} /></div>
                    <div>
                      <StatusSelect project={p} busy={pending === p.Proj_ID} onChange={setStatus} />
                    </div>
                    <div className="min-w-0">
                      <ComplianceCell score={p.Proj_ComplianceScore} checkedAt={p.Proj_LastCheckedAt} />
                    </div>
                    <div>
                      <RowActions project={p} busy={pending === p.Proj_ID}
                                  onEdit={setEditing} onDuplicate={duplicate} onDelete={setConfirmDelete} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Mobile: the same record, stacked. */}
          <div className="space-y-3 md:hidden">
            {pageItems.map((p) => (
              <div key={p.Proj_ID}
                   className={`rounded-[20px] border border-venflo-border bg-white p-4 shadow-[0_1px_2px_rgba(15,40,100,0.05),0_8px_24px_rgba(15,40,100,0.05)] ${pending === p.Proj_ID ? 'opacity-50' : ''}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <NameCell project={p} />
                    <div className="mt-0.5"><VenueCell project={p} /></div>
                    <div className="mt-1.5"><VersionCell project={p} onOpen={setViewingVersions} /></div>
                  </div>
                  <StatusSelect project={p} busy={pending === p.Proj_ID} onChange={setStatus} />
                </div>
                <div className="mt-4"><ComplianceCell score={p.Proj_ComplianceScore} checkedAt={p.Proj_LastCheckedAt} /></div>
                <div className="mt-3 flex flex-wrap items-end justify-between gap-3 border-t border-venflo-border pt-4">
                  <div className="flex flex-wrap items-end gap-4">
                    <EventCell iso={p.Proj_EventDate} />
                    <OccupancyCell project={p} showLabel />
                  </div>
                  <RowActions project={p} busy={pending === p.Proj_ID}
                              onEdit={setEditing} onDuplicate={duplicate} onDelete={setConfirmDelete} />
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[11px] text-venflo-text-soft">
              Showing {pageStart + 1}–{Math.min(pageStart + PAGE_SIZE, visible.length)} of {visible.length}
              {filtering && ` matching · ${userProjects.length} total`}
              {filtering && (
                <>
                  {' · '}
                  <button onClick={clearFilters} className="rounded font-semibold text-venflo-blue hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45">
                    clear filters
                  </button>
                </>
              )}
            </p>

            {visible.length > 0 && (
              <nav
                aria-label="Projects pagination"
                data-testid="projects-pagination"
                className="ml-auto flex flex-wrap items-center justify-end gap-1.5"
              >
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={safePage <= 1}
                  aria-label="Previous page"
                  data-testid="projects-prev-page"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-venflo-border text-[15px] font-semibold text-venflo-blue-dark transition-colors hover:bg-venflo-blue-tint disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45"
                >
                  ‹
                </button>

                {pageNumberList(safePage, pageCount).map((entry, index) => (
                  entry === 'ellipsis' ? (
                    <span
                      key={`ellipsis-${index}`}
                      aria-hidden="true"
                      className="flex h-9 w-9 items-center justify-center text-[13px] font-semibold text-venflo-text-soft"
                    >
                      …
                    </span>
                  ) : (
                    <button
                      key={entry}
                      type="button"
                      onClick={() => setPage(entry)}
                      aria-label={`Page ${entry}`}
                      aria-current={entry === safePage ? 'page' : undefined}
                      data-testid={`projects-page-${entry}`}
                      className={`flex h-9 min-w-9 items-center justify-center rounded-full px-2.5 text-[12.5px] font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45 ${
                        entry === safePage
                          ? 'bg-venflo-blue text-white shadow-[0_4px_12px_color-mix(in_srgb,var(--color-venflo-blue)_30%,transparent)]'
                          : 'border border-venflo-border text-venflo-blue-dark hover:bg-venflo-blue-tint'
                      }`}
                    >
                      {entry}
                    </button>
                  )
                ))}

                <button
                  type="button"
                  onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                  disabled={safePage >= pageCount}
                  aria-label="Next page"
                  data-testid="projects-next-page"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-venflo-border text-[15px] font-semibold text-venflo-blue-dark transition-colors hover:bg-venflo-blue-tint disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45"
                >
                  ›
                </button>
              </nav>
            )}
          </div>
        </>
      )}

      {confirmDelete && (
        <DeleteDialog
          project={confirmDelete}
          busy={pending === confirmDelete.Proj_ID}
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => remove(confirmDelete)}
        />
      )}

      {editing && (
        <EditProjectModal
          project={editing}
          venueTypes={venueTypes}
          onCancel={() => setEditing(null)}
          onSubmit={(updates) => saveDetails(editing, updates)}
        />
      )}

      {viewingVersions && (
        <VersionHistoryModal
          project={viewingVersions}
          onClose={() => setViewingVersions(null)}
          onRestored={(restored, fromNum) => {
            setViewingVersions((prev) => (prev ? { ...prev, Proj_Version: restored.ProjV_Version } : prev));
            toast.success(`Restored v${fromNum} as v${restored.ProjV_Version}.`);
          }}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ cells */

/* Venue moved out to its own column, so the name column is just the name. */
function NameCell({ project }) {
  return (
    <Link to={`/planner/projects/${project.Proj_ID}/editor`} className="group block min-w-0 rounded-sm focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45">
      <span className="block truncate text-[13.5px] font-bold text-venflo-blue-dark group-hover:text-venflo-blue">
        {project.Proj_Name}
      </span>
    </Link>
  );
}

function VenueCell({ project }) {
  const venue = project.Proj_VenueName;
  return venue
    ? <span title={venue} className="block truncate text-[12.5px] text-venflo-text-soft">{venue}</span>
    : <span className="block truncate text-[12.5px] text-venflo-text-soft">No venue named</span>;
}

/** The stored counter, as a chip the history opens from. */
function VersionCell({ project, onOpen }) {
  const version = project.Proj_Version ?? 1;
  return (
    <button
      onClick={() => onOpen(project)}
      title={`View version history for ${project.Proj_Name}`}
      aria-label={`View version history for ${project.Proj_Name} (v${version})`}
      className="inline-flex items-center rounded-full border border-venflo-blue/30 bg-white px-2.5 py-1 text-[11.5px] font-semibold text-venflo-blue transition-colors hover:bg-venflo-blue-tint focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45"
    >
      v{version}
    </button>
  );
}

/** The expected occupant load the fire code is measured against. */
function OccupancyCell({ project, showLabel = false }) {
  const value = project.Proj_Occupancy;
  return (
    <span className="block min-w-0">
      {showLabel && (
        <span className="block font-['JetBrains_Mono'] text-[10px] font-semibold uppercase tracking-[0.12em] text-venflo-text-soft">
          Occupants
        </span>
      )}
      {value != null ? (
        <span className="block truncate text-[12.5px] font-semibold text-venflo-blue-dark">
          {value} occupants
        </span>
      ) : (
        <span className="block truncate text-[12.5px] text-venflo-text-soft">Not set</span>
      )}
    </span>
  );
}

function EventCell({ iso }) {
  const prefs = useDateTimePrefs();
  const e = eventParts(iso, prefs);
  if (!e) {
    return <span className="text-[12px] text-venflo-text-soft">No date set</span>;
  }
  return (
    <span className="block">
      <span className="block font-['JetBrains_Mono'] text-[12px] font-semibold text-venflo-blue-dark">{e.date}</span>
      <span className="mt-0.5 block text-[10.5px] text-venflo-text-soft">
        {e.relative}
      </span>
    </span>
  );
}

/**
 * One reading, not two columns. The bar is the score; an unmeasured project
 * gets hatching rather than an empty track, so "nobody has checked this" and
 * "this scored zero" cannot be mistaken for each other.
 */
function ComplianceCell({ score, checkedAt }) {
  const tone = band(score);
  const when = ago(checkedAt);
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-3">
        <span className={`text-[12px] font-semibold ${BAND_TEXT[tone]}`}>
          {BAND_WORD[tone]}
        </span>
        <span className={`text-[12.5px] font-bold tabular-nums ${BAND_TEXT[tone]}`}>
          {score == null ? '—' : `${Math.round(score)}%`}
        </span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#E8EFFB]">
        {score == null ? (
          <div className="h-full w-full" style={{
            backgroundImage: 'repeating-linear-gradient(45deg, #C9D6EE 0 4px, #E8EFFB 4px 8px)',
          }} />
        ) : (
          <div className="h-full rounded-full"
               style={{
                 width: `${Math.max(2, Math.min(100, score))}%`,
                 backgroundImage: BAND_BAR[tone],
               }} />
        )}
      </div>
      <p className="mt-1.5 text-[10px] text-venflo-text-soft">
        {when ? `checked ${when}` : 'never checked'}
      </p>
    </div>
  );
}

/** The chip is the control — the filter offered Completed and Archived, and
    nothing in the app could ever put a project into either. */
function StatusSelect({ project, busy, onChange }) {
  const status = project.Proj_Status || 'active';
  return (
    <span className={`relative inline-flex items-center rounded-full ${STATUS_CHIP[status] || STATUS_CHIP.archived}`}>
      <span aria-hidden="true" className={`pointer-events-none absolute left-2.5 h-1.5 w-1.5 rounded-full ${STATUS_DOT[status] || STATUS_DOT.archived}`} />
      <select
        value={status}
        disabled={busy}
        onChange={(e) => e.target.value !== status && onChange(project, e.target.value)}
        aria-label={`Status of ${project.Proj_Name}`}
        className="vf-select-custom cursor-pointer appearance-none rounded-full bg-transparent py-1 pl-6 pr-6 text-[11px] font-bold uppercase tracking-wide outline-none focus:ring-2 focus:ring-venflo-blue/45 disabled:cursor-wait"
      >
        {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
      </select>
      <svg width="9" height="9" viewBox="0 0 12 12" aria-hidden="true"
           className="pointer-events-none absolute right-2.5 opacity-60">
        <path d="M2.5 4.5L6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

const menuItem = 'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-venflo-text-soft transition-colors hover:bg-venflo-blue-tint hover:text-venflo-blue-dark focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45 [&_svg]:h-4 [&_svg]:w-4 disabled:opacity-40';
const menuDelete = 'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-[#B42318] transition-colors hover:bg-[#FDECEC] hover:text-[#B42318] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45 [&_svg]:h-4 [&_svg]:w-4 disabled:opacity-40';

function RowActions({ project, busy, onEdit, onDuplicate, onDelete }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = () => setOpen(false);
    const onDown = (e) => {
      if (menuRef.current?.contains(e.target) || triggerRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      const first = menuRef.current?.querySelector('[role="menuitem"]');
      if (first) first.focus();
    }
  }, [open]);

  const toggle = () => {
    if (open) {
      setOpen(false);
      return;
    }
    const r = triggerRef.current.getBoundingClientRect();
    const width = 184;
    const height = 190;
    const left = Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8));
    const top = r.bottom + 6 + height > window.innerHeight
      ? Math.max(8, r.top - height - 6)
      : r.bottom + 6;
    setPos({ top, left });
    setOpen(true);
  };

  const run = (fn) => {
    setOpen(false);
    fn(project);
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={toggle}
        disabled={busy}
        title={`More actions for ${project.Proj_Name}`}
        aria-label={`More actions for ${project.Proj_Name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={`more-actions-${project.Proj_ID}`}
        className="ml-auto flex h-8 w-8 items-center justify-center rounded-[10px] text-[#4B5B7C] transition-colors hover:bg-venflo-blue-tint hover:text-venflo-blue-light focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45 disabled:opacity-40"
      >
        <IconMore />
      </button>

      {open && (
        <div
          ref={menuRef}
          id={`more-actions-${project.Proj_ID}`}
          role="menu"
          aria-label={`Actions for ${project.Proj_Name}`}
          className="fixed z-[80] w-[184px] rounded-[12px] border border-venflo-border bg-white p-1.5 shadow-[0_18px_40px_rgba(15,40,100,0.16)]"
          style={{ top: pos.top, left: pos.left }}
        >
          <Link
            to={`/planner/projects/${project.Proj_ID}/reports`}
            role="menuitem"
            onClick={() => setOpen(false)}
            className={menuItem}
          >
            <IconReport />
            <span>Report</span>
          </Link>
          <button type="button" role="menuitem" disabled={busy} onClick={() => run(onEdit)} className={menuItem}>
            <IconEdit />
            <span>Edit</span>
          </button>
          <button type="button" role="menuitem" disabled={busy} onClick={() => run(onDuplicate)} className={menuItem}>
            <IconCopy />
            <span>Duplicate</span>
          </button>
          <button type="button" role="menuitem" disabled={busy} onClick={() => run(onDelete)} className={menuDelete}>
            <IconTrash />
            <span>Delete</span>
          </button>
        </div>
      )}
    </>
  );
}

/* ----------------------------------------------------------------- states */

function Empty({ filtering, onClear }) {
  if (filtering) {
    return (
      <div className="rounded-[20px] border border-venflo-border bg-white p-10 text-center shadow-[0_1px_2px_rgba(15,40,100,0.05),0_8px_24px_rgba(15,40,100,0.05)]">
        <p className="text-[14px] font-bold text-venflo-blue-dark">Nothing matches those filters</p>
        <p className="mx-auto mt-1.5 max-w-sm text-[12.5px] leading-relaxed text-venflo-text-soft">
          Try a different search term, or widen the status filter.
        </p>
        <button onClick={onClear}
                className="mt-4 rounded-full border border-venflo-blue/30 px-4 py-2 text-[13px] font-semibold text-venflo-blue transition-colors hover:bg-venflo-blue-tint focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45">
          Clear filters
        </button>
      </div>
    );
  }
  return (
    <div className="rounded-[20px] border border-dashed border-venflo-blue/20 bg-white p-10 text-center">
      <p className="text-[14px] font-bold text-venflo-blue-dark">No projects yet</p>
      <p className="mx-auto mt-1.5 max-w-sm text-[12.5px] leading-relaxed text-venflo-text-soft">
        Create one to draw a room, place its assets, and have every move measured against RA 9514
        as you build.
      </p>
      <Link to="/planner?new=1"
            className="mt-4 inline-block rounded-full bg-venflo-blue px-5 py-2.5 text-[13px] font-semibold text-white shadow-[0_8px_20px_color-mix(in_srgb,var(--color-venflo-blue)_30%,transparent)] transition-colors hover:bg-venflo-blue-light focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45">
        Create your first project
      </Link>
    </div>
  );
}

/**
 * Naming the project is the point. The old confirm() said "Delete this
 * project?" with no name in it, from a row you may not have meant to click.
 */
function DeleteDialog({ project, busy, onCancel, onConfirm }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel, busy]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => !busy && onCancel()} />
      <div role="dialog" aria-modal="true" aria-labelledby="del-title"
           className="relative z-10 w-full max-w-md rounded-[20px] border border-venflo-border bg-white p-6 shadow-[0_24px_60px_rgba(15,40,100,0.18)]">
        <h2 id="del-title" className="text-[16px] font-bold text-venflo-blue-dark">
          Delete “{project.Proj_Name}”?
        </h2>
        <p className="mt-2 text-[13px] leading-relaxed text-venflo-text-soft">
          It leaves your projects along with its layout and compliance history. If you have published
          a share link for this venue, deleting the project also takes its shared layout offline and
          kills every printed QR code.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <button onClick={onConfirm} disabled={busy}
                  className="rounded-full bg-[#B42318] px-5 py-2.5 text-[13px] font-semibold text-white transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45 disabled:opacity-50">
            {busy ? 'Deleting…' : 'Delete the project'}
          </button>
          <button onClick={onCancel} disabled={busy} autoFocus
                  className="rounded-full border border-venflo-border px-4 py-2.5 text-[13px] font-semibold text-venflo-blue-dark transition-colors hover:bg-venflo-blue-tint focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45 disabled:opacity-50">
            Keep it
          </button>
        </div>
      </div>
    </div>
  );
}
