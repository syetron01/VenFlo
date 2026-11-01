import { useState, useEffect, useRef } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { createProjectAsync, autoArrangeAsync } from '../../store/projectSlice';
import { resolveVenueGeometry } from '../../utils/venueGeometry';
import './Dashboard.css';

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

function IconDraw({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3.5" y="3.5" width="17" height="17" rx="1.5" {...stroke} />
      <path d="M3.5 8.5h17M8.5 3.5v17" {...stroke} strokeDasharray="2 2.5" />
      <path d="M13 13.5h4.5v4h-4.5z" {...stroke} />
    </svg>
  );
}

function IconSolve({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3.5" y="4.5" width="17" height="15" rx="1.5" {...stroke} />
      <circle cx="8.4" cy="10" r="1.9" {...stroke} />
      <circle cx="15.6" cy="10" r="1.9" {...stroke} />
      <circle cx="8.4" cy="15.4" r="1.9" {...stroke} />
      <circle cx="15.6" cy="15.4" r="1.9" {...stroke} />
    </svg>
  );
}

function IconCapture({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 8.5V5.5a1.5 1.5 0 0 1 1.5-1.5h3M15.5 4h3A1.5 1.5 0 0 1 20 5.5v3M20 15.5v3a1.5 1.5 0 0 1-1.5 1.5h-3M8.5 20h-3A1.5 1.5 0 0 1 4 18.5v-3" {...stroke} />
      <circle cx="12" cy="12" r="3.2" {...stroke} />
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
  const [venueFilter, setVenueFilter] = useState('all');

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

  const visibleVenues = triaged.filter((p) => venueFilter === 'all' || (venueFilter === 'review' && p.Proj_ComplianceScore != null && p.Proj_ComplianceScore < CLEAR) || (venueFilter === 'unchecked' && p.Proj_ComplianceScore == null));
  return (
    <div className="vd-dashboard">
      <nav className="vd-mobile-nav" aria-label="Workspace"><Link to="/planner/dashboard" aria-current="page">Overview</Link><Link to="/planner/projects">Projects</Link><Link to="/planner/settings/account">Settings</Link></nav>
      <header className="vd-header"><div><h1>{greeting()}{currentUser?.User_FirstName ? ', ' + currentUser.User_FirstName : ''}.</h1><p>Let's get your next event ready.</p></div><button className="vd-button vd-button--primary" onClick={() => setShowCreateModal(true)}><IconDraw size={18} />Create new project</button></header>
      <div className="vd-summary" aria-label="Venue overview">
        <Stat label="Active venues" icon={<IconVenues />} value={active.length} sub={userProjects.length + ' projects in total'} />
        <Stat label="Average compliance" icon={<IconShield />} value={avgCompliance == null ? '—' : avgCompliance + '%'} sub={checked.length ? checked.length + ' checked venues' : 'No checks run yet'} tone={avgCompliance == null ? 'muted' : band(avgCompliance)} />
        <Stat label="Need review" icon={<IconAlert size={15} />} value={attention.length} sub="Below the 80% threshold" tone={attention.length ? 'fail' : 'muted'} />
        <Stat label="Never checked" icon={<IconUnmeasured />} value={unchecked.length} sub="Awaiting their first check" tone={unchecked.length ? 'watch' : 'muted'} />
      </div>
      <div className="vd-workspace">
        <section className="vd-venues" aria-labelledby="venues-heading">
          <div className="vd-section-heading"><div><h2 id="venues-heading">Your venues</h2><p>Review the layouts that need you first.</p></div><Link className="vd-text-link" to="/planner/projects">All projects <span aria-hidden="true">↗</span></Link></div>
          <div className="vd-filters" role="group" aria-label="Filter venues">{[['all', 'All active', active.length], ['review', 'Needs review', attention.length], ['unchecked', 'Unchecked', unchecked.length]].map(([value, label, count]) => <button key={value} type="button" aria-pressed={venueFilter === value} onClick={() => setVenueFilter(value)}>{label}{' '}<span>{count}</span></button>)}</div>
          <div className="vd-venue-list" aria-live="polite">
            {loading && <div className="vd-loading" role="status">Loading your venues…</div>}
            {!loading && visibleVenues.slice(0, 4).map((p) => <VenueCard key={p.Proj_ID} project={p} venueTypes={venueTypes} />)}
            {!loading && visibleVenues.length === 0 && <div className="vd-empty"><IconDraw size={32} /><h3>{active.length ? 'No venues in this view' : 'Make room for your next event'}</h3><p>{active.length ? 'Try another filter to see your active venues.' : 'Create a project, arrange the floor, and review its measurements in one place.'}</p><button className="vd-button" onClick={() => active.length ? setVenueFilter('all') : setShowCreateModal(true)}>{active.length ? 'Show all active venues' : 'Create your first project'}</button></div>}
          </div><div className="vd-triage"><IconInfo size={16} /><p><Triage total={active.length} attention={attention.length} unchecked={unchecked.length} loading={loading} /></p></div>
        </section>
        <aside className="vd-agenda" aria-label="Upcoming event and activity">
          <section className="vd-next-event"><div className="vd-section-heading"><h2>Up next</h2><IconVenues size={19} /></div>
            {nextEvent ? <><div className="vd-event-date">{new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(new Date(nextEvent.project.Proj_EventDate + 'T12:00:00'))}<span>{whenLabel(nextEvent.days)}</span></div><h3>{nextEvent.project.Proj_Name}</h3><p>{nextEvent.project.Proj_VenueName || 'Venue not named'}</p><Link className="vd-event-link" to={'/planner/projects/' + nextEvent.project.Proj_ID + '/editor'}>Open event plan <span aria-hidden="true">↗</span></Link></> : <><h3>Your next event starts here.</h3><p>Add an event date to a project and its upcoming deadline will appear here.</p><Link className="vd-event-link" to="/planner/projects">Go to projects <span aria-hidden="true">↗</span></Link></>}
          </section>
          <section className="vd-activity"><div className="vd-section-heading"><h2>Recent activity</h2><Link className="vd-text-link" to="/planner/notifications">View all</Link></div>{recentActivity.length ? <ol>{recentActivity.map((n) => <li key={n.Notif_ID}><span className={'vd-activity-dot vd-activity-dot--' + n.Notif_Type} /><div><h3>{n.Notif_Title}</h3><p>{n.Notif_Message}</p><time>{ago(n.Notif_CreatedAt) || ''}</time></div></li>)}</ol> : <p className="vd-quiet-empty">Your checks and simulations will appear here as you work.</p>}</section>
        </aside>
      </div>
      <section className="vd-alerts" aria-labelledby="alerts-heading"><div className="vd-section-heading"><h2 id="alerts-heading">Open alerts <span>{openAlerts.length}</span></h2><Link className="vd-text-link" to="/planner/notifications">View notifications <span aria-hidden="true">↗</span></Link></div>{openAlerts.length ? openAlerts.map((n) => <div key={n.Notif_ID} className={'vd-alert vd-alert--' + n.Notif_Type}><IconAlert size={19} /><div><h3>{n.Notif_Title}</h3><p>{n.Notif_Message}</p></div>{n.Notif_ActionLink && <Link to={n.Notif_ActionLink}>{n.Notif_Action || 'View'} <span aria-hidden="true">↗</span></Link>}</div>) : <div className="vd-alert vd-alert--empty"><IconShield size={23} /><div><h3>No open alerts</h3><p>New findings from your venue checks will appear here.</p></div></div>}</section>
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

function Triage({ total, attention, unchecked, loading }) {
  if (loading) return <>Loading your venues…</>;
  if (total === 0) {
    return <>No venues yet. Create one and VenFlo starts measuring it against RA 9514 as you build.</>;
  }
  if (attention > 0) {
    return (
      <>
        <b className="font-semibold text-venflo-red">{attention} of {total}</b> venues are below the
        compliance threshold.
        {unchecked > 0 && <> Another <b className="font-semibold text-venflo-accent">{unchecked}</b> {unchecked === 1 ? 'has' : 'have'} never been checked.</>}
      </>
    );
  }
  if (unchecked > 0) {
    return (
      <>
        <b className="font-semibold text-venflo-accent">{unchecked} of {total}</b> venues
        {unchecked === 1 ? ' has' : ' have'} never been checked against the fire code.
      </>
    );
  }
  return <>All <b className="font-semibold text-venflo-green">{total}</b> venues passed their last compliance check.</>;
}

function Stat({ label, icon, value, sub, tone = 'muted' }) {
  return <div className={'vd-stat vd-stat--' + tone}><div className="vd-stat-label">{icon}<span>{label}</span></div><div className="vd-stat-value">{value}</div><p>{sub}</p></div>;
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
        fill="#DDE1EC"
        d={`M0,0 H${width} V${height} H0 Z M${t},${t} H${width - t} V${height - t} H${t} Z`}
      />
      <rect x="0" y="0" width={width} height={height} fill="none"
            stroke="#1B1D29" strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
      <rect x={t} y={t} width={width - t * 2} height={height - t * 2} fill="none"
            stroke="#1B1D29" strokeWidth="0.9" vectorEffect="non-scaling-stroke" />

      {doors.map((d, i) => {
        const seg = doorSegment(d, width, height);
        if (!seg) return null;
        const [x1, y1, x2, y2] = seg;
        return (
          <g key={d.id ?? i}>
            {/* knock the opening out of the wall band, then draw the leaf */}
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#FBFBFD"
                  strokeWidth="9" vectorEffect="non-scaling-stroke" />
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={accent}
                  strokeWidth="3.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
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

  return <Link to={'/planner/projects/' + project.Proj_ID + '/editor'} className="vd-venue">
    <div className="vd-venue-plan">{room ? <><MiniPlan {...room} tone={tone} /><span>{room.width.toFixed(1)} × {room.height.toFixed(1)} m</span></> : <div className="vd-no-plan"><IconDraw size={25} /><span>Set up geometry</span></div>}</div>
    <div className="vd-venue-detail"><div className="vd-venue-title"><h3>{project.Proj_Name}</h3><span className={'vd-status vd-status--' + tone}>{tone === 'unchecked' ? 'Unchecked' : tone === 'clear' ? 'Above threshold' : 'Needs review'}</span></div><p>{project.Proj_VenueName || 'No venue named'}</p><div className="vd-venue-meta"><span>{project.Proj_Occupancy ? project.Proj_Occupancy + ' guests' : 'Occupancy not set'}</span><span>{checkedAt ? 'Checked ' + checkedAt : 'No check recorded'}</span></div></div>
    <div className={'vd-venue-score vd-venue-score--' + tone}><strong>{score == null ? '—' : Math.round(score) + '%'}</strong><span>Compliance</span></div><svg className="vd-venue-arrow" width="19" height="19" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-5-5 5 5-5 5" {...stroke} /></svg>
  </Link>;
}

/* ----------------------------------------------------------------- modal */

// `premium` mirrors the KB feature matrix: a free account sets the room up by
// hand. The solver and the four-corner capture are Premium, and the backend
// enforces both (402), so this only decides how the choice is presented.
const MODES = [
  {
    id: 'manual',
    icon: <IconDraw />,
    title: 'Custom',
    body: 'Start from a blank room and place every asset yourself.',
    premium: false,
  },
  {
    id: 'assist',
    icon: <IconSolve />,
    title: 'AI-assisted',
    body: 'Answer a few questions and the constraint solver proposes a compliant layout.',
    premium: true,
  },
  {
    id: 'capture',
    icon: <IconCapture />,
      title: 'Captured photos',
      body: 'Use venue photos or a blueprint image to build a reviewed, scaled floor plan.',
    premium: true,
  },
];

function CreateProjectModal({ venueTypes, isFree, onClose, dispatch, navigate }) {
  const [step, setStep] = useState('choose');
  const [name, setName] = useState('');
  const [venueTypeId, setVenueTypeId] = useState('');
  const [venueName, setVenueName] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [guests, setGuests] = useState(100);
  const [captureSource, setCaptureSource] = useState('photos');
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

  const createAndSolve = async () => {
    const project = await create();
    if (!project) return;
    const review = `/planner/projects/${project.Proj_ID}/review`;

    /* Without a venue type there is no room yet, so there is nothing for the
       solver to arrange — the planner describes the room to the assistant on
       the Review screen instead, and arranges it from there. */
    if (!venueTypeId) {
      navigate(review, { state: { mode: 'assist' } });
      return;
    }

    setBusy(true);
    try {
      // A brand-new project has an empty canvas, so this is the one place
      // the solver is asked to generate rather than arrange.
      await dispatch(autoArrangeAsync({ projectId: project.Proj_ID, generate: true })).unwrap();
      navigate(review, { state: { mode: 'assist' } });
    } catch (err) {
      // The project exists — say so, rather than implying nothing happened.
      setError(`${typeof err === 'string' ? err : 'The solver failed'}. The project was created; open it and arrange it by hand.`);
    } finally {
      setBusy(false);
    }
  };

  /* One message naming the field that is actually holding the form up — a
     disabled button with no reason was why the old "Create" silently did
     nothing when the name was blank. */
  const guestsOk = Number(guests) > 0;
  const nameOk = name.trim().length > 0;
  const blocker = !nameOk ? 'Give the project a name to continue.'
    : !guestsOk ? 'Enter how many guests you expect.'
      : null;
  /* Venue type is a shortcut, not a gate: a planner with a real room of their
     own describes it to the assistant on the Review screen instead. */
  const assistBlocker = blocker;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => !busy && onClose()} />

      <div role="dialog" aria-modal="true" aria-labelledby="create-title"
           className="relative z-10 max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-1 flex items-start justify-between gap-4">
          <h2 id="create-title" className="text-lg font-bold text-venflo-text">Create new project</h2>
          <button onClick={onClose} disabled={busy} aria-label="Close"
                  className="rounded p-1 text-venflo-text-soft hover:bg-venflo-gray-50 hover:text-venflo-text">
            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" {...stroke} strokeWidth="1.8" />
            </svg>
          </button>
        </div>

        {error && (
          <p role="alert" className="mt-3 rounded-lg border border-venflo-red/25 bg-venflo-red-tint p-3 text-[12.5px] font-semibold text-venflo-red">
            {error}
          </p>
        )}

        {step === 'choose' && (
          <>
            <p className="mb-4 mt-1 text-[13px] text-venflo-text-soft">
              How do you want to set up the floor plan?
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              {MODES.map((m, i) => {
                const locked = isFree && m.premium;
                return (
                  <button
                    key={m.id}
                    ref={i === 0 ? firstField : null}
                    onClick={() => !locked && setStep(m.id)}
                    disabled={locked}
                    title={locked ? 'Premium feature — upgrade in Account Settings' : undefined}
                    className={`flex flex-col rounded-xl border-2 p-4 text-left transition-colors ${
                      locked
                        ? 'border-venflo-border bg-[#F7F8FC] opacity-60 cursor-not-allowed'
                        : 'border-venflo-border hover:border-venflo-blue hover:bg-venflo-navy-tint'
                    }`}
                  >
                    <span className="mb-2.5 text-venflo-blue">{m.icon}</span>
                    <span className="text-[13.5px] font-bold text-venflo-text">
                      {m.title}{locked && <span className="ml-1.5 text-[10px] font-bold text-venflo-text-soft">🔒 PRO</span>}
                    </span>
                    <span className="mt-1 text-[11.5px] leading-snug text-venflo-text-soft">{m.body}</span>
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
              The heuristic constraint solver places assets and keeps aisles, exits and clearances
              inside the RA 9514 limits. You review and adjust everything it proposes.
            </p>
            <Field label="Project name" required>
              <input ref={firstField} type="text" value={name} onChange={(e) => setName(e.target.value)}
                     placeholder="e.g. Tech Summit 2026" className={inputClass} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Venue type"
                     hint="Optional — pick a template for a quick start, or skip it and describe your own room to the assistant next.">
                <select value={venueTypeId} onChange={(e) => setVenueTypeId(e.target.value)} className={inputClass}>
                  <option value="">Skip — I&apos;ll describe the room</option>
                  {venueTypes.map((vt) => (
                    <option key={vt.VenuT_ID} value={vt.VenuT_ID}>{vt.VenuT_Name} ({vt.VenuT_Area} m²)</option>
                  ))}
                </select>
              </Field>
              <Field label="Expected guests" required>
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
              disabled={Boolean(assistBlocker)}
              hint={assistBlocker}
              label={venueTypeId ? 'Generate the layout' : 'Describe the room to the assistant'}
              busyLabel={venueTypeId ? 'Solving the layout…' : 'Creating…'}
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
  'w-full rounded-lg border border-venflo-border bg-white px-3.5 py-3 text-sm outline-none focus:border-transparent focus:ring-2 focus:ring-venflo-blue';

function Field({ label, required, hint, children }) {
  return (
    <label className="block">
      <span className="mb-1.5 block font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-venflo-text-soft">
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
                className="rounded-lg border border-venflo-border px-4 py-2.5 text-sm font-semibold text-venflo-text hover:bg-[#F7F8FC] disabled:opacity-50">
          Back
        </button>
        <button onClick={onSubmit} disabled={busy || disabled}
                className="rounded-lg bg-venflo-blue px-6 py-2.5 text-sm font-bold text-white hover:bg-venflo-blue-light disabled:cursor-not-allowed disabled:opacity-50">
          {busy ? busyLabel : label}
        </button>
      </div>
      {hint && !busy && <p className="mt-2 text-[11.5px] text-venflo-text-soft">{hint}</p>}
    </div>
  );
}
