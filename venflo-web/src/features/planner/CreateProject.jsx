import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { createProject } from '../../store/projectSlice';

export default function CreateProject() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { currentUser } = useSelector((state) => state.auth);
  const { venueTypes } = useSelector((state) => state.assets);
  const { projects } = useSelector((state) => state.projects);
  const [step, setStep] = useState('choose'); // choose | manual | ai
  const [name, setName] = useState('');
  const [venueTypeId, setVenueTypeId] = useState('');
  const [venueName, setVenueName] = useState('');
  const [eventDate, setEventDate] = useState('');
  const isFree = currentUser?.User_Tier === 'free';

  const getNextProjectId = () => `p${projects.length + 1}`;

  const handleManualCreate = () => {
    if (!name.trim()) return;
    const newId = getNextProjectId();
    dispatch(createProject({
      userId: currentUser.User_ID,
      name: name.trim(),
      venueTypeId: venueTypeId || 'vt1',
      venueName: venueName.trim() || 'Untitled Venue',
      eventDate: eventDate || new Date().toISOString().split('T')[0],
    }));
    navigate(`/planner/projects/${newId}/editor`);
  };

  const handleCreateAndGo = (path) => {
    if (!name.trim()) return;
    const newId = getNextProjectId();
    dispatch(createProject({
      userId: currentUser.User_ID,
      name: name.trim(),
      venueTypeId: venueTypeId || 'vt1',
      venueName: venueName.trim() || 'Untitled Venue',
      eventDate: eventDate || new Date().toISOString().split('T')[0],
    }));
    // Replace 'latest' placeholder with actual new ID
    navigate(path.replace('latest', newId));
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <Link to="/planner/projects" className="text-sm text-venflo-blue hover:underline">← Back to Projects</Link>
        <h1 className="text-xl font-bold text-venflo-gray-900 mt-2">Create New Project</h1>
      </div>

      {/* Setup path selection */}
      {step === 'choose' && (
        <div className="grid grid-cols-2 gap-4">
          <button
            onClick={() => setStep('ai')}
            disabled={isFree}
            className={`p-6 rounded-xl border-2 text-left transition-colors ${
              isFree
                ? 'border-venflo-gray-200 bg-venflo-gray-50 cursor-not-allowed opacity-60'
                : 'border-venflo-blue bg-blue-50 hover:border-venflo-blue-light'
            }`}
          >
            <div className="text-2xl mb-2">📸</div>
            <h3 className="font-bold text-venflo-gray-900">AI — Capture Venue Photos</h3>
            <p className="text-sm text-venflo-gray-500 mt-1">Shoot 4 corners, let AI build the layout.</p>
            <span className="inline-block mt-2 text-xs bg-venflo-accent text-venflo-blue-dark px-2 py-0.5 rounded-full font-semibold">
              RECOMMENDED
            </span>
            {isFree && <p className="text-xs text-venflo-red mt-2">🔒 Premium feature</p>}
          </button>
          <button
            onClick={() => setStep('manual')}
            className="p-6 rounded-xl border-2 border-venflo-gray-200 hover:border-venflo-blue text-left transition-colors"
          >
            <div className="text-2xl mb-2">✏️</div>
            <h3 className="font-bold text-venflo-gray-900">Manual Setup</h3>
            <p className="text-sm text-venflo-gray-500 mt-1">Start from a blank canvas and build manually.</p>
          </button>
        </div>
      )}

      {/* Manual setup form */}
      {step === 'manual' && (
        <div className="bg-white rounded-xl border border-venflo-gray-200 p-6 space-y-4">
          <h2 className="font-semibold text-venflo-gray-900">Project Details</h2>
          <div>
            <label className="block text-sm font-medium text-venflo-gray-700 mb-1">Project Name *</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-venflo-blue"
              placeholder="e.g., Tech Summit 2026" />
          </div>
          <div>
            <label className="block text-sm font-medium text-venflo-gray-700 mb-1">Venue Type</label>
            <select value={venueTypeId} onChange={(e) => setVenueTypeId(e.target.value)}
              className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none">
              <option value="">Select venue type...</option>
              {venueTypes.map((vt) => (
                <option key={vt.VenuT_ID} value={vt.VenuT_ID}>{vt.VenuT_Name} ({vt.VenuT_Area} sqm)</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-venflo-gray-700 mb-1">Venue Name</label>
            <input type="text" value={venueName} onChange={(e) => setVenueName(e.target.value)}
              className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-venflo-blue"
              placeholder="e.g., SMX Convention Center — Function Room 1" />
          </div>
          <div>
            <label className="block text-sm font-medium text-venflo-gray-700 mb-1">Event Date</label>
            <input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)}
              className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-venflo-blue" />
          </div>
          <div className="flex gap-3 pt-2">
            <button onClick={() => setStep('choose')} className="px-4 py-2 border border-venflo-gray-300 rounded-lg text-sm hover:bg-venflo-gray-50">
              Back
            </button>
            <button onClick={handleManualCreate}
              className="px-6 py-2 bg-venflo-blue text-white rounded-lg text-sm font-semibold hover:bg-venflo-blue-light">
              Create & Open Editor
            </button>
          </div>
        </div>
      )}

      {/* AI capture flow (mock) */}
      {step === 'ai' && (
        <div className="bg-white rounded-xl border border-venflo-gray-200 p-6 space-y-4">
          <h2 className="font-semibold text-venflo-gray-900">AI Venue Capture</h2>
          <p className="text-sm text-venflo-gray-500">Enter a name for your project, then proceed to shoot the 4 corners of your venue.</p>
          <div>
            <label className="block text-sm font-medium text-venflo-gray-700 mb-1">Project Name *</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-venflo-blue"
              placeholder="e.g., Tech Summit 2026" />
          </div>
          <div className="flex gap-3 pt-2">
            <button onClick={() => setStep('choose')} className="px-4 py-2 border border-venflo-gray-300 rounded-lg text-sm hover:bg-venflo-gray-50">Back</button>
            <button onClick={() => handleCreateAndGo(`/planner/projects/latest/upload`)}
              className="px-6 py-2 bg-venflo-accent text-venflo-blue-dark rounded-lg text-sm font-semibold hover:bg-venflo-accent-light">
              Continue to Photo Capture →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
