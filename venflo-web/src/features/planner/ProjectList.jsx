import { useState, useMemo, useRef, useEffect } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { Link } from 'react-router-dom';
import {
  deleteProjectAsync, duplicateProjectAsync, updateProjectAsync,
} from '../../store/projectSlice';
import { formatDate } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import EditProjectModal from './EditProjectModal';
import VersionHistoryModal from './VersionHistoryModal';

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

const CLEAR = 80;
const WATCH = 60;

const band = (score) =>
  score == null ? 'unchecked' : score >= CLEAR ? 'clear' : score >= WATCH ? 'watch' : 'fail';

const BAND_TEXT = {
  clear: 'text-venflo-green',
  watch: 'text-venflo-accent',
  fail: 'text-venflo-red',
  unchecked: 'text-venflo-text-soft',
};

const BAND_BAR = {
  clear: 'bg-venflo-green',
  watch: 'bg-venflo-accent',
  fail: 'bg-venflo-red',
};

const BAND_WORD = {
  clear: 'Clear',
  watch: 'Watch',
  fail: 'Violations',
  unchecked: 'Not measured',
};

const STATUSES = [
  { value: 'active', label: 'Active' },
  { value: 'draft', label: 'Draft' },
  { value: 'completed', label: 'Completed' },
  { value: 'archived', label: 'Archived' },
];

const STATUS_CHIP = {
  active: 'bg-venflo-navy-tint text-venflo-blue',
  draft: 'bg-venflo-amber-tint text-venflo-amber',
  completed: 'bg-venflo-green-tint text-venflo-green',
  archived: 'bg-venflo-gray-100 text-venflo-text-soft',
};

