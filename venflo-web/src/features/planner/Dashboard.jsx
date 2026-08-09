import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';

export default function Dashboard() {
  const { currentUser } = useSelector((state) => state.auth);
  const { projects } = useSelector((state) => state.projects);
  const { notifications } = useSelector((state) => state.notifications);

  const userProjects = projects.filter((p) => p.Proj_UserID === currentUser?.User_ID);
  const activeProjects = userProjects.filter((p) => p.Proj_Status === 'active');
  const avgCompliance = userProjects.length > 0
    ? Math.round(userProjects.reduce((s, p) => s + p.Proj_ComplianceScore, 0) / userProjects.length)
    : 0;
  const avgOptimization = userProjects.length > 0
    ? Math.round(userProjects.reduce((s, p) => s + p.Proj_OptimizationScore, 0) / userProjects.length)
    : 0;
  const unreadNotifs = notifications.filter((n) => !n.Notif_IsRead && n.Notif_UserID === currentUser?.User_ID);

  const isFree = currentUser?.User_Tier === 'free';
  const projectLimit = isFree ? 2 : Infinity;

  return (
    <div className="space-y-6">
      {/* Welcome banner */}
      <div className="bg-gradient-to-r from-venflo-blue to-venflo-blue-light rounded-xl p-6 text-white">
        <h1 className="text-2xl font-bold">Welcome back, {currentUser?.User_FirstName}</h1>
        <p className="text-white/70 text-sm mt-1">Here&apos;s your project overview for today.</p>
        <div className="mt-4 flex gap-3">
          <Link
            to={isFree && userProjects.length >= projectLimit ? '#' : '/planner/projects/new'}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
              isFree && userProjects.length >= projectLimit
                ? 'bg-venflo-gray-500 cursor-not-allowed'
                : 'bg-venflo-accent text-venflo-blue-dark hover:bg-venflo-accent-light'
            }`}
            onClick={(e) => {
              if (isFree && userProjects.length >= projectLimit) e.preventDefault();
            }}
          >
            + Create New Project
          </Link>
          <Link to="/planner/projects" className="px-4 py-2 rounded-lg border border-white/30 hover:bg-white/10 text-sm transition-colors">
            View All Projects
          </Link>
        </div>
        {isFree && userProjects.length >= projectLimit && (
          <p className="text-xs text-venflo-accent mt-2">
            Free tier limit reached (2 projects max).{' '}
            <Link to="/planner/settings/account" className="underline">Upgrade to Premium</Link>
          </p>
        )}
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-4 gap-4">
        <div className="bg-white rounded-xl p-5 border border-venflo-gray-200">
          <p className="text-xs text-venflo-gray-500 uppercase tracking-wide">Active Projects</p>
          <p className="text-3xl font-bold text-venflo-gray-900 mt-1">{activeProjects.length}</p>
          {isFree && <p className="text-xs text-venflo-gray-500 mt-1">of {projectLimit} max (Free)</p>}
        </div>
        <div className="bg-white rounded-xl p-5 border border-venflo-gray-200">
          <p className="text-xs text-venflo-gray-500 uppercase tracking-wide">Safety Compliance</p>
          <p className={`text-3xl font-bold mt-1 ${avgCompliance >= 80 ? 'text-venflo-green' : avgCompliance >= 60 ? 'text-venflo-accent' : 'text-venflo-red'}`}>
            {avgCompliance}%
          </p>
        </div>
        <div className="bg-white rounded-xl p-5 border border-venflo-gray-200">
          <p className="text-xs text-venflo-gray-500 uppercase tracking-wide">Avg Optimization</p>
          <p className="text-3xl font-bold text-venflo-gray-900 mt-1">{avgOptimization}%</p>
        </div>
        <div className="bg-white rounded-xl p-5 border border-venflo-gray-200">
          <p className="text-xs text-venflo-gray-500 uppercase tracking-wide">Unread Alerts</p>
          <p className="text-3xl font-bold text-venflo-gray-900 mt-1">{unreadNotifs.length}</p>
        </div>
      </div>

      {/* Active Floor Plans */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 p-5">
        <h2 className="text-lg font-semibold text-venflo-gray-900 mb-4">Active Floor Plans</h2>
        {activeProjects.length === 0 ? (
          <p className="text-venflo-gray-500 text-sm">No active projects. Create one to get started.</p>
        ) : (
          <div className="grid grid-cols-2 gap-4">
            {activeProjects.map((proj) => (
              <Link key={proj.Proj_ID} to={`/planner/projects/${proj.Proj_ID}/editor`}
                className="border border-venflo-gray-200 rounded-lg p-4 hover:border-venflo-blue transition-colors">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="font-semibold text-sm text-venflo-gray-900">{proj.Proj_Name}</h3>
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                    proj.Proj_Stability === 'stable' ? 'bg-green-100 text-green-700' :
                    proj.Proj_Stability === 'warning' ? 'bg-yellow-100 text-yellow-700' : 'bg-red-100 text-red-700'
                  }`}>
                    {proj.Proj_Stability}
                  </span>
                </div>
                <p className="text-xs text-venflo-gray-500">{proj.Proj_VenueName}</p>
                <div className="mt-2 flex items-center gap-3 text-xs text-venflo-gray-500">
                  <span>Occupancy: {proj.Proj_Occupancy}</span>
                  <span>Compliance: {proj.Proj_ComplianceScore}%</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* AI Insight Feed & Recent Activity */}
      <div className="grid grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-venflo-gray-200 p-5">
          <h2 className="text-lg font-semibold text-venflo-gray-900 mb-3">AI Insight Feed</h2>
          <div className="space-y-3">
            {unreadNotifs.slice(0, 3).map((n) => (
              <div key={n.Notif_ID} className={`p-3 rounded-lg text-sm ${
                n.Notif_Type === 'critical' ? 'bg-red-50 border border-red-100' :
                n.Notif_Type === 'warning' ? 'bg-yellow-50 border border-yellow-100' : 'bg-blue-50 border border-blue-100'
              }`}>
                <p className="font-semibold">{n.Notif_Title}</p>
                <p className="text-xs text-venflo-gray-500 mt-0.5">{n.Notif_Message}</p>
                <Link to={n.Notif_ActionLink} className="text-xs text-venflo-blue font-semibold mt-1 inline-block">
                  {n.Notif_Action} →
                </Link>
              </div>
            ))}
            {unreadNotifs.length === 0 && <p className="text-sm text-venflo-gray-500">No new insights. All clear!</p>}
          </div>
        </div>
        <div className="bg-white rounded-xl border border-venflo-gray-200 p-5">
          <h2 className="text-lg font-semibold text-venflo-gray-900 mb-3">Recent Activity</h2>
          <div className="space-y-2 text-sm text-venflo-gray-500">
            <p>• Compliance report generated for <strong>Tech Summit 2026</strong> — Aug 9</p>
            <p>• Constraint analysis flagged 3 violations — Aug 9</p>
            <p>• Project &quot;Medical Convention Expo&quot; updated — Aug 9</p>
            <p>• Fire code rule updated: RA 9514 § 10.2.1 — Aug 8</p>
            <p>• Simulation completed for Medical Convention Expo — Aug 7</p>
          </div>
        </div>
      </div>
    </div>
  );
}
