import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';

export default function UploadVenue() {
  const { id } = useParams();
  const [photos, setPhotos] = useState({ fl: false, fr: false, br: false, bl: false });
  const [venueType, setVenueType] = useState('Conference Hall A');

  const togglePhoto = (corner) => setPhotos((p) => ({ ...p, [corner]: !p[corner] }));
  const photoCount = Object.values(photos).filter(Boolean).length;
  const allDone = photoCount === 4;

  return (
    <div className="max-w-4xl mx-auto space-y-4">
      <div>
        <Link to="/planner/projects" className="text-sm text-venflo-blue hover:underline">← Back to Projects</Link>
        <h1 className="text-xl font-bold text-venflo-gray-900 mt-2">Upload Venue Images</h1>
        <p className="text-sm text-venflo-gray-500">Shoot the 4 corners of your venue in clockwise order.</p>
      </div>

      <div className="grid grid-cols-3 gap-6">
        {/* Photo capture grid */}
        <div className="col-span-2 grid grid-cols-2 gap-3">
          {[
            { key: 'fl', label: 'Front-Left', hint: 'Corner 1' },
            { key: 'fr', label: 'Front-Right', hint: 'Corner 2' },
            { key: 'br', label: 'Back-Right', hint: 'Corner 3' },
            { key: 'bl', label: 'Back-Left', hint: 'Corner 4' },
          ].map((c) => (
            <button
              key={c.key}
              onClick={() => togglePhoto(c.key)}
              className={`h-32 rounded-xl border-2 border-dashed flex flex-col items-center justify-center transition-colors ${
                photos[c.key]
                  ? 'bg-green-50 border-venflo-green'
                  : 'bg-venflo-gray-50 border-venflo-gray-300 hover:border-venflo-blue'
              }`}
            >
              {photos[c.key] ? (
                <>
                  <span className="text-2xl">✅</span>
                  <span className="text-xs text-venflo-green font-semibold mt-1">{c.label}</span>
                  <span className="text-[10px] text-venflo-gray-500">Captured</span>
                </>
              ) : (
                <>
                  <span className="text-2xl">📷</span>
                  <span className="text-xs text-venflo-gray-500 mt-1">{c.label}</span>
                  <span className="text-[10px] text-venflo-gray-500">{c.hint}</span>
                </>
              )}
            </button>
          ))}
        </div>

        {/* Guide panel */}
        <div className="bg-white rounded-xl border border-venflo-gray-200 p-5">
          <h3 className="font-semibold text-sm text-venflo-gray-900 mb-3">Capture Guide</h3>
          <div className="text-xs text-venflo-gray-500 space-y-2">
            <p><strong>1.</strong> Stand at each corner, facing the opposite wall.</p>
            <p><strong>2.</strong> Keep the floor and ceiling line visible.</p>
            <p><strong>3.</strong> Shoot clockwise: FL → FR → BR → BL.</p>
            <p><strong>4.</strong> Avoid wide-angle distortion.</p>
          </div>
          <div className="mt-4 bg-venflo-gray-50 rounded-lg p-3 text-xs">
            <p className="font-semibold mb-1">Progress</p>
            <div className="w-full bg-venflo-gray-200 rounded-full h-2">
              <div className="bg-venflo-blue h-2 rounded-full transition-all" style={{ width: `${(photoCount / 4) * 100}%` }} />
            </div>
            <p className="mt-1">{photoCount} of 4 corners captured</p>
          </div>
          <div className="mt-4">
            <label className="text-xs font-medium text-venflo-gray-700">Venue Type</label>
            <select value={venueType} onChange={(e) => setVenueType(e.target.value)}
              className="w-full mt-1 px-2 py-1.5 border border-venflo-gray-300 rounded text-xs outline-none">
              <option>Conference Hall A</option>
              <option>Exhibition Hall B</option>
              <option>Seminar Room C</option>
              <option>Ballroom D</option>
            </select>
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="flex gap-3 justify-end">
        <Link to="/planner/projects" className="px-4 py-2 border border-venflo-gray-300 rounded-lg text-sm hover:bg-venflo-gray-50">Back</Link>
        <Link to={`/planner/projects/${id}/editor`} className="px-4 py-2 text-venflo-gray-500 rounded-lg text-sm hover:bg-venflo-gray-50">
          Skip, start blank instead
        </Link>
        <Link
          to={allDone ? `/planner/projects/${id}/review` : '#'}
          className={`px-6 py-2 rounded-lg text-sm font-semibold ${
            allDone
              ? 'bg-venflo-accent text-venflo-blue-dark hover:bg-venflo-accent-light'
              : 'bg-venflo-gray-300 text-venflo-gray-500 cursor-not-allowed'
          }`}
          onClick={(e) => { if (!allDone) e.preventDefault(); }}
        >
          Generate 2D Layout
        </Link>
      </div>
    </div>
  );
}