/* Date leads the register, so it leads the sort too. */
const SORTS = [
  { value: 'date', label: 'Event date, newest first' },
  { value: 'event', label: 'Event date, soonest first' },
  { value: 'attention', label: 'Needing attention first' },
  { value: 'checked', label: 'Recently checked first' },
  { value: 'name', label: 'Name, A to Z' },
];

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
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');
  const toastTimer = useRef(null);

  useEffect(() => () => clearTimeout(toastTimer.current), []);

  const showToast = (msg) => {
    clearTimeout(toastTimer.current);
    setToast(msg);
    setError('');
    toastTimer.current = setTimeout(() => setToast(''), 4500);
  };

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
      setToast('');
    } finally {
      setPending(null);
    }
  };

  const duplicate = (p) =>
    run(p.Proj_ID, duplicateProjectAsync(p.Proj_ID), (copy) =>
      showToast(`Copied “${p.Proj_Name}” to “${copy?.Proj_Name || 'a new project'}”.`));

  const setStatus = (p, next) =>
    run(p.Proj_ID, updateProjectAsync({ projectId: p.Proj_ID, updates: { Proj_Status: next } }), () =>
      showToast(`“${p.Proj_Name}” is now ${next}.`));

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
      showToast(`Removed “${p.Proj_Name}” from your projects.`);
    });

  const clearFilters = () => { setSearch(''); setFilterStatus(''); };

  return (
    <div className="pb-10">
      <div aria-live="polite">
        {toast && (
          <div className="mb-4 rounded-lg border border-venflo-green/25 bg-venflo-green-tint p-3 text-[13px] font-semibold text-venflo-green">
            {toast}
          </div>
        )}
        {error && (
          <div className="mb-4 rounded-lg border border-venflo-red/25 bg-venflo-red-tint p-3 text-[13px] font-semibold text-venflo-red">
            {error}
          </div>
        )}
      </div>

      <header className="mb-5 flex flex-wrap items-start justify-between gap-4 border-b border-venflo-border pb-5">
        <div>
          <h1 className="text-[22px] font-bold leading-tight text-venflo-text">Projects</h1>
          <p className="mt-1.5 text-[13px] text-venflo-text-soft">
            {loading ? 'Loading your venues…'
              : userProjects.length === 0 ? 'Nothing here yet.'
                : (
                  <>
                    {userProjects.length} venue{userProjects.length === 1 ? '' : 's'}
                    {needingAttention > 0 && (
                      <> · <b className="font-semibold text-venflo-red">{needingAttention} below the compliance threshold</b></>
                    )}
                  </>
                )}
          </p>
        </div>
        {atProjectLimit ? (
          <span
            title="Free tier is limited to 2 active projects. Upgrade in Account Settings, or delete one to free a slot."
            className="shrink-0 cursor-not-allowed rounded-lg bg-venflo-gray-200 px-[18px] py-[11px] text-[13px] font-bold text-venflo-gray-500"
          >
            🔒 2 of 2 projects used
          </span>
        ) : (
          <Link
            to="/planner?new=1"
            className="shrink-0 rounded-lg bg-venflo-blue px-[18px] py-[11px] text-[13px] font-bold text-white transition-colors hover:bg-venflo-blue-light"
          >
            Create new project
          </Link>
        )}
      </header>

      {/* ---- Toolbar ---- */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-venflo-text-soft">
            <IconSearch />
          </span>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by project or venue"
            aria-label="Search projects by name or venue"
            className="w-full rounded-lg border border-venflo-border bg-white py-2.5 pl-9 pr-3 text-[13px] outline-none focus:border-transparent focus:ring-2 focus:ring-venflo-blue"
          />
        </div>

        {/* Counts are free here and they answer the question the filter is
            really asking: is there anything in that bucket at all. */}
        <div className="flex flex-wrap gap-1 rounded-lg border border-venflo-border bg-white p-1">
          {[{ value: '', label: 'All' }, ...STATUSES].map((s) => (
            <button
              key={s.value || 'all'}
              onClick={() => setFilterStatus(s.value)}
              aria-pressed={filterStatus === s.value}
              className={`rounded-md px-3 py-1.5 text-[12px] font-semibold transition-colors ${
                filterStatus === s.value
                  ? 'bg-venflo-blue text-white'
                  : 'text-venflo-text-soft hover:bg-venflo-gray-50'
              }`}
            >
              {s.label}
              <span className={`ml-1.5 font-mono text-[10.5px] ${filterStatus === s.value ? 'text-white/70' : 'text-venflo-gray-300'}`}>
                {counts[s.value] ?? 0}
              </span>
            </button>
          ))}
        </div>

        <label className="ml-auto flex items-center gap-2">
          <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-venflo-text-soft">
            Sort
          </span>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="rounded-lg border border-venflo-border bg-white px-3 py-2 text-[12.5px] outline-none focus:ring-2 focus:ring-venflo-blue"
          >
            {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </label>
      </div>

      {/* ---- Register ---- */}
      {loading ? (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-[70px] animate-pulse rounded-xl border border-venflo-border bg-white" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <Empty filtering={filtering} onClear={clearFilters} />
      ) : (
        <>
          {/* Desktop: the register proper */}
          <div className="hidden rounded-xl border border-venflo-border bg-white md:block">
            {/* Fixed layout so a long project name truncates inside its cell
                instead of pushing the compliance reading off the row. */}
            <table className="w-full table-fixed text-left">
              <caption className="sr-only">
                Your projects, {SORTS.find((s) => s.value === sort)?.label.toLowerCase()}
              </caption>
              <colgroup>
                <col className="w-[11%]" />
                <col className="w-[17%]" />
                <col className="w-[8%]" />
                <col className="w-[18%]" />
                <col className="w-[11%]" />
                <col className="w-[25%]" />
                <col className="w-[10%]" />
              </colgroup>
              <thead>
                <tr className="border-b border-venflo-border">
                  <Th className="rounded-tl-xl">Date</Th>
                  <Th>Name</Th>
                  <Th>Version</Th>
                  <Th>Venue</Th>
                  <Th>Status</Th>
                  <Th>Safety score</Th>
                  <Th className="rounded-tr-xl text-right">Actions</Th>
                </tr>
              </thead>
              <tbody>
                {visible.map((p) => (
                  <tr key={p.Proj_ID}
                      className={`border-b border-venflo-border last:border-b-0 hover:bg-[#FAFBFE] ${pending === p.Proj_ID ? 'opacity-50' : ''}`}>
                    <td className="px-4 py-3.5"><EventCell iso={p.Proj_EventDate} /></td>
                    <td className="px-4 py-3.5"><NameCell project={p} /></td>
                    <td className="px-4 py-3.5"><VersionCell project={p} onOpen={setViewingVersions} /></td>
                    <td className="px-4 py-3.5"><VenueCell project={p} /></td>
                    <td className="px-4 py-3.5">
                      <StatusSelect project={p} busy={pending === p.Proj_ID} onChange={setStatus} />
                    </td>
                    <td className="px-4 py-3.5">
                      <ComplianceCell score={p.Proj_ComplianceScore} checkedAt={p.Proj_LastCheckedAt} />
                    </td>
                    <td className="px-4 py-3.5">
                      <RowActions project={p} busy={pending === p.Proj_ID}
                                  onEdit={setEditing} onDuplicate={duplicate} onDelete={setConfirmDelete} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile: the same record, stacked. A five-column table on a phone
              is a horizontal scrollbar with the important column off-screen. */}
          <div className="space-y-3 md:hidden">
            {visible.map((p) => (
              <div key={p.Proj_ID}
                   className={`rounded-xl border border-venflo-border bg-white p-4 ${pending === p.Proj_ID ? 'opacity-50' : ''}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <NameCell project={p} />
                    <div className="mt-0.5"><VenueCell project={p} /></div>
                    <div className="mt-1"><VersionCell project={p} onOpen={setViewingVersions} /></div>
                  </div>
                  <StatusSelect project={p} busy={pending === p.Proj_ID} onChange={setStatus} />
                </div>
                <div className="mt-3.5"><ComplianceCell score={p.Proj_ComplianceScore} checkedAt={p.Proj_LastCheckedAt} /></div>
                <div className="mt-3 flex items-end justify-between gap-3 border-t border-venflo-border pt-3">
                  <EventCell iso={p.Proj_EventDate} />
                  <RowActions project={p} busy={pending === p.Proj_ID}
                              onEdit={setEditing} onDuplicate={duplicate} onDelete={setConfirmDelete} />
                </div>
              </div>
            ))}
          </div>

          <p className="mt-3 font-mono text-[11px] text-venflo-text-soft">
            Showing {visible.length} of {userProjects.length}
            {filtering && (
              <>
                {' · '}
                <button onClick={clearFilters} className="font-semibold text-venflo-blue hover:underline">
                  clear filters
                </button>
              </>
            )}
          </p>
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
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ cells */

function Th({ children, className = '' }) {
  return (
    <th scope="col"
        className={`bg-venflo-gray-50 px-4 py-2.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-venflo-text-soft ${className}`}>
      {children}
    </th>
  );
}

/* Venue moved out to its own column, so the name column is just the name. */
function NameCell({ project }) {
  return (
    <Link to={`/planner/projects/${project.Proj_ID}/editor`} className="group block min-w-0">
      <span className="block truncate text-[13.5px] font-bold text-venflo-text group-hover:text-venflo-blue">
        {project.Proj_Name}
      </span>
    </Link>
  );
}

function VenueCell({ project }) {
  const venue = project.Proj_VenueName;
  return venue
    ? <span className="block truncate text-[12.5px] text-venflo-text">{venue}</span>
    : <span className="block truncate text-[12.5px] text-venflo-gray-300">No venue named</span>;
}

/** The stored counter, as a chip the history opens from. */
function VersionCell({ project, onOpen }) {
  const version = project.Proj_Version ?? 1;
  return (
    <button
      onClick={() => onOpen(project)}
      title={`View version history for ${project.Proj_Name}`}
      aria-label={`View version history for ${project.Proj_Name} (v${version})`}
      className="inline-flex items-center rounded-full border border-venflo-border bg-white px-2.5 py-1 font-mono text-[11.5px] font-semibold text-venflo-blue transition-colors hover:border-venflo-blue hover:bg-venflo-navy-tint"
    >
      v{version}
    </button>
  );
}

function EventCell({ iso }) {
  const prefs = useDateTimePrefs();
  const e = eventParts(iso, prefs);
  if (!e) {
    return <span className="font-mono text-[11.5px] text-venflo-text-soft">No date set</span>;
  }
  return (
    <span className="block">
      <span className="block font-mono text-[12px] text-venflo-text">{e.date}</span>
      <span className={`mt-0.5 block font-mono text-[10.5px] ${
        e.days < 0 ? 'text-venflo-text-soft' : e.days <= 7 ? 'text-venflo-accent' : 'text-venflo-text-soft'
      }`}>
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
        <span className={`font-mono text-[12px] font-semibold ${BAND_TEXT[tone]}`}>
          {BAND_WORD[tone]}
        </span>
        <span className={`font-mono text-[13px] font-bold tabular-nums ${BAND_TEXT[tone]}`}>
          {score == null ? '—' : `${Math.round(score)}%`}
        </span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded bg-venflo-gray-100">
        {score == null ? (
          <div className="h-full w-full" style={{
            backgroundImage: 'repeating-linear-gradient(45deg, #CDD1DC 0 3px, transparent 3px 7px)',
          }} />
        ) : (
          <div className={`h-full rounded ${BAND_BAR[tone]}`}
               style={{ width: `${Math.max(2, Math.min(100, score))}%` }} />
        )}
      </div>
      <p className="mt-1.5 font-mono text-[10px] text-venflo-text-soft">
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
      <select
        value={status}
        disabled={busy}
        onChange={(e) => e.target.value !== status && onChange(project, e.target.value)}
        aria-label={`Status of ${project.Proj_Name}`}
        className="cursor-pointer appearance-none rounded-full bg-transparent py-1 pl-3 pr-7 text-[11px] font-bold uppercase tracking-wide outline-none focus:ring-2 focus:ring-venflo-blue disabled:cursor-wait"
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

function RowActions({ project, busy, onEdit, onDuplicate, onDelete }) {
  return (
    <div className="flex justify-end gap-1.5">
      <Link
        to={`/planner/projects/${project.Proj_ID}/reports`}
        title={`Reports for ${project.Proj_Name}`}
        aria-label={`Reports for ${project.Proj_Name}`}
        className="rounded-lg border border-venflo-border p-2 text-venflo-text-soft transition-colors hover:bg-venflo-gray-50 hover:text-venflo-text"
      >
        <IconReport />
      </Link>
      <button
        onClick={() => onEdit(project)}
        disabled={busy}
        title={`Edit ${project.Proj_Name}`}
        aria-label={`Edit details of ${project.Proj_Name}`}
        className="rounded-lg border border-venflo-border p-2 text-venflo-text-soft transition-colors hover:bg-venflo-gray-50 hover:text-venflo-text disabled:opacity-40"
      >
        <IconEdit />
      </button>
      <button
        onClick={() => onDuplicate(project)}
        disabled={busy}
        title={`Duplicate ${project.Proj_Name}`}
        aria-label={`Duplicate ${project.Proj_Name}`}
        className="rounded-lg border border-venflo-border p-2 text-venflo-text-soft transition-colors hover:bg-venflo-gray-50 hover:text-venflo-text disabled:opacity-40"
      >
        <IconCopy />
      </button>
      <button
        onClick={() => onDelete(project)}
        disabled={busy}
        title={`Delete ${project.Proj_Name}`}
        aria-label={`Delete ${project.Proj_Name}`}
        className="rounded-lg border border-venflo-border p-2 text-venflo-text-soft transition-colors hover:border-venflo-red/30 hover:bg-venflo-red-tint hover:text-venflo-red disabled:opacity-40"
      >
        <IconTrash />
      </button>
    </div>
  );
}

/* ----------------------------------------------------------------- states */

function Empty({ filtering, onClear }) {
  if (filtering) {
    return (
      <div className="rounded-xl border border-venflo-border bg-white p-10 text-center">
        <p className="text-[14px] font-bold text-venflo-text">Nothing matches those filters</p>
        <p className="mx-auto mt-1.5 max-w-sm text-[12.5px] leading-relaxed text-venflo-text-soft">
          Try a different search term, or widen the status filter.
        </p>
        <button onClick={onClear}
                className="mt-4 rounded-lg border border-venflo-border px-4 py-2 text-[13px] font-semibold text-venflo-text hover:bg-venflo-gray-50">
          Clear filters
        </button>
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-dashed border-venflo-gray-300 bg-white p-10 text-center">
      <p className="text-[14px] font-bold text-venflo-text">No projects yet</p>
      <p className="mx-auto mt-1.5 max-w-sm text-[12.5px] leading-relaxed text-venflo-text-soft">
        Create one to draw a room, place its assets, and have every move measured against RA 9514
        as you build.
      </p>
      <Link to="/planner?new=1"
            className="mt-4 inline-block rounded-lg bg-venflo-blue px-5 py-2.5 text-[13px] font-bold text-white hover:bg-venflo-blue-light">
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
           className="relative z-10 w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <h2 id="del-title" className="text-[16px] font-bold text-venflo-text">
          Delete “{project.Proj_Name}”?
        </h2>
        <p className="mt-2 text-[13px] leading-relaxed text-venflo-text-soft">
          It leaves your projects along with its layout and compliance history. If you have published
          a share link for this venue, deleting the project also takes its shared layout offline and
          kills every printed QR code.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <button onClick={onConfirm} disabled={busy}
                  className="rounded-lg bg-venflo-red px-5 py-2.5 text-[13px] font-bold text-white hover:opacity-90 disabled:opacity-50">
            {busy ? 'Deleting…' : 'Delete the project'}
          </button>
          <button onClick={onCancel} disabled={busy} autoFocus
                  className="rounded-lg border border-venflo-border px-4 py-2.5 text-[13px] font-semibold text-venflo-text hover:bg-venflo-gray-50 disabled:opacity-50">
            Keep it
          </button>
        </div>
      </div>
    </div>
  );
}
