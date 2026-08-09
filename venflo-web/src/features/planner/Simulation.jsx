import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useSelector } from 'react-redux';

export default function Simulation() {
  const { id } = useParams();
  const { currentUser } = useSelector((state) => state.auth);
  const isFree = currentUser?.User_Tier === 'free';
  const [phase, setPhase] = useState('Registration');
  const [speed, setSpeed] = useState(1.0);
  const [running, setRunning] = useState(false);

  if (isFree) {
    return (
      <div className="max-w-2xl mx-auto text-center py-16">
        <div className="text-6xl mb-4">🔒</div>
        <h1 className="text-xl font-bold text-venflo-gray-900 mb-2">Crowd Simulation — Premium Feature</h1>
        <p className="text-venflo-gray-500 mb-6">
          Run live crowd-movement simulations and view flow analytics. Upgrade to Premium to unlock.
        </p>
        <Link to="/planner/settings/account" className="px-6 py-2 bg-venflo-accent text-venflo-blue-dark rounded-lg font-semibold hover:bg-venflo-accent-light">
          Upgrade to Premium
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <Link to={`/planner/projects/${id}/editor`} className="text-sm text-venflo-blue hover:underline">← Back to Editor</Link>
        <h1 className="text-xl font-bold text-venflo-gray-900 mt-2">Live Simulation</h1>
      </div>

      {/* Config */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 p-5 flex gap-4 items-end flex-wrap">
        <div>
          <label className="block text-xs font-medium text-venflo-gray-700 mb-1">Event Phase</label>
          <select value={phase} onChange={(e) => setPhase(e.target.value)}
            className="px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none">
            <option>Registration</option>
            <option>Keynote Rush</option>
            <option>Lunch Break</option>
            <option>Event Close</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-venflo-gray-700 mb-1">Speed: {speed}x</label>
          <input type="range" min="0.5" max="3.0" step="0.5" value={speed}
            onChange={(e) => setSpeed(parseFloat(e.target.value))} className="w-32" />
        </div>
        <button
          onClick={() => setRunning(!running)}
          className={`px-6 py-2 rounded-lg text-sm font-semibold ${
            running ? 'bg-venflo-red text-white' : 'bg-venflo-green text-white'
          }`}>
          {running ? '⏹ Stop' : '▶ Run Simulation'}
        </button>
      </div>

      {/* Sim canvas placeholder */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 p-5">
        <div className="bg-venflo-gray-50 rounded-lg h-80 flex items-center justify-center">
          {running ? (
            <div className="text-center">
              <div className="text-3xl mb-2">🔵🔵⚪🔵⚪⚪🔵</div>
              <p className="text-sm text-venflo-gray-500">Simulation running — {phase} phase at {speed}x speed</p>
              <p className="text-xs text-venflo-gray-500 mt-1">(Live crowd model would render here with moving dots)</p>
            </div>
          ) : (
            <div className="text-center">
              <div className="text-4xl mb-2">◻</div>
              <p className="text-sm text-venflo-gray-500">Configure and run a simulation to see live crowd movement.</p>
            </div>
          )}
        </div>
      </div>

      <div className="flex justify-end">
        <Link to={`/planner/projects/${id}/flow-analytics`}
          className="px-4 py-2 bg-venflo-blue text-white rounded-lg text-sm font-semibold hover:bg-venflo-blue-light">
          View Flow Analytics →
        </Link>
      </div>
    </div>
  );
}
