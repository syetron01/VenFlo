import { useState, useEffect, useRef } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { createProjectAsync } from '../../store/projectSlice';
import { resolveVenueGeometry } from '../../utils/venueGeometry';

/**
 * Planner dashboard.
 *
 * The job of this page is triage: which venue is not going to pass, and how
 * do I get into it. Everything here is derived from what the engine has
 * actually computed — a compliance figure that was never measured is drawn as
 * unmeasured, never as a number, and never as a full green bar.
 *
 * Each venue card draws its own room from the project's real dimensions and
 * door positions, so the aspect ratio and the openings on the thumbnail are
 * the ones the compliance engine reads.
 */

/* ---------------------------------------------------------------- helpers */

const CLEAR = 80;    /* the bands ProjectList already uses */
const WATCH = 60;

const band = (score) =>
  score == null ? 'unchecked' : score >= CLEAR ? 'clear' : score >= WATCH ? 'watch' : 'fail';

const BAND_INK = {
  clear: '#1E8E5A',
  watch: '#E0A82E',
  fail: '#D33B3B',
  unchecked: '#9AA1B0',
};

/** Rank worst-first. An unmeasured venue outranks a passing one. */
const risk = (p) => (p.Proj_ComplianceScore == null ? 70 : p.Proj_ComplianceScore);

/**
 * The room as the engine sees it: the project's own geometry when it has any,
 * otherwise its venue type's, otherwise nothing. Returns null for the
 * last-resort default room — a thumbnail of a venue nobody has measured is a
 * lie.
 */
function roomOf(project, venueTypes) {
  const vt = venueTypes.find((v) => String(v.VenuT_ID) === String(project.Proj_VenueTypeID));
  const resolved = resolveVenueGeometry(project, vt);
  if (resolved.source === 'default') return null;
  return { width: resolved.width, height: resolved.height, doors: resolved.doors };
}

/** Endpoints of an opening described as wall + position along that wall. */
function doorSegment(door, W, H) {
  const half = (Number(door.width) || 1) / 2;
  const p = Number(door.position) || 0;
  switch (door.wall) {
    case 'top': return [p - half, 0, p + half, 0];
    case 'bottom': return [p - half, H, p + half, H];
    case 'left': return [0, p - half, 0, p + half];
    case 'right': return [W, p - half, W, p + half];
    default: return null;
  }
}

function ago(iso) {
  if (!iso) return null;
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return null;
  const s = Math.max(0, (Date.now() - then) / 1000);
  if (s < 90) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  const d = Math.round(s / 86400);
  if (d < 31) return `${d}d ago`;
  return `${Math.round(d / 30)}mo ago`;
}

/** Date-only strings are compared by their parts — parsing as UTC and reading
    locally slides the event a day west of the meridian. */
function daysUntil(iso) {
  if (!iso) return null;
  const [y, m, d] = String(iso).split('-').map(Number);
  if (!y || !m || !d) return null;
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((Date.UTC(y, m - 1, d) - today) / 86400000);
}

function whenLabel(days) {
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days < 31) return `in ${days} days`;
  const months = Math.round(days / 30);
  return `in ${months} month${months === 1 ? '' : 's'}`;
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

/* ------------------------------------------------------------------ marks */

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' };

function IconVenues({ size = 15 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3" y="4.5" width="18" height="15" rx="1.5" {...stroke} />
      <path d="M3 9.2h18M9.5 9.2v10.3" {...stroke} />
    </svg>
  );
}

function IconShield({ size = 15 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3.2l7 2.9v4.9c0 4.4-2.9 7.3-7 8.8-4.1-1.5-7-4.4-7-8.8V6.1l7-2.9z" {...stroke} />
      <path d="M9 11.8l2.2 2.2 4-4.4" {...stroke} />
    </svg>
  );
}

function IconUnmeasured({ size = 15 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3.2 15.5h17.6M3.2 15.5V11m4.4 4.5V13m4.4 2.5V11m4.4 4.5V13m4.4 2.5V11" {...stroke} />
      <path d="M6 6.5h12" {...stroke} strokeDasharray="2 3" />
    </svg>
  );
}

function IconAlert({ size = 13 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3.5L21 20H3l9-16.5z" {...stroke} />
      <path d="M12 10v4" {...stroke} />
      <circle cx="12" cy="17.2" r="1" fill="currentColor" />
    </svg>
  );
}

function IconInfo({ size = 13 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="8.8" {...stroke} />
      <path d="M12 11v5.2" {...stroke} />
      <circle cx="12" cy="7.9" r="1" fill="currentColor" />
    </svg>
  );
}

function IconCalendar({ size = 13 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3.5" y="5" width="17" height="15" rx="2" {...stroke} />
      <path d="M3.5 9.5h17M8 3v4M16 3v4" {...stroke} />
    </svg>
  );
}

/* ------------------------------------------------------------------- page */

