import { useParams, Link } from 'react-router-dom';
import { useSelector } from 'react-redux';

export default function FlowAnalytics() {
  const { id } = useParams();
  const { currentUser } = useSelector((state) => state.auth);
  const isFree = currentUser?.User_Tier === 'free';

  if (isFree) {
    return (
      <div className="max-w-2xl mx-auto text-center py-16">
        <div className="text-6xl mb-4">🔒</div>
        <h1 className="text-xl font-bold text-venflo-gray-900 mb-2">Flow Analytics — Premium Feature</h1>
        <p className="text-venflo-gray-500 mb-6">View heatmaps, stats, and export simulation reports. Upgrade to Premium.</p>
        <Link to="/planner/settings/account" className="px-6 py-2 bg-venflo-accent text-venflo-blue-dark rounded-lg font-semibold">Upgrade to Premium</Link>
      </div>
    );
  }

  const stats = {
    avgTimeToExit: '42.3 sec',
    crowdReachPercent: 94,
    maxZoneCount: 85,
    nearestExitDist: '4.2 m avg',
  };

  return (
    <div className="space-y-4">
      <div>
        <Link to={`/planner/projects/${id}/simulation`} className="text-sm text-venflo-blue hover:underline">← Back to Simulation</Link>
        <h1 className="text-xl font-bold text-venflo-gray-900 mt-2">Flow Analytics</h1>
      </div>

      {/* Heatmap placeholder */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 p-5">
        <h2 className="font-semibold text-venflo-gray-900 mb-3">2D Density Heatmap</h2>
        <div className="bg-gradient-to-r from-green-200 via-yellow-200 to-red-300 rounded-lg h-64 flex items-center justify-center">
          <div className="text-center">
            <p className="text-sm font-semibold">Congestion Heatmap Overlay</p>
            <p className="text-xs text-venflo-gray-500 mt-1">Green = Low | Yellow = Moderate | Red = High</p>
            <div className="flex justify-center gap-4 mt-2 text-xs">
              <span className="flex items-center gap-1"><span className="w-3 h-3 bg-green-300 rounded" /> Low</span>
              <span className="flex items-center gap-1"><span className="w-3 h-3 bg-yellow-300 rounded" /> Mid</span>
              <span className="flex items-center gap-1"><span className="w-3 h-3 bg-red-400 rounded" /> High</span>
            </div>
          </div>
        </div>
      </div>

      {/* Stats & Charts */}
      <div className="grid grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-venflo-gray-200 p-5">
          <h2 className="font-semibold text-venflo-gray-900 mb-3">Stats</h2>
          <div className="space-y-3 text-sm">
            <div className="flex justify-between"><span className="text-venflo-gray-500">Avg Time to Exit:</span><strong>{stats.avgTimeToExit}</strong></div>
            <div className="flex justify-between"><span className="text-venflo-gray-500">Crowd Reach %:</span><strong>{stats.crowdReachPercent}%</strong></div>
            <div className="flex justify-between"><span className="text-venflo-gray-500">Max Zone Count:</span><strong>{stats.maxZoneCount}</strong></div>
            <div className="flex justify-between"><span className="text-venflo-gray-500">Nearest Exit Dist:</span><strong>{stats.nearestExitDist}</strong></div>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-venflo-gray-200 p-5">
          <h2 className="font-semibold text-venflo-gray-900 mb-3">Charts</h2>
          <div className="space-y-3">
            <div>
              <p className="text-xs text-venflo-gray-500 mb-1">RSET vs ASET</p>
              <div className="h-6 bg-venflo-gray-100 rounded flex">
                <div className="bg-venflo-blue rounded-l" style={{ width: '45%' }} />
                <div className="bg-venflo-red rounded-r" style={{ width: '55%' }} />
              </div>
              <p className="text-[10px] text-venflo-gray-500 mt-0.5">RSET: 3.2 min | ASET: 4.0 min (margin: 0.8 min)</p>
            </div>
            <div>
              <p className="text-xs text-venflo-gray-500 mb-1">Zone Occupancy</p>
              <div className="flex items-end gap-1 h-12">
                {[60, 85, 40, 30, 70].map((h, i) => (
                  <div key={i} className="bg-venflo-blue flex-1 rounded-t" style={{ height: `${h}%` }} />
                ))}
              </div>
              <p className="text-[10px] text-venflo-gray-500 mt-0.5">Zones A–E</p>
            </div>
          </div>
        </div>
      </div>

      <div className="flex justify-end">
        <button className="px-4 py-2 bg-venflo-blue text-white rounded-lg text-sm font-semibold hover:bg-venflo-blue-light">
          Export Flow Analytics Report
        </button>
      </div>
    </div>
  );
}
