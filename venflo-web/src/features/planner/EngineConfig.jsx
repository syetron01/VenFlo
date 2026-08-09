import { useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { updateEngineConfig } from '../../store/authSlice';

export default function EngineConfig() {
  const dispatch = useDispatch();
  const { currentUser } = useSelector((state) => state.auth);
  const config = currentUser?.User_EngineConfig || {};
  const [saved, setSaved] = useState(false);

  const handleChange = (key, value) => {
    dispatch(updateEngineConfig({ [key]: value }));
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <h1 className="text-xl font-bold text-venflo-gray-900">Simulation & Compliance Engine Configuration</h1>
      {saved && <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-sm text-green-800">✅ Configuration saved.</div>}

      {/* Rule Sensitivity */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 p-6 space-y-4">
        <h2 className="font-semibold text-venflo-gray-900">Rule Sensitivity</h2>
        <div className="flex gap-2">
          {['lenient', 'standard', 'strict'].map((level) => (
            <button key={level} onClick={() => handleChange('ruleSensitivity', level)}
              className={`px-4 py-2 rounded-lg text-sm font-semibold capitalize transition-colors ${
                (config.ruleSensitivity || 'standard') === level
                  ? 'bg-venflo-blue text-white' : 'bg-venflo-gray-100 text-venflo-gray-700 hover:bg-venflo-gray-200'
              }`}>
              {level}
            </button>
          ))}
        </div>
        <div>
          <label className="block text-sm font-medium text-venflo-gray-700 mb-1">
            Occupancy Threshold Buffer: {config.occupancyBuffer || 10}%
          </label>
          <input type="range" min="0" max="30" value={config.occupancyBuffer || 10}
            onChange={(e) => handleChange('occupancyBuffer', parseInt(e.target.value))} className="w-full" />
        </div>
      </div>

      {/* Simulation Defaults */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 p-6 space-y-4">
        <h2 className="font-semibold text-venflo-gray-900">Simulation Defaults</h2>
        <div>
          <label className="block text-sm font-medium text-venflo-gray-700 mb-1">
            Speed Multiplier: {config.simulationSpeed || 1.0}x
          </label>
          <input type="range" min="0.5" max="3.0" step="0.5" value={config.simulationSpeed || 1.0}
            onChange={(e) => handleChange('simulationSpeed', parseFloat(e.target.value))} className="w-full" />
        </div>
        <div>
          <label className="block text-sm font-medium text-venflo-gray-700 mb-1">Default Zone Distribution</label>
          <select value={config.defaultZoneDistribution || 'uniform'} onChange={(e) => handleChange('defaultZoneDistribution', e.target.value)}
            className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none">
            <option value="uniform">Uniform</option>
            <option value="entrance-weighted">Entrance-Weighted</option>
            <option value="exit-weighted">Exit-Weighted</option>
          </select>
        </div>
      </div>

      {/* Engine Status */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 p-6 space-y-3">
        <h2 className="font-semibold text-venflo-gray-900">Engine Status</h2>
        <div className="text-sm text-venflo-gray-500 space-y-1">
          <p>Active Rule Engine Version: <strong>v2.1</strong></p>
          <p>Last Rule Update: <strong>2026-07-15</strong></p>
          <p>Total Active Rules: <strong>7</strong></p>
        </div>
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-xs text-blue-800">
          ℹ️ VenFlo v1 uses a deterministic, rule-based engine — not machine learning — for explainable compliance.
        </div>
      </div>
    </div>
  );
}