export default function Dashboard() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { currentUser } = useSelector((state) => state.auth);
  const { projects, status: projectStatus } = useSelector((state) => state.projects);
  const isFree = currentUser?.User_Tier === 'free';
  const { notifications } = useSelector((state) => state.notifications);
  const { venueTypes } = useSelector((state) => state.assets);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [feedTab, setFeedTab] = useState('activity');

  // "+ New Project" on the Projects page links here with ?new=1. It used to
  // point at /planner/projects/new, which has no route and silently bounced
  // the user back to the dashboard with no modal.
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setShowCreateModal(true);
      searchParams.delete('new');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const userNotifs = notifications
    .filter((n) => n.Notif_UserID === currentUser?.User_ID)
    .slice()
    .sort((a, b) => new Date(b.Notif_CreatedAt || 0) - new Date(a.Notif_CreatedAt || 0));
  const recentActivity = userNotifs.slice(0, 5);
  const openAlerts = userNotifs
    .filter((n) => !n.Notif_IsRead && (n.Notif_Type === 'critical' || n.Notif_Type === 'warning'))
    .slice(0, 3);

  const userProjects = projects.filter((p) => p.Proj_UserID === currentUser?.User_ID);
  const active = userProjects.filter((p) => p.Proj_Status === 'active' || p.Proj_Status === 'draft');

  // Average across CHECKED projects only. Including never-checked projects as
  // 0 dragged the figure down and misrepresented the portfolio.
  const checked = active.filter((p) => p.Proj_ComplianceScore != null);
  const unchecked = active.filter((p) => p.Proj_ComplianceScore == null);
  const attention = checked.filter((p) => p.Proj_ComplianceScore < CLEAR);
  const avgCompliance = checked.length
    ? Math.round(checked.reduce((s, p) => s + p.Proj_ComplianceScore, 0) / checked.length)
    : null;

  const triaged = [...active].sort((a, b) => risk(a) - risk(b));

  // The next event that has not happened yet — the deadline that actually
  // governs the planner's week, and nothing on this page used to mention it.
  const nextEvent = active
    .map((p) => ({ project: p, days: daysUntil(p.Proj_EventDate) }))
    .filter((e) => e.days != null && e.days >= 0)
    .sort((a, b) => a.days - b.days)[0];

  const loading = projectStatus === 'loading' && projects.length === 0;

  return (
    <div className="pb-10">
      {/* ===== Header: who you are, what needs you, and the way in ===== */}
      <header className="mb-6 flex flex-col items-start justify-between gap-4 min-[640px]:flex-row">
        <div className="min-w-0">
          <h1 className="text-[24px] font-extrabold leading-tight text-venflo-blue-dark">
            {greeting()}
            {currentUser?.User_FirstName ? `, ${currentUser.User_FirstName}` : ''}.
          </h1>
          <p className="mt-1.5 max-w-2xl text-[13.5px] leading-relaxed text-venflo-text-soft">
            <Triage total={active.length} attention={attention.length} unchecked={unchecked.length} loading={loading} />
          </p>
          {nextEvent && (
            <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
              <span className="flex items-center gap-1.5 font-['JetBrains_Mono'] font-medium uppercase tracking-[0.1em] text-venflo-text-soft">
                <IconCalendar />
                Next event
              </span>
              <span className="font-semibold text-venflo-blue-dark">{nextEvent.project.Proj_Name}</span>
              <span className="rounded-full bg-venflo-blue-tint px-2 py-0.5 font-semibold text-venflo-blue-dark">
                {whenLabel(nextEvent.days) === 'today' ? 'Today' : whenLabel(nextEvent.days)}
              </span>
            </p>
          )}
        </div>

        <button
          onClick={() => setShowCreateModal(true)}
          className="inline-flex shrink-0 items-center gap-2 rounded-full bg-venflo-blue px-[18px] py-[11px] text-[13px] font-semibold text-white shadow-[0_8px_20px_color-mix(in_srgb,var(--color-venflo-blue)_30%,transparent)] transition-colors hover:bg-venflo-blue-light focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45"
        >
          Create new project
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <path d="M2 6h8M6 2l4 4-4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </header>

      {/* ===== Overview ===== */}
      <p className="mb-3 font-['JetBrains_Mono'] text-[11px] font-semibold uppercase tracking-[0.14em] text-venflo-gray-700">
        Overview
      </p>
      <div className="mb-7 grid grid-cols-1 gap-4 min-[640px]:grid-cols-2 min-[980px]:grid-cols-3">
        <Stat label="Active venues" icon={<IconVenues />} value={active.length}
              sub={`${userProjects.length} in total`} />
        <Stat
          label="Avg. compliance"
          icon={<IconShield />}
          value={avgCompliance == null ? '—' : `${avgCompliance}%`}
          sub={checked.length ? `across ${checked.length} of ${active.length} checked` : 'no checks run yet'}
          tone={avgCompliance == null ? 'muted' : band(avgCompliance)}
        />
        <Stat
          label="Never checked"
          icon={<IconUnmeasured />}
          value={unchecked.length}
          sub={unchecked.length ? 'run a violation check' : 'every venue is measured'}
          tone={unchecked.length ? 'watch' : 'clear'}
        />
      </div>

      {/* ===== Venues, worst first ===== */}
      <div className="mb-3 flex flex-col items-start justify-between gap-3 min-[640px]:flex-row min-[640px]:items-center">
        <p className="font-['JetBrains_Mono'] text-[11px] font-semibold uppercase tracking-[0.14em] text-venflo-gray-700">
          Venues · needing attention first
        </p>
        <Link to="/planner/projects"
              className="rounded-full border-[1.5px] border-venflo-blue/30 bg-white px-3.5 py-2 text-xs font-semibold text-venflo-blue transition-colors hover:bg-venflo-blue-tint focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45">
          View all
        </Link>
      </div>

      <div className="mb-7 grid grid-cols-1 gap-4 min-[640px]:grid-cols-2 min-[980px]:grid-cols-3">
        {loading && [0, 1, 2].map((i) => (
          <div key={i} className="h-[290px] animate-pulse rounded-[20px] border border-venflo-border bg-white" />
        ))}

        {!loading && triaged.slice(0, 3).map((p) => (
          <VenueCard key={p.Proj_ID} project={p} venueTypes={venueTypes} />
        ))}

        {!loading && triaged.length === 0 && (
          <div className="rounded-[20px] border border-dashed border-venflo-blue/20 bg-white p-8 text-center min-[640px]:col-span-2 min-[980px]:col-span-3">
            <p className="text-[14px] font-bold text-venflo-blue-dark">No active venues</p>
            <p className="mx-auto mt-1.5 max-w-sm text-[12.5px] leading-relaxed text-venflo-text-soft">
              Create a project to draw a room, place its assets, and have every move measured against
              RA 9514 as you go.
            </p>
            <button
              onClick={() => setShowCreateModal(true)}
              className="mt-4 rounded-full bg-venflo-blue px-5 py-2.5 text-[13px] font-semibold text-white shadow-[0_8px_20px_color-mix(in_srgb,var(--color-venflo-blue)_30%,transparent)] hover:bg-venflo-blue-light focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45"
            >
              Create your first project
            </button>
          </div>
        )}
      </div>

      {/* ===== Activity and alerts (unified, bounded-height tabbed card) ===== */}
      <section className="rounded-[20px] border border-venflo-border bg-white shadow-[0_1px_2px_rgba(15,40,100,0.05),0_8px_24px_rgba(15,40,100,0.05)] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-venflo-border px-5 py-3">
          <div className="flex items-center gap-1.5" role="tablist" aria-label="Activity and alerts">
            <button
              type="button"
              role="tab"
              aria-selected={feedTab === 'activity'}
              onClick={() => setFeedTab('activity')}
              className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-[12px] font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45 ${
                feedTab === 'activity'
                  ? 'bg-venflo-blue-tint text-venflo-blue'
                  : 'text-venflo-text-soft hover:bg-venflo-bg hover:text-venflo-text'
              }`}
            >
              <span>Recent activity</span>
              <span className="rounded-full bg-white/80 px-1.5 py-0.5 text-[10px] tabular-nums text-venflo-text-soft">
                {recentActivity.length}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={feedTab === 'alerts'}
              onClick={() => setFeedTab('alerts')}
              className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-[12px] font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45 ${
                feedTab === 'alerts'
                  ? 'bg-venflo-blue-tint text-venflo-blue'
                  : 'text-venflo-text-soft hover:bg-venflo-bg hover:text-venflo-text'
              }`}
            >
              <span>Alerts</span>
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                openAlerts.length > 0
                  ? 'bg-[#FEF3F2] text-[#B42318]'
                  : 'bg-white/80 text-venflo-text-soft'
              }`}>
                {openAlerts.length}
              </span>
            </button>
          </div>
          <Link to="/planner/notifications" className="rounded text-[11.5px] font-bold text-venflo-blue hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45">
            View all →
          </Link>
        </div>

        <div className="max-h-[230px] overflow-y-auto px-5 py-3">
          {feedTab === 'activity' ? (
            recentActivity.length > 0 ? (
              recentActivity.map((n) => (
                <div key={n.Notif_ID} className="flex items-start gap-3 border-b border-venflo-border py-2.5 last:border-b-0 last:pb-0">
                  <span className={`mt-[6px] h-2 w-2 shrink-0 rounded-full ${
                    n.Notif_Type === 'critical' ? 'bg-[#B42318]'
                      : n.Notif_Type === 'warning' ? 'bg-[#F2A71B]' : 'bg-venflo-blue'
                  }`} aria-hidden="true" />
                  <p className="flex-1 text-[12.5px] leading-relaxed text-venflo-text-soft [&_b]:font-semibold [&_b]:text-venflo-blue-dark">
                    <b>{n.Notif_Title}</b> — {n.Notif_Message}
                  </p>
                  <span className="ml-auto shrink-0 text-[10.5px] tabular-nums text-venflo-text-soft">
                    {ago(n.Notif_CreatedAt) || ''}
                  </span>
                </div>
              ))
            ) : (
              <p className="py-5 text-center text-[12.5px] text-venflo-text-soft">
                Nothing yet. Activity appears here as you check and simulate your venues.
              </p>
            )
          ) : openAlerts.length > 0 ? (
            <div className="grid gap-2.5 sm:grid-cols-2">
              {openAlerts.map((n) => {
                const critical = n.Notif_Type === 'critical';
                return (
                  <div key={n.Notif_ID}
                       className={`rounded-xl p-3.5 ${critical ? 'bg-[#FEF3F2]' : 'bg-venflo-blue-tint'}`}>
                    <p className={`mb-1 flex items-center gap-2 text-[12.5px] font-bold ${critical ? 'text-[#B42318]' : 'text-venflo-blue'}`}>
                      {critical ? <IconAlert /> : <IconInfo />}
                      {n.Notif_Title}
                    </p>
                    <p className="mb-2 text-[12px] leading-relaxed text-venflo-text-soft">{n.Notif_Message}</p>
                    {n.Notif_ActionLink && (
                      <Link to={n.Notif_ActionLink}
                            className={`rounded text-[12px] font-bold focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45 ${critical ? 'text-[#B42318]' : 'text-venflo-blue'}`}>
                        {n.Notif_Action || 'View'} →
                      </Link>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl bg-venflo-blue-tint p-3.5">
              <p className="text-[12px] leading-relaxed text-venflo-blue">
                No open alerts. Run a compliance check on a venue and its findings land here.
              </p>
            </div>
          )}
        </div>
      </section>

      {showCreateModal && (
        <CreateProjectModal
          venueTypes={venueTypes}
          isFree={isFree}
          onClose={() => setShowCreateModal(false)}
          dispatch={dispatch}
          navigate={navigate}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ parts */

function Triage({ total, unchecked, loading }) {
  if (loading) return <>Loading your venues…</>;
  if (total === 0) {
    return <>No venues yet. Create one and VenFlo starts measuring it against RA 9514 as you build.</>;
  }
  if (unchecked >= total) {
    if (total === 1) {
      return (
        <>
          <span className="font-semibold text-[#B45309]">Your venue</span> still needs a fire code check.
        </>
      );
    }
    if (total === 2) {
      return (
        <>
          <span className="font-semibold text-[#B45309]">Both venues</span> still need a fire code check.
        </>
      );
    }
    return (
      <>
        <span className="font-semibold text-[#B45309]">All {total} venues</span> still need a fire code check.
      </>
    );
  }
  if (unchecked > 0) {
    return (
      <>
        <span className="font-semibold text-[#B45309]">{unchecked} of {total} venues</span> still need a fire code check.
      </>
    );
  }
  return <>All venues have been checked against the fire code.</>;
}

function Stat({ label, icon, value, sub, tone = 'muted' }) {
  const valueColor = tone === 'fail' ? 'text-[#B42318]'
    : tone === 'watch' ? 'text-[#B45309]'
      : 'text-venflo-blue-dark';
  return (
    <div className="relative overflow-hidden rounded-[20px] border border-venflo-border bg-white px-5 py-[18px] shadow-[0_1px_2px_rgba(15,40,100,0.05),0_8px_24px_rgba(15,40,100,0.05)]">
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-venflo-blue" />
      <div className="mb-3.5 flex items-center justify-between">
        <span className="font-['JetBrains_Mono'] text-[10.5px] font-semibold uppercase tracking-[0.12em] text-venflo-text-soft">
          {label}
        </span>
        <span className="flex h-7 w-7 items-center justify-center rounded-[7px] bg-venflo-blue-tint text-venflo-blue [&_svg]:h-[15px] [&_svg]:w-[15px]">
          {icon}
        </span>
      </div>
      <p className={`text-[28px] font-bold leading-none tracking-[-0.02em] ${valueColor}`}>{value}</p>
      {sub && <p className="mt-2 text-[10.5px] text-venflo-gray-700">{sub}</p>}
    </div>
  );
}

/**
 * The room, drawn from its own geometry. Walls are poché'd and openings are
 * knocked out of the band, the way a plan is drawn — so the thumbnail says
 * something true about the venue rather than being the same stock rectangle
 * on every card.
 */
function MiniPlan({ width, height, doors, tone }) {
  const t = Math.min(0.35, Math.min(width, height) / 26);   /* wall thickness, m */
  const accent = BAND_INK[tone] || BAND_INK.unchecked;
  const pad = Math.max(width, height) * 0.04;

  return (
    <svg
      viewBox={`${-pad} ${-pad} ${width + pad * 2} ${height + pad * 2}`}
      preserveAspectRatio="xMidYMid meet"
      className="h-full w-full"
      role="img"
      aria-label={`Floor plan, ${width} by ${height} metres, with ${doors.length} recorded opening${doors.length === 1 ? '' : 's'}`}
    >
      <path
        fillRule="evenodd"
        style={{ fill: 'color-mix(in srgb, var(--color-venflo-blue) 8%, #FFFFFF)' }}
        d={`M0,0 H${width} V${height} H0 Z M${t},${t} H${width - t} V${height - t} H${t} Z`}
      />
      <rect x="0" y="0" width={width} height={height} fill="none"
            stroke="#1E3A8A" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
      <rect x={t} y={t} width={width - t * 2} height={height - t * 2} fill="none"
            stroke="#1E3A8A" strokeOpacity="0.4" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />

      {doors.map((d, i) => {
        const seg = doorSegment(d, width, height);
        if (!seg) return null;
        const [x1, y1, x2, y2] = seg;
        return (
          <g key={d.id ?? i}>
            {/* knock the opening out of the wall band, then draw the leaf */}
            <line x1={x1} y1={y1} x2={x2} y2={y2} style={{ stroke: 'color-mix(in srgb, var(--color-venflo-blue-tint, #EAF0FF) 45%, #FFFFFF)' }}
                  strokeWidth="11" vectorEffect="non-scaling-stroke" />
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={accent}
                  strokeWidth="5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </g>
        );
      })}
    </svg>
  );
}

function VenueCard({ project, venueTypes }) {
  const room = roomOf(project, venueTypes);
  const score = project.Proj_ComplianceScore;
  const tone = band(score);
  const checkedAt = ago(project.Proj_LastCheckedAt);

  return (
    <Link
      to={`/planner/projects/${project.Proj_ID}/editor`}
      className="group block cursor-pointer overflow-hidden rounded-[20px] border border-venflo-border bg-white shadow-[0_1px_2px_rgba(15,40,100,0.05),0_8px_24px_rgba(15,40,100,0.05)] transition-[transform,box-shadow,border-color] duration-[180ms] ease-out hover:-translate-y-[3px] hover:border-venflo-blue/40 hover:shadow-[0_18px_44px_color-mix(in_srgb,var(--color-venflo-blue)_18%,transparent)] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45 first:border-venflo-blue/35 first:shadow-[0_2px_4px_rgba(15,40,100,0.06),0_14px_34px_rgba(15,40,100,0.10)] first:hover:shadow-[0_20px_48px_color-mix(in_srgb,var(--color-venflo-blue)_22%,transparent)]"
    >
      <div
        className="relative h-[158px] overflow-hidden border-b border-venflo-border"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--color-venflo-blue-tint, #EAF0FF) 45%, #FFFFFF)',
          backgroundImage: 'radial-gradient(circle, color-mix(in srgb, var(--color-venflo-blue) 16%, transparent) 1px, transparent 1px)',
          backgroundSize: '18px 18px',
        }}
      >
        {room ? (
          <>
            <span className="absolute left-3 top-3 z-10 rounded-full border border-venflo-border bg-white px-2 py-0.5 text-[10px] font-semibold text-venflo-text-soft">
              {room.width.toFixed(1)} × {room.height.toFixed(1)} m
            </span>
            <div className="absolute inset-x-4 bottom-3 top-9">
              <MiniPlan {...room} tone={tone} />
            </div>
          </>
        ) : (
          <p className="grid h-full place-items-center px-4 text-center font-['JetBrains_Mono'] text-[10.5px] uppercase tracking-[0.12em] text-venflo-text-soft">
            Geometry not set
          </p>
        )}
      </div>

      <div className="p-4">
        <p className="truncate text-sm font-bold leading-tight text-venflo-blue-dark">{project.Proj_Name}</p>
        <p className="mt-1 truncate text-[11.5px] text-venflo-text-soft">
          {project.Proj_VenueName || 'No venue named'}
        </p>

        <div className="mt-3.5 flex items-baseline justify-between gap-2">
          <span className="font-['JetBrains_Mono'] text-[10px] font-semibold uppercase tracking-[0.12em] text-venflo-text-soft">
            Compliance
          </span>
          <span className="text-[12.5px] font-bold tabular-nums text-[#B45309]">
            {score == null ? <span className="font-semibold text-[#B45309]">Not measured</span> : `${Math.round(score)}%`}
          </span>
        </div>

        {/* An unmeasured venue gets hatching, not a bar. A filled track would
            claim a reading the engine has never taken. */}
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-venflo-blue-tint/50">
          {score == null ? (
            <div className="h-full w-full" style={{
              backgroundImage: 'repeating-linear-gradient(45deg, color-mix(in srgb, var(--color-venflo-blue) 14%, transparent) 0 4px, transparent 4px 8px)',
            }} />
          ) : (
            <div className="h-full rounded-full"
                 style={{
                   width: `${Math.max(2, Math.min(100, score))}%`,
                   backgroundImage: 'linear-gradient(90deg, #F5B83D 0%, #E8920C 100%)',
                 }} />
          )}
        </div>

        <p className="mt-2.5 text-[10px] text-venflo-text-soft">
          {project.Proj_Occupancy ? `${project.Proj_Occupancy} guests` : 'occupancy not set'}
          {' · '}
          {checkedAt ? `checked ${checkedAt}` : 'never checked'}
        </p>
      </div>
    </Link>
  );
}

/* ----------------------------------------------------------------- modal */

// `premium` mirrors the KB feature matrix: a free account sets the room up by
// hand. The solver and the four-corner capture are Premium, and the backend
// enforces both (402), so this only decides how the choice is presented.
function ModeSchematic({ kind }) {
  if (kind === 'manual') {
    return (
      <svg viewBox="0 0 140 72" className="h-full w-full" aria-hidden="true">
        <rect x="18" y="10" width="104" height="52" rx="4" fill="#FFFFFF" stroke="#0F6B7A" strokeWidth="1.75" />
        <path d="M18 28h104M18 46h104M52 10v52M88 10v52" stroke="#D7E6EA" strokeWidth="0.9" strokeDasharray="2.5 2.5" />
        <rect x="30" y="20" width="28" height="18" rx="2.5" fill="#E6F4F6" stroke="#0F6B7A" strokeWidth="1.4" strokeDasharray="3 2" />
        <rect x="74" y="34" width="32" height="18" rx="2.5" fill="#FFFFFF" stroke="#0F6B7A" strokeWidth="1.5" />
        <path d="M58 29h14M68 25l4 4-4 4" stroke="#0F6B7A" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (kind === 'assist') {
    return (
      <svg viewBox="0 0 140 72" className="h-full w-full" aria-hidden="true">
        <rect x="18" y="10" width="104" height="52" rx="4" fill="#FFFFFF" stroke="#0F6B7A" strokeWidth="1.75" />
        <rect x="28" y="18" width="16" height="12" rx="2" fill="#0F6B7A" fillOpacity="0.16" stroke="#0F6B7A" strokeWidth="1.3" />
        <rect x="49" y="18" width="16" height="12" rx="2" fill="#0F6B7A" fillOpacity="0.16" stroke="#0F6B7A" strokeWidth="1.3" />
        <rect x="28" y="42" width="16" height="12" rx="2" fill="#0F6B7A" fillOpacity="0.16" stroke="#0F6B7A" strokeWidth="1.3" />
        <rect x="49" y="42" width="16" height="12" rx="2" fill="#0F6B7A" fillOpacity="0.16" stroke="#0F6B7A" strokeWidth="1.3" />
        <path d="M74 20v32M71 23l3-3 3 3M71 49l3 3 3-3" stroke="#0F7B58" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="84" y="20" width="28" height="32" rx="3" fill="#E6F4F6" stroke="#0F6B7A" strokeWidth="1.4" />
        <path d="M98 28l1.6 3.8 3.8 1.6-3.8 1.6L98 38.8l-1.6-3.8-3.8-1.6 3.8-1.6z" fill="#0F6B7A" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 140 72" className="h-full w-full" aria-hidden="true">
      <polygon points="26,18 112,12 104,58 20,54" fill="#FFFFFF" stroke="#9BBBC2" strokeWidth="1.3" strokeDasharray="3 2" />
      <rect x="30" y="14" width="80" height="44" rx="2" fill="#E6F4F6" fillOpacity="0.55" stroke="#0F6B7A" strokeWidth="1.6" />
      <path d="M26 22v-8h8M106 14h8v8M26 50v8h8M114 50v8h-8" stroke="#0F6B7A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="70" cy="36" r="10" fill="#FFFFFF" stroke="#0F6B7A" strokeWidth="1.5" />
      <circle cx="70" cy="36" r="4" fill="#0F6B7A" />
    </svg>
  );
}

const MODES = [
  {
    id: 'manual',
    tag: 'Blank room',
    title: 'Custom',
    tagline: 'Draw walls & place items yourself',
    cta: 'Start blank',
    premium: false,
  },
  {
    id: 'assist',
    tag: 'Auto-layout',
    title: 'AI-assisted',
    tagline: 'Answer Q&A, get a compliant layout',
    cta: 'Quick setup',
    premium: true,
  },
  {
    id: 'capture',
    tag: 'Photo / plan',
    title: 'Captured photos',
    tagline: 'Turn venue photos or plans into 2D',
    cta: 'Upload & scale',
    premium: true,
  },
];

const EVENT_KINDS = [
  'Conference',
  'Banquet / Gala',
  'Workshop',
  'Exhibition',
  'Seminar',
  'Wedding',
  'Stage / Concert',
];

function CreateProjectModal({ venueTypes, isFree, onClose, dispatch, navigate }) {
  const [step, setStep] = useState('choose');
  const [name, setName] = useState('');
  const [venueTypeId, setVenueTypeId] = useState('');
  const [venueName, setVenueName] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [guests, setGuests] = useState(100);
  const [eventKind, setEventKind] = useState('');
  const [roomWidth, setRoomWidth] = useState('');
  const [roomLength, setRoomLength] = useState('');
  const [exitCount, setExitCount] = useState('');
  const [eventDescription, setEventDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const firstField = useRef(null);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  useEffect(() => { firstField.current?.focus(); }, [step]);

  const create = async () => {
    setBusy(true);
    setError('');
    try {
      return await dispatch(createProjectAsync({
        name: name.trim(),
        venueTypeId: venueTypeId || null,
        venueName: venueName.trim() || 'Untitled venue',
        eventDate: eventDate || new Date().toISOString().split('T')[0],
        // Expected guests is the occupant load the RA 9514 occupancy check
        // measures against. Every path collects it now — the manual form used
        // to ship the untouched default of 100 with no field to change it.
        occupancy: Number(guests),
        // Which setup path created the project — the audit trail records it.
        creationMode: step,
        status: 'draft',
        occupancyClass: null,
        occupancyClassConfirmed: false,
      })).unwrap();
    } catch (err) {
      setError(typeof err === 'string' ? err : 'Could not create the project. Try again.');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const createAndOpen = async (path) => {
    const project = await create();
    if (project) navigate(path.replace(':id', project.Proj_ID));
  };

  const buildAssistPrompt = () => {
    const parts = [];
    const kindLabel = eventKind ? `${eventKind.toLowerCase()} event` : 'event';
    parts.push(`Set up a ${kindLabel} floor plan for "${name.trim()}" with ${Number(guests)} guests`);
    if (venueName.trim()) parts.push(`at ${venueName.trim()}`);
    if (eventDate) parts.push(`on ${eventDate}`);
    let sentence = parts.join(' ') + '.';
    const hasDims = Number(roomWidth) > 0 && Number(roomLength) > 0;
    if (hasDims || Number(exitCount) > 0) {
      const roomBits = [];
      if (hasDims) roomBits.push(`${Number(roomWidth)}m × ${Number(roomLength)}m room`);
      if (Number(exitCount) > 0) roomBits.push(`${Number(exitCount)} exit${Number(exitCount) === 1 ? '' : 's'}`);
      sentence += ` Room: ${roomBits.join(' with ')}.`;
    }
    if (eventDescription.trim()) {
      sentence += ` Event details: ${eventDescription.trim()}`;
    }
    return sentence;
  };

  const createAndSolve = async () => {
    const project = await create();
    if (!project) return;
    const review = `/planner/projects/${project.Proj_ID}/review`;
    navigate(review, {
      state: {
        mode: 'assist',
        initialPrompt: buildAssistPrompt(),
      },
    });
  };

  /* One message naming the field that is actually holding the form up — a
     disabled button with no reason was why the old "Create" silently did
     nothing when the name was blank. */
  const guestsOk = Number(guests) > 0;
  const nameOk = name.trim().length > 0;
  const hasAssistDetails = Boolean(
    eventDescription.trim() || eventKind || (Number(roomWidth) > 0 && Number(roomLength) > 0)
  );
  const blocker = !nameOk ? 'Give the project a name to continue.'
    : !guestsOk ? 'Enter how many guests you expect.'
      : null;
  const assistBlocker = blocker || (!hasAssistDetails
    ? 'Select an event type, enter room dimensions, or describe your event setup.'
    : null);

  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => !busy && onClose()} />

      <div role="dialog" aria-modal="true" aria-labelledby="create-title"
           className={`relative z-10 max-h-[90vh] w-full overflow-y-auto rounded-[20px] border border-venflo-border bg-white p-6 shadow-[0_24px_60px_rgba(15,40,100,0.18)] ${
             step === 'choose' ? 'max-w-2xl' : 'max-w-xl'
           }`}>
        <div className="mb-1 flex items-start justify-between gap-4">
          <h2 id="create-title" className="text-[18px] font-bold text-venflo-blue-dark">Create new project</h2>
          <button onClick={onClose} disabled={busy} aria-label="Close"
                  className="rounded-lg p-1 text-venflo-text-soft transition-colors hover:bg-venflo-blue-tint hover:text-venflo-blue-dark focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45">
            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" {...stroke} strokeWidth="1.8" />
            </svg>
          </button>
        </div>

        {error && (
          <p role="alert" className="mt-3 rounded-xl border border-[#FDA29B] bg-[#FEF3F2] p-3 text-[12.5px] font-semibold text-[#B42318]">
            {error}
          </p>
        )}

        {step === 'choose' && (
          <>
            <p className="mb-4 mt-1 text-[13px] text-venflo-text-soft">
              Pick a starting point — you can edit everything afterward.
            </p>
            <div className="grid gap-3.5 sm:grid-cols-3">
              {MODES.map((m, i) => {
                const locked = isFree && m.premium;
                return (
                  <button
                    key={m.id}
                    ref={i === 0 ? firstField : null}
                    onClick={() => !locked && setStep(m.id)}
                    disabled={locked}
                    title={locked ? 'Premium feature — upgrade in Account Settings' : undefined}
                    className={`group flex flex-col overflow-hidden rounded-2xl border-2 text-left transition-all focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45 ${
                      locked
                        ? 'cursor-not-allowed border-venflo-border bg-venflo-bg opacity-65'
                        : 'cursor-pointer border-venflo-border bg-white hover:-translate-y-0.5 hover:border-venflo-blue hover:shadow-[0_10px_24px_rgba(15,107,122,0.12)]'
                    }`}
                  >
                    <div className="relative h-24 w-full border-b border-venflo-border/70 bg-[#F4F9FA] px-2 pt-2">
                      <div className="flex items-center justify-between px-1.5">
                        <span className="rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-venflo-blue-dark ring-1 ring-venflo-border/80">
                          {m.tag}
                        </span>
                        {locked && (
                          <span className="rounded-full bg-venflo-blue-dark px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-white">
                            PRO
                          </span>
                        )}
                      </div>
                      <div className="h-[66px] w-full">
                        <ModeSchematic kind={m.id} />
                      </div>
                    </div>

                    <div className="flex flex-1 flex-col justify-between p-3.5">
                      <div>
                        <span className="block text-[14.5px] font-bold text-venflo-blue-dark">
                          {m.title}
                        </span>
                        <span className="mt-1 block text-[12px] leading-snug text-venflo-text-soft">
                          {m.tagline}
                        </span>
                      </div>
                      <span className="mt-3 inline-flex items-center gap-1 text-[11.5px] font-semibold text-venflo-blue">
                        {locked ? 'Upgrade to unlock' : `${m.cta} →`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {step === 'manual' && (
          <div className="mt-4 space-y-4">
            <Field label="Project name" required>
              <input ref={firstField} type="text" value={name} onChange={(e) => setName(e.target.value)}
                     placeholder="e.g. Tech Summit 2026" className={inputClass} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Venue type">
                <select value={venueTypeId} onChange={(e) => setVenueTypeId(e.target.value)} className={inputClass}>
                  <option value="">Choose a venue type…</option>
                  {venueTypes.map((vt) => (
                    <option key={vt.VenuT_ID} value={vt.VenuT_ID}>{vt.VenuT_Name} ({vt.VenuT_Area} m²)</option>
                  ))}
                </select>
              </Field>
              <Field label="Expected guests" required hint="Sets the occupant load the fire-code check measures.">
                <input type="number" min="1" max="5000" step="10" value={guests}
                       onChange={(e) => setGuests(e.target.value)} className={inputClass} />
              </Field>
            </div>
            <Field label="Venue name">
              <input type="text" value={venueName} onChange={(e) => setVenueName(e.target.value)}
                     placeholder="e.g. SMX Convention Center — Function Room 1" className={inputClass} />
            </Field>
            <Field label="Event date">
              <input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} className={inputClass} />
            </Field>
            <Actions
              onBack={() => setStep('choose')}
              busy={busy}
              disabled={Boolean(blocker)}
              hint={blocker}
              label="Create and open the editor"
              busyLabel="Creating…"
              onSubmit={() => createAndOpen('/planner/projects/:id/editor')}
            />
          </div>
        )}

        {step === 'assist' && (
          <div className="mt-4 space-y-4">
            <p className="text-[13px] leading-relaxed text-venflo-text-soft">
              Share your event details, room size, and layout needs. The assistant and constraint
              solver will build your initial layout in Review &amp; Refine.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Project name" required>
                <input ref={firstField} type="text" value={name} onChange={(e) => setName(e.target.value)}
                       placeholder="e.g. Tech Summit 2026" className={inputClass} />
              </Field>
              <Field label="Expected guests" required>
                <input type="number" min="1" max="5000" step="10" value={guests}
                       onChange={(e) => setGuests(e.target.value)} className={inputClass} />
              </Field>
            </div>
            <div>
              <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-venflo-text-soft">
                Event type
              </span>
              <div className="flex flex-wrap gap-1.5">
                {EVENT_KINDS.map((kind) => {
                  const active = eventKind === kind;
                  return (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => setEventKind(active ? '' : kind)}
                      className={`rounded-full border px-3 py-1 text-[12px] font-semibold transition-colors ${
                        active
                          ? 'border-venflo-blue bg-venflo-blue text-white'
                          : 'border-venflo-border bg-white text-venflo-text hover:border-venflo-blue hover:bg-venflo-blue-tint'
                      }`}
                    >
                      {kind}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Room width (m)">
                <input type="number" min="3" max="200" step="0.5" value={roomWidth}
                       onChange={(e) => setRoomWidth(e.target.value)} placeholder="e.g. 20" className={inputClass} />
              </Field>
              <Field label="Room length (m)">
                <input type="number" min="3" max="200" step="0.5" value={roomLength}
                       onChange={(e) => setRoomLength(e.target.value)} placeholder="e.g. 15" className={inputClass} />
              </Field>
              <Field label="Exit doors">
                <input type="number" min="1" max="20" step="1" value={exitCount}
                       onChange={(e) => setExitCount(e.target.value)} placeholder="e.g. 2" className={inputClass} />
              </Field>
            </div>
            <Field label="Describe your event &amp; layout"
                   hint="Include seating style, stage/podium, tables, booths, registration, AV, catering, or exit locations.">
              <textarea
                rows={3}
                value={eventDescription}
                onChange={(e) => setEventDescription(e.target.value)}
                placeholder="e.g. 20m × 15m hall with 2 exits on opposite walls, a front stage, registration desk near the entrance, round banquet tables for 100 guests, and a buffet area on the right."
                className={`${inputClass} resize-y`}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Venue name">
                <input type="text" value={venueName} onChange={(e) => setVenueName(e.target.value)}
                       placeholder="e.g. SMX Convention Center — Hall 1" className={inputClass} />
              </Field>
              <Field label="Event date">
                <input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} className={inputClass} />
              </Field>
            </div>
            <Actions
              onBack={() => setStep('choose')}
              busy={busy}
              disabled={Boolean(assistBlocker)}
              hint={assistBlocker}
              label="Generate layout in Review"
              busyLabel="Creating &amp; generating…"
              onSubmit={createAndSolve}
            />
          </div>
        )}

        {step === 'capture' && (
          <div className="mt-4 space-y-4">
            <p className="text-[13px] leading-relaxed text-venflo-text-soft">
                Name the project, then choose venue photos or a blueprint image.
                Review the detected structure and confirm its scale before applying the floor plan.
            </p>
            <Field label="Project name" required>
              <input ref={firstField} type="text" value={name} onChange={(e) => setName(e.target.value)}
                     placeholder="e.g. Tech Summit 2026" className={inputClass} />
            </Field>
            <Field label="Expected guests" required>
              <input type="number" min="1" max="5000" step="10" value={guests}
                     onChange={(e) => setGuests(e.target.value)} className={inputClass} />
            </Field>
            <Actions
              onBack={() => setStep('choose')}
              busy={busy}
              disabled={Boolean(blocker)}
              hint={blocker}
                label="Continue to capture"
              busyLabel="Creating…"
              onSubmit={() => createAndOpen('/planner/projects/:id/upload')}
            />
          </div>
        )}
      </div>
    </div>
  );
}

const inputClass =
  'w-full rounded-lg border border-venflo-border bg-white px-3.5 py-3 text-sm text-venflo-blue-dark outline-none transition focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/45';

function Field({ label, required, hint, children }) {
  return (
    <label className="block">
      <span className="mb-1.5 block font-['JetBrains_Mono'] text-[10.5px] font-semibold uppercase tracking-[0.12em] text-venflo-text-soft">
        {label}{required && ' *'}
      </span>
      {children}
      {hint && <span className="mt-1.5 block text-[11px] leading-relaxed text-venflo-text-soft">{hint}</span>}
    </label>
  );
}

function Actions({ onBack, onSubmit, busy, disabled, hint, label, busyLabel }) {
  return (
    <div className="pt-2">
      <div className="flex flex-wrap gap-3">
        <button onClick={onBack} disabled={busy}
                className="rounded-full border border-venflo-border px-4 py-2.5 text-sm font-semibold text-venflo-blue-dark transition-colors hover:bg-venflo-blue-tint focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45 disabled:opacity-50">
          Back
        </button>
        <button onClick={onSubmit} disabled={busy || disabled}
                className="rounded-full bg-venflo-blue px-6 py-2.5 text-sm font-semibold text-white shadow-[0_8px_20px_color-mix(in_srgb,var(--color-venflo-blue)_30%,transparent)] transition-colors hover:bg-venflo-blue-light focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-venflo-blue/45 disabled:cursor-not-allowed disabled:opacity-50">
          {busy ? busyLabel : label}
        </button>
      </div>
      {hint && !busy && <p className="mt-2 text-[12px] text-venflo-text-soft">{hint}</p>}
    </div>
  );
}
