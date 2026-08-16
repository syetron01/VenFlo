import { useState, useEffect } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { updateEngineConfigAsync } from '../../store/authSlice';
import { IconInfo } from '../../components/icons/Icons';

const RECOMMENDED_DEFAULTS = {
  ruleSensitivity: 'standard',
  occupancyBuffer: 10,
  simulationSpeed: 1.0,
  defaultZoneDistribution: 'uniform',
};

export default function EngineConfig() {
  const dispatch = useDispatch();
  const { currentUser } = useSelector((state) => state.auth);
  const { fireCodeRules } = useSelector((state) => state.compliance);
  // Derived from the live rule set rather than a hardcoded date.
  const lastRuleUpdate = fireCodeRules.length
    ? new Date(Math.max(...fireCodeRules.map((r) => new Date(r.Frcode_LastUpdated || 0).getTime())))
        .toISOString().slice(0, 10)
    : '—';
  const config = currentUser?.User_EngineConfig || {};

  /* Local state for controlled editing */
  const [localConfig, setLocalConfig] = useState({ ...config });
  const [saved, setSaved] = useState(false);

  /* Re-sync whenever the profile loads or changes — see Preferences.jsx:
     an empty dependency array left this form stale after a hard refresh. */
  useEffect(() => {
    setLocalConfig({ ...config });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.User_ID, JSON.stringify(config)]);

  const isDirty = JSON.stringify(localConfig) !== JSON.stringify(config);

  const handleChange = (key, value) => {
    setLocalConfig((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = () => {
    dispatch(updateEngineConfigAsync(localConfig));
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const handleReset = () => {
    setLocalConfig({ ...RECOMMENDED_DEFAULTS });
  };

  const sensitivity = localConfig.ruleSensitivity || 'standard';
  const buffer = localConfig.occupancyBuffer ?? 10;

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {saved && <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-sm text-green-800 font-medium">Configuration saved.</div>}

      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[22px] font-bold text-venflo-gray-900" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>Simulation &amp; Compliance Engine Configuration</h1>
          <p className="text-[13px] text-venflo-text-soft mt-0.5">Tune how strictly VenFlo checks your layouts and how new simulations start.</p>
        </div>
        <div className="flex gap-3">
          <button onClick={handleReset}
            className="px-5 py-2.5 border border-venflo-border rounded-lg text-[13px] font-semibold text-venflo-text hover:bg-[#F7F8FC] transition-colors">
            Reset to Recommended Defaults
          </button>
          <button onClick={handleSave}
            className={`px-6 py-2.5 rounded-lg text-[13px] font-bold transition-colors ${
              isDirty ? 'bg-venflo-blue text-white hover:bg-venflo-blue-light' : 'bg-venflo-blue/50 text-white/70 cursor-not-allowed'
            }`}
            disabled={!isDirty}>
            Save All Changes
          </button>
        </div>
      </div>

      {/* Honesty Banner */}
      <div className="bg-venflo-blue-tint border border-[#C9D8FA] rounded-lg p-3.5 flex gap-3 items-start">
        <IconInfo size={17} className="text-venflo-blue flex-shrink-0 mt-0.5" />
        <p className="text-[12.5px] text-venflo-blue leading-relaxed">
          <strong>VenFlo v1</strong> uses a deterministic, rule-based engine for explainability and reliability. Machine-learning-based crowd prediction is planned as future work.
        </p>
      </div>

      {/* Rule Sensitivity */}
      <div className="bg-white rounded-xl border border-venflo-border p-6">
        <h2 className="text-[15px] font-bold text-venflo-gray-900 mb-1">Rule Sensitivity</h2>
        <p className="text-[12px] text-venflo-text-soft mb-4">Control how strictly the compliance engine evaluates your floor plan against active fire code rules.</p>

        {/* Compliance Check Strictness — segmented control with colors */}
        <div className="mb-5">
          <label className="block text-[11px] font-bold text-venflo-text-soft tracking-wider uppercase mb-2">Compliance Check Strictness</label>
          <div className="inline-flex border border-venflo-border rounded-lg overflow-hidden">
            {[
              { value: 'lenient', label: 'Lenient' },
              { value: 'standard', label: 'Standard' },
              { value: 'strict', label: 'Strict' },
            ].map((opt) => {
              const active = sensitivity === opt.value;
              const colorClass = active
                ? opt.value === 'lenient' ? 'bg-venflo-green text-white'
                : opt.value === 'standard' ? 'bg-venflo-blue text-white'
                : 'bg-venflo-red text-white'
                : 'bg-white text-venflo-text-soft hover:bg-[#F7F8FC]';
              return (
                <button key={opt.value} onClick={() => handleChange('ruleSensitivity', opt.value)}
                  className={`px-6 py-2.5 text-[12px] font-bold border-r border-venflo-border last:border-r-0 transition-colors ${colorClass}`}>
                  {opt.label}
                </button>
              );
            })}
          </div>
          <p className="text-[11.5px] text-venflo-text-soft mt-2">Strict flags anything borderline; Lenient only flags clear violations. Most planners keep this on Standard.</p>
        </div>

        {/* Occupancy Threshold Buffer */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-[11px] font-bold text-venflo-text-soft tracking-wider uppercase">Occupancy Threshold Buffer</label>
            <span className="text-[13px] font-bold text-venflo-blue">{buffer}%</span>
          </div>
          <p className="text-[11.5px] text-venflo-text-soft mb-2.5">Flags zones approaching capacity to give you room to adjust before a violation is triggered.</p>
          <input type="range" min="0" max="30" value={buffer}
            onChange={(e) => handleChange('occupancyBuffer', parseInt(e.target.value))}
            className="w-full accent-venflo-blue" />
          <div className="flex justify-between text-[10px] text-venflo-text-soft mt-1">
            <span>0%</span>
            <span>30%</span>
          </div>
        </div>
      </div>

      {/* Simulation Defaults */}
      <div className="bg-white rounded-xl border border-venflo-border p-6">
        <h2 className="text-[15px] font-bold text-venflo-gray-900 mb-4">Simulation Defaults</h2>
        <div className="grid grid-cols-2 gap-5">
          <div>
            <label className="block text-[11px] font-bold text-venflo-text-soft tracking-wider uppercase mb-1.5">Baseline Speed Multiplier</label>
            <select value={localConfig.simulationSpeed || 1.0} onChange={(e) => handleChange('simulationSpeed', parseFloat(e.target.value))}
              className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none focus:ring-2 focus:ring-venflo-blue text-venflo-gray-900">
              <option value={0.5}>0.5x (Slow / detailed)</option>
              <option value={1.0}>1.0x (Standard)</option>
              <option value={2.0}>2.0x (Fast preview)</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-venflo-text-soft tracking-wider uppercase mb-1.5">Default Zone-Distribution Template</label>
            <select value={localConfig.defaultZoneDistribution || 'uniform'} onChange={(e) => handleChange('defaultZoneDistribution', e.target.value)}
              className="w-full px-3 py-2.5 border border-venflo-border rounded-lg text-[13px] outline-none focus:ring-2 focus:ring-venflo-blue text-venflo-gray-900">
              <option value="uniform">Even Distribution</option>
              <option value="entrance-weighted">Front-Loaded (Stage Events)</option>
              <option value="exit-weighted">Perimeter-Weighted (Exhibits)</option>
              <option value="custom">Custom — Last Used</option>
            </select>
          </div>
        </div>
      </div>

      {/* Engine Status — 3-tile grid */}
      <div className="bg-white rounded-xl border border-venflo-border p-6">
        <h2 className="text-[15px] font-bold text-venflo-gray-900 mb-4">Engine Status</h2>
        <div className="grid grid-cols-3 gap-4">
          <div className="border border-venflo-border rounded-lg p-4 text-center">
            <p className="text-[10px] font-bold text-venflo-text-soft tracking-wider uppercase mb-1.5">Rule Engine Version</p>
            <p className="text-[22px] font-bold text-venflo-gray-900" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>v1</p>
            <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-venflo-green mt-1">
              <span className="w-1.5 h-1.5 rounded-full bg-venflo-green" />
              Active
            </span>
          </div>
          <div className="border border-venflo-border rounded-lg p-4 text-center">
            <p className="text-[10px] font-bold text-venflo-text-soft tracking-wider uppercase mb-1.5">Last Rule Update</p>
            <p className="text-[16px] font-bold text-venflo-gray-900">{lastRuleUpdate}</p>
            <p className="text-[10.5px] text-venflo-text-soft mt-1">Latest rule change</p>
          </div>
          <div className="border border-venflo-border rounded-lg p-4 text-center">
            <p className="text-[10px] font-bold text-venflo-text-soft tracking-wider uppercase mb-1.5">Active Rule Count</p>
            <p className="text-[22px] font-bold text-venflo-gray-900" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>{fireCodeRules.length}</p>
            <p className="text-[10.5px] text-venflo-text-soft mt-1">RA 9514 rule set</p>
          </div>
        </div>
      </div>

      {/* Footer Bar */}
      <div className="flex items-center justify-end gap-3 pt-1">
        <button onClick={handleReset}
          className="px-5 py-2.5 border border-venflo-border rounded-lg text-[13px] font-semibold text-venflo-text hover:bg-[#F7F8FC] transition-colors">
          Reset to Recommended Defaults
        </button>
        <button onClick={handleSave}
          className={`px-6 py-2.5 rounded-lg text-[13px] font-bold transition-colors ${
            isDirty ? 'bg-venflo-blue text-white hover:bg-venflo-blue-light' : 'bg-venflo-blue/50 text-white/70 cursor-not-allowed'
          }`}
          disabled={!isDirty}>
          Save All Changes
        </button>
      </div>
    </div>
  );
}
