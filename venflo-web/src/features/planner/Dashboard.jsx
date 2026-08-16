import { useState, useEffect } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { createProjectAsync, autoArrangeAsync } from '../../store/projectSlice';

/* Inline SVG icons matching HTML prototype Dashboard */
function IconBox({ size = 14 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none"><rect x="3" y="4" width="18" height="14" rx="2" stroke="#1A2B6D" strokeWidth="1.6"/><path d="M3 9h18" stroke="#1A2B6D" strokeWidth="1.6"/></svg>;
}
function IconShield({ size = 14 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none"><path d="M12 3l7 3v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z" stroke="#1A2B6D" strokeWidth="1.6"/></svg>;
}
function IconChart({ size = 14 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8" stroke="#1A2B6D" strokeWidth="1.6"/><path d="M12 12l4-3" stroke="#1A2B6D" strokeWidth="1.6" strokeLinecap="round"/></svg>;
}
function IconThunder({ size = 13 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none"><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" stroke="#1A2B6D" strokeWidth="1.6" strokeLinejoin="round"/></svg>;
}
function IconWarning({ size = 13 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none"><path d="M12 3l9 16H3l9-16z" stroke="#D33B3B" strokeWidth="1.6" strokeLinejoin="round"/><path d="M12 10v4" stroke="#D33B3B" strokeWidth="1.6" strokeLinecap="round"/><circle cx="12" cy="17" r="0.8" fill="#D33B3B"/></svg>;
}

export default function Dashboard() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { currentUser } = useSelector((state) => state.auth);
  const { projects } = useSelector((state) => state.projects);
  const { notifications } = useSelector((state) => state.notifications);
  const { venueTypes } = useSelector((state) => state.assets);

  const [showCreateModal, setShowCreateModal] = useState(false);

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
  const [createStep, setCreateStep] = useState('choose');
  const [name, setName] = useState('');
  const [venueTypeId, setVenueTypeId] = useState('');
  const [venueName, setVenueName] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [eventType, setEventType] = useState('Conference');
  const [guests, setGuests] = useState(100);
  const [generating, setGenerating] = useState(false);

  // Real activity + alerts, derived from the user's notifications.
  const userNotifs = notifications
    .filter((n) => n.Notif_UserID === currentUser?.User_ID)
    .slice()
    .sort((a, b) => new Date(b.Notif_CreatedAt || 0) - new Date(a.Notif_CreatedAt || 0));
  const recentActivity = userNotifs.slice(0, 5);
  const openAlerts = userNotifs
    .filter((n) => !n.Notif_IsRead && (n.Notif_Type === 'critical' || n.Notif_Type === 'warning'))
    .slice(0, 3);

  const userProjects = projects.filter((p) => p.Proj_UserID === currentUser?.User_ID);
  const activeProjects = userProjects.filter((p) => p.Proj_Status === 'active');
  // Average across CHECKED projects only. Including never-checked projects as
  // 0 dragged the figure down and misrepresented the portfolio.
  const checkedProjects = userProjects.filter((p) => p.Proj_ComplianceScore != null);
  const avgCompliance = checkedProjects.length > 0
    ? Math.round(checkedProjects.reduce((s, p) => s + p.Proj_ComplianceScore, 0) / checkedProjects.length)
    : null;
  const optimizedProjects = userProjects.filter((p) => p.Proj_OptimizationScore != null);
  const avgOptimization = optimizedProjects.length > 0
    ? Math.round(optimizedProjects.reduce((s, p) => s + p.Proj_OptimizationScore, 0) / optimizedProjects.length)
    : null;
  const unreadNotifs = notifications.filter((n) => !n.Notif_IsRead && n.Notif_UserID === currentUser?.User_ID);

  const isFree = currentUser?.User_Tier === 'free';
  const projectLimit = isFree ? 2 : Infinity;

  const handleManualCreate = async () => {
    if (!name.trim()) return;
    try {
      const newProject = await dispatch(createProjectAsync({
        name: name.trim(),
        venueTypeId: venueTypeId || null,
        venueName: venueName.trim() || 'Untitled Venue',
        eventDate: eventDate || new Date().toISOString().split('T')[0],
      })).unwrap();
      setShowCreateModal(false);
      resetForm();
      navigate(`/planner/projects/${newProject.Proj_ID}/editor`);
    } catch (err) {
      alert(err || 'Failed to create project. Please try again.');
    }
  };

  const handleCreateAndGo = async (path) => {
    if (!name.trim()) return;
    try {
      const newProject = await dispatch(createProjectAsync({
        name: name.trim(),
        venueTypeId: venueTypeId || null,
        venueName: venueName.trim() || 'Untitled Venue',
        eventDate: eventDate || new Date().toISOString().split('T')[0],
      })).unwrap();
      setShowCreateModal(false);
      resetForm();
      navigate(path.replace('latest', newProject.Proj_ID));
    } catch (err) {
      alert(err || 'Failed to create project. Please try again.');
    }
  };

  const handleAIAssisted = async () => {
    if (!name.trim() || !venueTypeId || !guests) return;
    setGenerating(true);
    try {
      // 1. Create the project with the questionnaire answers
      const newProject = await dispatch(createProjectAsync({
        name: name.trim(),
        venueTypeId,
        venueName: venueName.trim() || 'AI-Proposed Venue',
        eventDate: eventDate || new Date().toISOString().split('T')[0],
        occupancy: Number(guests),
      })).unwrap();
      // 2. Run the heuristic solver to propose a compliant layout
      await dispatch(autoArrangeAsync(newProject.Proj_ID)).unwrap();
      setShowCreateModal(false);
      resetForm();
      // 3. Navigate to Review & Confirm in AI-assisted mode
      navigate(`/planner/projects/${newProject.Proj_ID}/review`, { state: { mode: 'assist' } });
    } catch (err) {
      alert(err || 'Failed to generate layout. Please try again.');
    } finally {
      setGenerating(false);
    }
  };

  const resetForm = () => { setCreateStep('choose'); setName(''); setVenueTypeId(''); setVenueName(''); setEventDate(''); setEventType('Conference'); setGuests(100); };

  return (
    <div>
      {/* ===== WELCOME BANNER — matching HTML prototype ===== */}
      <div className="relative overflow-hidden rounded-xl mb-7" style={{ background: 'linear-gradient(135deg, #1A2B6D 0%, #132057 100%)', padding: '32px 36px', color: 'white' }}>
        <div className="relative z-10 max-w-[520px]">
          <h1 className="text-[22px] font-bold leading-tight mb-2">Welcome to VenFlo — plan smarter, build safer.</h1>
          <p className="text-[13px] text-white/70 leading-relaxed mb-5">Automate asset placement, validate fire-code compliance against RA 9514, and visualize crowd density in minutes.</p>
          <div className="relative inline-block">
            <button
              onClick={() => setShowCreateModal(!showCreateModal)}
              className="bg-white text-venflo-blue border-none rounded-lg px-[18px] py-[11px] text-[13px] font-bold flex items-center gap-2 cursor-pointer hover:bg-[#EEF1FB]"
            >
              Create New Project
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2 6h8M6 2l4 4-4 4" stroke="#1A2B6D" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
            </button>
          </div>
        </div>
        {/* Decorative grid */}
        <div className="absolute right-0 top-0 bottom-0 w-[280px] opacity-70"
          style={{
            backgroundImage: 'linear-gradient(rgba(255,255,255,0.07) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.07) 1px, transparent 1px)',
            backgroundSize: '24px 24px',
            maskImage: 'linear-gradient(to left, black, transparent)',
            WebkitMaskImage: 'linear-gradient(to left, black, transparent)',
          }}
        />
      </div>

      {/* ===== STAT CARDS — matching HTML prototype ===== */}
      <p className="text-[11px] font-bold text-venflo-text-soft tracking-[0.08em] uppercase mb-3">Overview</p>
      <div className="flex gap-4 mb-7">
        <div className="flex-1 bg-white border border-venflo-border rounded-xl p-[18px_20px]">
          <div className="flex items-center justify-between mb-3.5">
            <span className="text-[11px] font-bold text-venflo-text-soft tracking-[0.06em] uppercase">Active Projects</span>
            <div className="w-7 h-7 rounded-[7px] bg-venflo-navy-tint flex items-center justify-center"><IconBox /></div>
          </div>
          <div className="flex items-baseline gap-2.5">
            <span className="text-[28px] font-bold tracking-[-0.01em] text-venflo-text">{activeProjects.length}</span>
            {isFree && <span className="text-[11px] font-bold px-2 py-[3px] rounded-[20px] bg-venflo-green-tint text-venflo-green">of {projectLimit} max</span>}
          </div>
        </div>
        <div className="flex-1 bg-white border border-venflo-border rounded-xl p-[18px_20px]">
          <div className="flex items-center justify-between mb-3.5">
            <span className="text-[11px] font-bold text-venflo-text-soft tracking-[0.06em] uppercase">Safety Compliance</span>
            <div className="w-7 h-7 rounded-[7px] bg-venflo-navy-tint flex items-center justify-center"><IconShield /></div>
          </div>
          <div className="flex items-baseline gap-2.5">
            <span className="text-[28px] font-bold tracking-[-0.01em] text-venflo-text">
              {avgCompliance == null ? '—' : `${avgCompliance}%`}
            </span>
            {avgCompliance == null ? (
              <span className="text-[11px] font-bold px-2 py-[3px] rounded-[20px] bg-venflo-gray-100 text-venflo-text-soft">
                No checks yet
              </span>
            ) : (
              <span className={`text-[11px] font-bold px-2 py-[3px] rounded-[20px] ${avgCompliance >= 80 ? 'bg-venflo-green-tint text-venflo-green' : 'bg-venflo-red-tint text-venflo-red'}`}>
                {avgCompliance >= 80 ? 'High' : 'Needs Work'}
              </span>
            )}
          </div>
          {avgCompliance != null && checkedProjects.length < userProjects.length && (
            <p className="text-[10.5px] text-venflo-text-soft mt-1">
              Based on {checkedProjects.length} of {userProjects.length} projects checked
            </p>
          )}
        </div>
        <div className="flex-1 bg-white border border-venflo-border rounded-xl p-[18px_20px]">
          <div className="flex items-center justify-between mb-3.5">
            <span className="text-[11px] font-bold text-venflo-text-soft tracking-[0.06em] uppercase">Avg. Optimization</span>
            <div className="w-7 h-7 rounded-[7px] bg-venflo-navy-tint flex items-center justify-center"><IconChart /></div>
          </div>
          <div className="flex items-baseline gap-2.5">
            <span className="text-[28px] font-bold tracking-[-0.01em] text-venflo-text">
              {avgOptimization == null ? '—' : `${avgOptimization}%`}
            </span>
          </div>
          {avgOptimization == null && (
            <p className="text-[10.5px] text-venflo-text-soft mt-1">Not yet measured</p>
          )}
        </div>
      </div>

      {/* ===== CONTENT GRID ===== */}
      <div className="grid gap-5" style={{ gridTemplateColumns: '1fr 320px', alignItems: 'start' }}>
        {/* Left column */}
        <div>
          {/* Active Floor Plans */}
          <div className="flex items-center justify-between mb-3">
            <p className="text-[11px] font-bold text-venflo-text-soft tracking-[0.08em] uppercase">Active Floor Plans</p>
            <div className="flex gap-2.5">
              <button className="bg-white border border-venflo-border rounded-lg px-3.5 py-2 text-xs font-semibold text-venflo-text flex items-center gap-1.5 hover:bg-[#F7F8FC]">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M4 5h16M7 12h10M10 19h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
                Filter
              </button>
              <Link to="/planner/projects" className="bg-white border border-venflo-border rounded-lg px-3.5 py-2 text-xs font-semibold text-venflo-text flex items-center gap-1.5 hover:bg-[#F7F8FC]">View All</Link>
            </div>
          </div>

          <div className="flex gap-4 mb-5">
            {activeProjects.slice(0, 2).map((proj) => (
              <Link key={proj.Proj_ID} to={`/planner/projects/${proj.Proj_ID}/editor`} className="flex-1 border border-venflo-border rounded-xl overflow-hidden bg-white hover:border-venflo-blue transition-colors">
                <div className="bg-[#FBFBFD] h-[190px] flex items-center justify-center border-b border-venflo-border">
                  <svg viewBox="0 0 220 150" fill="none" className="w-[92%] h-[92%]">
                    <rect x="4" y="4" width="212" height="142" rx="2" stroke="#1B1D29" strokeWidth="2"/>
                    <rect x="94" y="0" width="30" height="8" fill="#F5F6FA" stroke="#1B1D29" strokeWidth="1.4"/>
                    {[...Array(6)].map((_, i) => (
                      <circle key={i} cx={55 + (i % 3) * 50} cy={40 + Math.floor(i / 3) * 55} r="14" fill="none" stroke="#1B1D29" strokeWidth="1.2"/>
                    ))}
                    <rect x="10" y="120" width="24" height="18" stroke="#1B1D29" strokeWidth="1.2"/>
                    <text x="12" y="132" fontSize="6" fill="#6B7280">STAGE</text>
                  </svg>
                </div>
                <div className="p-4 pb-4">
                  <div className="text-sm font-bold mb-2.5 leading-tight text-venflo-text">{proj.Proj_Name}</div>
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="text-venflo-text-soft">Occupancy: {proj.Proj_Occupancy}</span>
                    <span className={`font-bold ${proj.Proj_Stability === 'stable' ? 'text-venflo-green' : 'text-venflo-red'}`}>
                      {proj.Proj_Stability === 'stable' ? 'Stable' : 'Violation'}
                    </span>
                  </div>
                  <div className="h-1.5 rounded bg-venflo-border overflow-hidden">
                    <div className={`h-full rounded ${proj.Proj_Stability === 'stable' ? 'bg-venflo-green' : 'bg-venflo-red'}`} style={{ width: proj.Proj_Stability === 'stable' ? '78%' : '96%' }} />
                  </div>
                </div>
              </Link>
            ))}
            {activeProjects.length === 0 && (
              <p className="text-venflo-text-soft text-sm py-8">No active projects. Create one to get started.</p>
            )}
          </div>

          {/* Recent Activity — driven by the user's real notifications.
              This was previously five hardcoded entries naming a teammate and
              projects that do not exist in the database. */}
          <div className="bg-white border border-venflo-border rounded-xl p-5">
            <p className="text-[11px] font-bold text-venflo-text-soft tracking-[0.08em] uppercase mb-0">Recent Activity</p>
            <div className="space-y-0">
              {recentActivity.map((n) => (
                <div key={n.Notif_ID} className="flex items-start gap-3 py-3 border-b border-venflo-border last:border-b-0 last:pb-0">
                  <div className={`w-2 h-2 rounded-full mt-[5px] flex-shrink-0 ${
                    n.Notif_Type === 'critical' ? 'bg-venflo-red'
                      : n.Notif_Type === 'warning' ? 'bg-venflo-accent' : 'bg-venflo-blue'
                  }`} />
                  <div className="text-[12.5px] leading-relaxed text-venflo-text flex-1">
                    <b>{n.Notif_Title}</b> — {n.Notif_Message}
                  </div>
                  <div className="text-[11px] text-venflo-text-soft whitespace-nowrap ml-auto">
                    {n.Notif_CreatedAt ? new Date(n.Notif_CreatedAt).toLocaleDateString() : ''}
                  </div>
                </div>
              ))}
              {recentActivity.length === 0 && (
                <p className="text-[12.5px] text-venflo-text-soft py-6 text-center">
                  No activity yet. Create a project to get started.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Right column — Alerts.
            Previously an "AI Insight Feed" of three hardcoded cards: an
            invented "14% flow improvement" proposal, a fabricated Hall C fire
            code violation, and a tip pointing at a PDF export that does not
            exist. Nothing generated any of it. It now surfaces the user's real
            unresolved alerts. */}
        <div className="bg-white border border-venflo-border rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <p className="text-[11px] font-bold text-venflo-text-soft tracking-[0.08em] uppercase">Alerts</p>
            <Link to="/planner/notifications" className="text-[11px] font-bold text-venflo-blue hover:underline">View all</Link>
          </div>

          {openAlerts.map((n) => {
            const critical = n.Notif_Type === 'critical';
            return (
              <div key={n.Notif_ID}
                className={`rounded-lg p-3.5 mb-3 ${critical ? 'bg-venflo-red-tint' : 'bg-venflo-blue-tint'}`}>
                <div className={`flex items-center gap-2 text-[12.5px] font-bold mb-1.5 ${critical ? 'text-venflo-red' : 'text-venflo-blue'}`}>
                  {critical ? <IconWarning size={13} /> : <IconThunder size={13} />}
                  {n.Notif_Title}
                </div>
                <p className="text-xs text-venflo-text-soft leading-relaxed mb-2.5">{n.Notif_Message}</p>
                {n.Notif_ActionLink && (
                  <Link to={n.Notif_ActionLink}
                    className={`text-xs font-bold ${critical ? 'text-venflo-red' : 'text-venflo-blue'}`}>
                    {n.Notif_Action || 'View'} →
                  </Link>
                )}
              </div>
            );
          })}

          {openAlerts.length === 0 && (
            <div className="bg-venflo-navy-tint rounded-lg p-3.5">
              <p className="text-[11.5px] text-venflo-blue leading-relaxed">
                No open alerts. Run a compliance check on a project to see findings here.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* ===== CREATE PROJECT MODAL — 3 modes per KB: Custom, AI-Assisted, Snap-a-Photos ===== */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => { setShowCreateModal(false); resetForm(); }} />
          <div className="relative bg-white rounded-2xl shadow-xl max-w-xl w-full mx-4 p-6 z-10">
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-lg font-bold text-venflo-text">Create New Project</h2>
              <button onClick={() => { setShowCreateModal(false); resetForm(); }} className="text-venflo-text-soft hover:text-venflo-text text-lg leading-none">✕</button>
            </div>
            {createStep === 'choose' && (
              <>
                <p className="text-[13px] text-venflo-text-soft mb-4">How would you like to set up your floor plan?</p>
                <div className="grid grid-cols-3 gap-3">
                  {/* 1. Custom — Manual Direct */}
                  <button onClick={() => setCreateStep('manual')}
                    className="p-4 rounded-xl border-2 border-venflo-border hover:border-venflo-blue hover:bg-blue-50/40 text-left transition-colors flex flex-col">
                    <div className="text-2xl mb-2">✏️</div>
                    <h3 className="font-bold text-[13.5px] text-venflo-text">Custom</h3>
                    <p className="text-[11.5px] text-venflo-text-soft mt-1 leading-snug">Manual setup. Start from a blank canvas and place assets yourself.</p>
                  </button>
                  {/* 2. AI-Assisted — Manual Inputs */}
                  <button onClick={() => setCreateStep('assist')}
                    className="p-4 rounded-xl border-2 border-venflo-border hover:border-venflo-blue hover:bg-blue-50/40 text-left transition-colors flex flex-col">
                    <div className="text-2xl mb-2">🤖</div>
                    <h3 className="font-bold text-[13.5px] text-venflo-text">AI-Assisted</h3>
                    <p className="text-[11.5px] text-venflo-text-soft mt-1 leading-snug">Answer a few questions — AI proposes a compliant layout.</p>
                  </button>
                  {/* 3. Snap-a-Photos — Premium */}
                  <button onClick={() => !isFree && setCreateStep('ai')} disabled={isFree}
                    className={`p-4 rounded-xl border-2 text-left transition-colors flex flex-col relative ${isFree ? 'border-venflo-border bg-venflo-gray-100 cursor-not-allowed opacity-60' : 'border-venflo-border hover:border-venflo-blue hover:bg-blue-50/40'}`}>
                    <span className="absolute top-2.5 right-2.5 text-[9px] font-bold px-2 py-0.5 rounded-full bg-venflo-accent-light text-venflo-accent">PRO</span>
                    <div className="text-2xl mb-2">📸</div>
                    <h3 className="font-bold text-[13.5px] text-venflo-text">Snap-a-Photos</h3>
                    <p className="text-[11.5px] text-venflo-text-soft mt-1 leading-snug">Capture the venue&apos;s 4 corners — AI builds the floor plan.</p>
                    {isFree && <p className="text-[11px] text-venflo-red mt-2 font-semibold">🔒 Premium feature</p>}
                  </button>
                </div>
              </>
            )}
            {createStep === 'manual' && (
              <div className="space-y-4">
                <div>
                  <label className="block text-[11.5px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Project Name *</label>
                  <input type="text" value={name} onChange={(e) => setName(e.target.value)}
                    className="w-full px-3.5 py-3 border border-venflo-border rounded-lg text-sm outline-none focus:ring-2 focus:ring-venflo-blue focus:border-transparent bg-white"
                    placeholder="e.g., Tech Summit 2026" />
                </div>
                <div>
                  <label className="block text-[11.5px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Venue Type</label>
                  <select value={venueTypeId} onChange={(e) => setVenueTypeId(e.target.value)}
                    className="w-full px-3.5 py-3 border border-venflo-border rounded-lg text-sm outline-none bg-white">
                    <option value="">Select venue type...</option>
                    {venueTypes.map((vt) => (
                      <option key={vt.VenuT_ID} value={vt.VenuT_ID}>{vt.VenuT_Name} ({vt.VenuT_Area} sqm)</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11.5px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Venue Name</label>
                  <input type="text" value={venueName} onChange={(e) => setVenueName(e.target.value)}
                    className="w-full px-3.5 py-3 border border-venflo-border rounded-lg text-sm outline-none focus:ring-2 focus:ring-venflo-blue focus:border-transparent bg-white"
                    placeholder="e.g., SMX Convention Center — Function Room 1" />
                </div>
                <div>
                  <label className="block text-[11.5px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Event Date</label>
                  <input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)}
                    className="w-full px-3.5 py-3 border border-venflo-border rounded-lg text-sm outline-none focus:ring-2 focus:ring-venflo-blue focus:border-transparent bg-white" />
                </div>
                <div className="flex gap-3 pt-2">
                  <button onClick={() => setCreateStep('choose')} className="px-4 py-2.5 border border-venflo-border rounded-lg text-sm font-semibold text-venflo-text hover:bg-[#F7F8FC]">Back</button>
                  <button onClick={handleManualCreate} className="px-6 py-2.5 bg-venflo-blue text-white rounded-lg text-sm font-bold hover:bg-venflo-blue-light">Create &amp; Open Editor</button>
                </div>
              </div>
            )}
            {createStep === 'assist' && (
              <div className="space-y-4">
                <p className="text-sm text-venflo-text-soft">Answer a few questions and the AI will propose a compliant layout using the heuristic constraint solver.</p>
                <div>
                  <label className="block text-[11.5px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Project Name *</label>
                  <input type="text" value={name} onChange={(e) => setName(e.target.value)}
                    className="w-full px-3.5 py-3 border border-venflo-border rounded-lg text-sm outline-none focus:ring-2 focus:ring-venflo-blue focus:border-transparent bg-white"
                    placeholder="e.g., Tech Summit 2026" />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11.5px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Event Type</label>
                    <select value={eventType} onChange={(e) => setEventType(e.target.value)}
                      className="w-full px-3.5 py-3 border border-venflo-border rounded-lg text-sm outline-none bg-white">
                      <option>Conference</option>
                      <option>Trade Show / Exhibition</option>
                      <option>Seminar</option>
                      <option>Cocktail Reception</option>
                      <option>Banquet</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11.5px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Expected Guests *</label>
                    <input type="number" min="10" max="2000" step="10" value={guests} onChange={(e) => setGuests(parseInt(e.target.value) || 100)}
                      className="w-full px-3.5 py-3 border border-venflo-border rounded-lg text-sm outline-none focus:ring-2 focus:ring-venflo-blue focus:border-transparent bg-white" />
                  </div>
                </div>
                <div>
                  <label className="block text-[11.5px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Venue Type *</label>
                  <select value={venueTypeId} onChange={(e) => setVenueTypeId(e.target.value)}
                    className="w-full px-3.5 py-3 border border-venflo-border rounded-lg text-sm outline-none bg-white">
                    <option value="">Select venue type...</option>
                    {venueTypes.map((vt) => (
                      <option key={vt.VenuT_ID} value={vt.VenuT_ID}>{vt.VenuT_Name} ({vt.VenuT_Area} sqm)</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11.5px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Venue Name</label>
                  <input type="text" value={venueName} onChange={(e) => setVenueName(e.target.value)}
                    className="w-full px-3.5 py-3 border border-venflo-border rounded-lg text-sm outline-none focus:ring-2 focus:ring-venflo-blue focus:border-transparent bg-white"
                    placeholder="e.g., SMX Convention Center — Function Room 1" />
                </div>
                <div>
                  <label className="block text-[11.5px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Event Date</label>
                  <input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)}
                    className="w-full px-3.5 py-3 border border-venflo-border rounded-lg text-sm outline-none focus:ring-2 focus:ring-venflo-blue focus:border-transparent bg-white" />
                </div>
                <div className="flex gap-3 pt-2">
                  <button onClick={() => setCreateStep('choose')} disabled={generating}
                    className="px-4 py-2.5 border border-venflo-border rounded-lg text-sm font-semibold text-venflo-text hover:bg-[#F7F8FC]">Back</button>
                  <button onClick={handleAIAssisted} disabled={generating}
                    className="px-6 py-2.5 bg-venflo-blue text-white rounded-lg text-sm font-bold hover:bg-venflo-blue-light disabled:opacity-60 disabled:cursor-wait">
                    {generating ? 'Generating AI Layout…' : 'Generate AI Layout'}
                  </button>
                </div>
              </div>
            )}
            {createStep === 'ai' && (
              <div className="space-y-4">
                <p className="text-sm text-venflo-text-soft">Enter a name for your project, then proceed to shoot the 4 corners of your venue.</p>
                <div>
                  <label className="block text-[11.5px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">Project Name *</label>
                  <input type="text" value={name} onChange={(e) => setName(e.target.value)}
                    className="w-full px-3.5 py-3 border border-venflo-border rounded-lg text-sm outline-none focus:ring-2 focus:ring-venflo-blue focus:border-transparent bg-white"
                    placeholder="e.g., Tech Summit 2026" />
                </div>
                <div className="flex gap-3 pt-2">
                  <button onClick={() => setCreateStep('choose')} className="px-4 py-2.5 border border-venflo-border rounded-lg text-sm font-semibold text-venflo-text hover:bg-[#F7F8FC]">Back</button>
                  <button onClick={() => handleCreateAndGo('/planner/projects/latest/upload')} className="px-6 py-2.5 bg-venflo-accent text-white rounded-lg text-sm font-bold hover:bg-[#d0992b]">Continue to Photo Capture →</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
