import { useEffect, useMemo, useRef, useState } from 'react';
import { doorOrientation } from '../../utils/venueGeometry';

/**
 * Create / edit a reusable Venue Type template.
 *
 * A template is not a record of one physical venue: it is the reusable
 * structural starting point an administrator enters once and planners copy
 * into projects. The editor therefore collects the room itself — dimensions,
 * boundary shape, doors, windows and columns — and the server validates and
 * stores it as `Vntyp_StructuralData`. Nothing here is saved optimistically:
 * the parent awaits the API and only closes this modal on success.
 */

const inputClass =
  'w-full rounded-lg border border-venflo-border bg-white px-3 py-2 text-[12.5px] text-venflo-text outline-none focus:border-transparent focus:ring-2 focus:ring-venflo-blue';
const smallInputClass =
  'rounded-lg border border-venflo-border bg-white px-2 py-1.5 text-[12px] text-venflo-text outline-none focus:border-transparent focus:ring-2 focus:ring-venflo-blue';

const WALLS = [
  ['top', 'Top'],
  ['bottom', 'Bottom'],
  ['left', 'Left'],
  ['right', 'Right'],
];

const DOOR_TYPES = [
  ['entrance', 'Entrance'],
  ['exit', 'Exit'],
  ['standard', 'Standard'],
];

/* Rectangle boundary point order: top edge first, then clockwise. Wall -> edge
   mapping so openings keep their place when the shape is switched. */
const RECT_POINTS = (w, h) => [[0, 0], [w, 0], [w, h], [0, h]];
const WALL_TO_EDGE = { top: 0, right: 1, bottom: 2, left: 3 };
const EDGE_TO_WALL = { 0: 'top', 1: 'right', 2: 'bottom', 3: 'left' };

function edgeLength(points, edge) {
  const a = points[edge];
  const b = points[(edge + 1) % points.length];
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

function toPolygonOpening(opening, width) {
  if (opening.edge != null) return opening;
  const edge = WALL_TO_EDGE[opening.wall] ?? 0;
  const position = edge === 2 ? Number(width) - Number(opening.position || 0)
    : Number(opening.position || 0);
  const { wall: _wall, ...rest } = opening;
  const hinge = opening.hinge === 'bottom' ? 'right'
    : opening.hinge === 'top' ? 'left' : opening.hinge;
  return { ...rest, edge, position, ...(hinge ? { hinge } : {}) };
}

function toWallOpening(opening, width) {
  if (opening.wall) return opening;
  const wall = EDGE_TO_WALL[opening.edge];
  if (!wall) return { ...opening, wall: 'bottom' };
  const position = opening.edge === 2 ? Number(width) - Number(opening.position || 0)
    : Number(opening.position || 0);
  const { edge: _edge, ...rest } = opening;
  return { ...rest, wall, position, ...('type' in opening ? doorOrientation({ ...opening, wall }) : {}) };
}

function openingLine(opening, width, height, points) {
  const half = Number(opening.width || 0) / 2;
  const position = Number(opening.position || 0);
  if (points) {
    const a = points[opening.edge];
    const b = points[(opening.edge + 1) % points.length];
    if (!a || !b) return null;
    const length = edgeLength(points, opening.edge) || 1;
    const ux = (b[0] - a[0]) / length;
    const uy = (b[1] - a[1]) / length;
    return [a[0] + ux * (position - half), a[1] + uy * (position - half),
      a[0] + ux * (position + half), a[1] + uy * (position + half)];
  }
  if (opening.wall === 'top') return [position - half, 0, position + half, 0];
  if (opening.wall === 'bottom') return [position - half, height, position + half, height];
  if (opening.wall === 'left') return [0, position - half, 0, position + half];
  return [width, position - half, width, position + half];
}

function Preview({ width, height, boundary, doors, windows, columns, selected, onSelect }) {
  const points = boundary?.kind === 'polygon' && boundary.points?.length >= 3
    ? boundary.points.map((p) => [Number(p[0]), Number(p[1])])
    : RECT_POINTS(width, height);
  const path = `M ${points.map(([x, y]) => `${x} ${y}`).join(' L ')} Z`;
  const isPolygon = boundary?.kind === 'polygon';

  return (
    <svg
      viewBox={`-0.6 -0.6 ${width + 1.2} ${height + 1.2}`}
      preserveAspectRatio="xMidYMid meet"
      className="h-56 w-full rounded-lg border border-venflo-border bg-[#FBFBFD]"
      role="img"
      aria-label="Venue template preview"
    >
      <path d={path} fill="#FFFFFF" stroke="#1A2B6D" strokeWidth="0.08" />
      {columns.map((column, index) => (
        <rect
          key={column.id || `col-${index}`}
          x={Number(column.x) || 0}
          y={Number(column.y) || 0}
          width={Math.max(Number(column.width) || 0, 0.05)}
          height={Math.max(Number(column.height) || 0, 0.05)}
          fill={selected?.kind === 'column' && selected.index === index ? '#D33B3B' : '#4A5568'}
          className="cursor-pointer"
          onClick={() => onSelect({ kind: 'column', index })}
        />
      ))}
      {windows.map((window, index) => {
        const line = openingLine(window, width, height, isPolygon ? points : null);
        if (!line) return null;
        return (
          <line
            key={window.id || `win-${index}`}
            x1={line[0]} y1={line[1]} x2={line[2]} y2={line[3]}
            stroke={selected?.kind === 'window' && selected.index === index ? '#D33B3B' : '#4FA8E8'}
            strokeWidth="0.22"
            className="cursor-pointer"
            onClick={() => onSelect({ kind: 'window', index })}
          />
        );
      })}
      {doors.map((door, index) => {
        const line = openingLine(door, width, height, isPolygon ? points : null);
        if (!line) return null;
        return (
          <line
            key={door.id || `door-${index}`}
            x1={line[0]} y1={line[1]} x2={line[2]} y2={line[3]}
            stroke={selected?.kind === 'door' && selected.index === index ? '#D33B3B' : '#E0A82E'}
            strokeWidth="0.3"
            className="cursor-pointer"
            onClick={() => onSelect({ kind: 'door', index })}
          />
        );
      })}
    </svg>
  );
}

export default function VenueTypeEditor({ venueType = null, onCancel, onSubmit }) {
  const isEdit = Boolean(venueType);
  const initialStructure = venueType?.VenuT_StructuralData || {};
  const firstField = useRef(null);

  const [name, setName] = useState(venueType?.VenuT_Name || '');
  const [shape, setShape] = useState(
    venueType?.VenuT_Shape === 'irregular' ? 'irregular' : 'rectangular',
  );
  const [width, setWidth] = useState(
    venueType?.VenuT_Dimensions?.width != null ? String(venueType.VenuT_Dimensions.width) : '',
  );
  const [height, setHeight] = useState(
    venueType?.VenuT_Dimensions?.height != null ? String(venueType.VenuT_Dimensions.height) : '',
  );
  const [capacity, setCapacity] = useState(
    venueType?.VenuT_MaxCapacity != null ? String(venueType.VenuT_MaxCapacity) : '',
  );
  const [boundary, setBoundary] = useState(
    initialStructure.boundary?.kind === 'polygon'
      ? initialStructure.boundary
      : { kind: 'rectangular' },
  );
  const [doors, setDoors] = useState(initialStructure.doors || []);
  const [windows, setWindows] = useState(initialStructure.windows || []);
  const [columns, setColumns] = useState(initialStructure.columns || []);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { firstField.current?.focus(); }, []);

  const widthNumber = Number(width);
  const heightNumber = Number(height);
  const widthOk = Number.isFinite(widthNumber) && widthNumber > 0;
  const heightOk = Number.isFinite(heightNumber) && heightNumber > 0;
  const nameOk = name.trim().length > 0;
  const capacityOk = capacity === '' || (Number.isInteger(Number(capacity)) && Number(capacity) > 0);

  const previewWidth = widthOk ? widthNumber : 20;
  const previewHeight = heightOk ? heightNumber : 15;

  const switchShape = (next) => {
    if (next === shape) return;
    if (next === 'irregular') {
      const points = RECT_POINTS(previewWidth, previewHeight);
      setBoundary({ kind: 'polygon', points });
      setDoors((list) => list.map((opening) => toPolygonOpening(opening, previewWidth)));
      setWindows((list) => list.map((opening) => toPolygonOpening(opening, previewWidth)));
    } else {
      setBoundary({ kind: 'rectangular' });
      setDoors((list) => list.map((opening) => toWallOpening(opening, previewWidth)));
      setWindows((list) => list.map((opening) => toWallOpening(opening, previewWidth)));
    }
    setSelected(null);
    setShape(next);
  };

  const updateAt = (setter) => (index, patch) => {
    setter((list) => list.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };
  const removeAt = (setter) => (index) => {
    setter((list) => list.filter((_, i) => i !== index));
    setSelected(null);
  };
  const addOpening = (setter, kind) => {
    const list = kind === 'door' ? doors : windows;
    const id = `${kind === 'door' ? 'd' : 'w'}${list.length + 1}-${Date.now() % 1000}`;
    setter([...list, {
      id,
      [shape === 'irregular' ? 'edge' : 'wall']: shape === 'irregular' ? 0 : 'bottom',
      position: 1,
      width: kind === 'door' ? 1.2 : 1.5,
      ...(kind === 'door' ? { type: 'entrance', hinge: 'left', swing: 'inward' } : {}),
    }]);
  };
  const addColumn = () => {
    setColumns([...columns, {
      id: `c${columns.length + 1}-${Date.now() % 1000}`,
      x: 1, y: 1, width: 0.6, height: 0.6,
    }]);
  };

  const updatePoint = (index, axis, value) => {
    setBoundary((prev) => ({
      ...prev,
      points: (prev.points || []).map((point, i) => (
        i === index ? [axis === 0 ? value : point[0], axis === 1 ? value : point[1]] : point
      )),
    }));
  };
  const addPoint = () => {
    setBoundary((prev) => ({
      ...prev,
      points: [...(prev.points || []), [Number(previewWidth) / 2, Number(previewHeight) / 2]],
    }));
  };
  const removePoint = (index) => {
    setBoundary((prev) => ({
      ...prev,
      points: (prev.points || []).filter((_, i) => i !== index),
    }));
    setSelected(null);
  };

  const payload = useMemo(() => ({
    Vntyp_Name: name.trim(),
    Vntyp_Dimensions: { width: Number(width), height: Number(height) },
    Vntyp_Shape: shape,
    Vntyp_MaxCapacity: capacity === '' ? null : Number(capacity),
    Vntyp_StructuralData: {
      format: 1,
      boundary: shape === 'irregular'
        ? {
          kind: 'polygon',
          points: (boundary.points || []).map((point) => [Number(point[0]), Number(point[1])]),
        }
        : { kind: 'rectangular' },
      doors: doors.map((door) => ({
        ...door,
        ...doorOrientation(door),
        position: Number(door.position),
        width: Number(door.width),
      })),
      windows: windows.map((window) => ({
        ...window,
        position: Number(window.position),
        width: Number(window.width),
      })),
      columns: columns.map((column) => ({
        ...column,
        x: Number(column.x),
        y: Number(column.y),
        width: Number(column.width),
        height: Number(column.height),
      })),
    },
  }), [name, width, height, shape, capacity, boundary, doors, windows, columns]);

  const save = async () => {
    if (!nameOk || !widthOk || !heightOk || !capacityOk) return;
    setBusy(true);
    setError('');
    try {
      await onSubmit(payload);
    } catch (err) {
      setError(typeof err === 'string' && err ? err : 'Could not save the venue type. Try again.');
      setBusy(false);
    }
  };

  const openState = (kind, index) => selected?.kind === kind && selected.index === index;
  const rowClass = (active) => `rounded-lg border p-2.5 space-y-2 ${
    active ? 'border-venflo-red bg-venflo-red-tint' : 'border-venflo-border'
  }`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => !busy && onCancel()} />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="venue-type-title"
        className="relative z-10 flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-venflo-border p-5">
          <div>
            <h2 id="venue-type-title" className="text-[16px] font-bold text-venflo-text">
              {isEdit ? 'Edit venue type' : 'Create venue type'}
            </h2>
            <p className="mt-0.5 text-[11.5px] text-venflo-text-soft">
              A reusable structural template — not one physical venue. Dimensions in metres.
            </p>
          </div>
          <button onClick={onCancel} disabled={busy} aria-label="Close"
                  className="rounded p-1 text-venflo-text-soft hover:bg-venflo-gray-50">✕</button>
        </div>

        <div className="grid flex-1 gap-5 overflow-y-auto p-5 lg:grid-cols-2">
          <div className="space-y-4">
            {error && (
              <p role="alert" className="rounded-lg border border-venflo-red/25 bg-venflo-red-tint p-3 text-[12.5px] font-semibold text-venflo-red">
                {error}
              </p>
            )}

            <label className="block">
              <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft">
                Template name <span className="text-venflo-red">*</span>
              </span>
              <input ref={firstField} type="text" value={name} maxLength={150}
                     onChange={(e) => setName(e.target.value)} className={inputClass}
                     placeholder="e.g. Convention Hall — 4 Halls Combined" />
              {!nameOk && <span className="mt-1 block text-[11px] font-semibold text-venflo-accent">Give the template a name.</span>}
            </label>

            <div>
              <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft">
                Shape
              </span>
              <div className="grid grid-cols-2 gap-2">
                {['rectangular', 'irregular'].map((option) => (
                  <button key={option} type="button" onClick={() => switchShape(option)}
                          className={`rounded-lg border px-3 py-2 text-[12.5px] font-semibold capitalize ${
                            shape === option
                              ? 'border-venflo-blue bg-venflo-navy-tint text-venflo-blue'
                              : 'border-venflo-border text-venflo-text-soft hover:bg-[#F7F8FC]'
                          }`}>
                    {option}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft">Width (m) *</span>
                <input type="number" min="0.1" step="0.1" value={width}
                       onChange={(e) => setWidth(e.target.value)} className={inputClass} placeholder="e.g. 24" />
                {!widthOk && <span className="mt-1 block text-[11px] font-semibold text-venflo-accent">Enter a positive width in metres.</span>}
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft">Height (m) *</span>
                <input type="number" min="0.1" step="0.1" value={height}
                       onChange={(e) => setHeight(e.target.value)} className={inputClass} placeholder="e.g. 18" />
                {!heightOk && <span className="mt-1 block text-[11px] font-semibold text-venflo-accent">Enter a positive height in metres.</span>}
              </label>
            </div>

            <label className="block">
              <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft">
                Maximum capacity (optional)
              </span>
              <input type="number" min="1" step="1" value={capacity}
                     onChange={(e) => setCapacity(e.target.value)} className={inputClass}
                     placeholder="e.g. 300" />
              {!capacityOk && <span className="mt-1 block text-[11px] font-semibold text-venflo-accent">Capacity must be a positive whole number.</span>}
            </label>

            <div className="rounded-lg border border-venflo-accent/40 bg-venflo-accent-light p-3 text-[11.5px] leading-relaxed text-venflo-accent">
              Template geometry is a reusable starting point. Verify dimensions, openings and
              columns against the physical venue before relying on compliance or egress results.
            </div>
          </div>

          <div className="space-y-4">
            <Preview
              width={previewWidth}
              height={previewHeight}
              boundary={shape === 'irregular' ? boundary : { kind: 'rectangular' }}
              doors={doors}
              windows={windows}
              columns={columns}
              selected={selected}
              onSelect={setSelected}
            />

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft">Doors</span>
                <button type="button" onClick={() => addOpening(setDoors, 'door')}
                        className="text-[11.5px] font-semibold text-venflo-blue hover:underline">+ Add door</button>
              </div>
              <div className="space-y-2">
                {doors.map((door, index) => (
                  <div key={door.id || index} className={rowClass(openState('door', index))}
                       onClick={() => setSelected({ kind: 'door', index })}>
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] font-semibold text-venflo-text">{door.id}</span>
                      <button type="button" aria-label={`Remove ${door.id}`}
                              onClick={(e) => { e.stopPropagation(); removeAt(setDoors)(index); }}
                              className="text-[11.5px] font-semibold text-venflo-red hover:underline">Remove</button>
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      {shape === 'irregular' ? (
                        <label className="col-span-1 block">
                          <span className="text-[10px] text-venflo-text-soft">Edge</span>
                          <input type="number" min="0" step="1" value={door.edge ?? 0}
                                 onChange={(e) => updateAt(setDoors)(index, { edge: e.target.value })}
                                 className={`${smallInputClass} w-full`} />
                        </label>
                      ) : (
                        <label className="col-span-1 block">
                          <span className="text-[10px] text-venflo-text-soft">Wall</span>
                          <select value={door.wall || 'bottom'}
                                   onChange={(e) => updateAt(setDoors)(index, {
                                     wall: e.target.value,
                                     hinge: doorOrientation({ ...door, wall: e.target.value }).hinge,
                                   })}
                                  className={`${smallInputClass} w-full`}>
                            {WALLS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                          </select>
                        </label>
                      )}
                      <label className="col-span-1 block">
                        <span className="text-[10px] text-venflo-text-soft">Position (m)</span>
                        <input type="number" min="0" step="0.1" value={door.position}
                               onChange={(e) => updateAt(setDoors)(index, { position: e.target.value })}
                               className={`${smallInputClass} w-full`} />
                      </label>
                      <label className="col-span-1 block">
                        <span className="text-[10px] text-venflo-text-soft">Width (m)</span>
                        <input type="number" min="0.1" step="0.05" value={door.width}
                               onChange={(e) => updateAt(setDoors)(index, { width: e.target.value })}
                               className={`${smallInputClass} w-full`} />
                      </label>
                      <label className="col-span-1 block">
                        <span className="text-[10px] text-venflo-text-soft">Type</span>
                        <select value={door.type || 'entrance'}
                                onChange={(e) => updateAt(setDoors)(index, { type: e.target.value })}
                                className={`${smallInputClass} w-full`}>
                          {DOOR_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                        </select>
                      </label>
                    </div>
                    {shape !== 'irregular' && (
                      <div className="grid grid-cols-2 gap-2">
                        <label className="block">
                          <span className="text-[10px] text-venflo-text-soft">Hinge</span>
                          <select value={doorOrientation(door).hinge}
                                  onChange={(e) => updateAt(setDoors)(index, { hinge: e.target.value })}
                                  className={`${smallInputClass} w-full`}>
                            {door.wall === 'left' || door.wall === 'right' ? (
                              <><option value="top">Top</option><option value="bottom">Bottom</option></>
                            ) : (
                              <><option value="left">Left</option><option value="right">Right</option></>
                            )}
                          </select>
                        </label>
                        <label className="block">
                          <span className="text-[10px] text-venflo-text-soft">Swing</span>
                          <select value={doorOrientation(door).swing}
                                  onChange={(e) => updateAt(setDoors)(index, { swing: e.target.value })}
                                  className={`${smallInputClass} w-full`}>
                            <option value="inward">Inward</option>
                            <option value="outward">Outward</option>
                          </select>
                        </label>
                      </div>
                    )}
                  </div>
                ))}
                {doors.length === 0 && <p className="text-[11.5px] text-venflo-text-soft">No doors in this template.</p>}
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft">Windows</span>
                <button type="button" onClick={() => addOpening(setWindows, 'window')}
                        className="text-[11.5px] font-semibold text-venflo-blue hover:underline">+ Add window</button>
              </div>
              <div className="space-y-2">
                {windows.map((window, index) => (
                  <div key={window.id || index} className={rowClass(openState('window', index))}
                       onClick={() => setSelected({ kind: 'window', index })}>
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] font-semibold text-venflo-text">{window.id}</span>
                      <button type="button" aria-label={`Remove ${window.id}`}
                              onClick={(e) => { e.stopPropagation(); removeAt(setWindows)(index); }}
                              className="text-[11.5px] font-semibold text-venflo-red hover:underline">Remove</button>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {shape === 'irregular' ? (
                        <label className="block">
                          <span className="text-[10px] text-venflo-text-soft">Edge</span>
                          <input type="number" min="0" step="1" value={window.edge ?? 0}
                                 onChange={(e) => updateAt(setWindows)(index, { edge: e.target.value })}
                                 className={`${smallInputClass} w-full`} />
                        </label>
                      ) : (
                        <label className="block">
                          <span className="text-[10px] text-venflo-text-soft">Wall</span>
                          <select value={window.wall || 'left'}
                                  onChange={(e) => updateAt(setWindows)(index, { wall: e.target.value })}
                                  className={`${smallInputClass} w-full`}>
                            {WALLS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                          </select>
                        </label>
                      )}
                      <label className="block">
                        <span className="text-[10px] text-venflo-text-soft">Position (m)</span>
                        <input type="number" min="0" step="0.1" value={window.position}
                               onChange={(e) => updateAt(setWindows)(index, { position: e.target.value })}
                               className={`${smallInputClass} w-full`} />
                      </label>
                      <label className="block">
                        <span className="text-[10px] text-venflo-text-soft">Width (m)</span>
                        <input type="number" min="0.1" step="0.05" value={window.width}
                               onChange={(e) => updateAt(setWindows)(index, { width: e.target.value })}
                               className={`${smallInputClass} w-full`} />
                      </label>
                    </div>
                  </div>
                ))}
                {windows.length === 0 && <p className="text-[11.5px] text-venflo-text-soft">No windows in this template.</p>}
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft">Columns</span>
                <button type="button" onClick={addColumn}
                        className="text-[11.5px] font-semibold text-venflo-blue hover:underline">+ Add column</button>
              </div>
              <div className="space-y-2">
                {columns.map((column, index) => (
                  <div key={column.id || index} className={rowClass(openState('column', index))}
                       onClick={() => setSelected({ kind: 'column', index })}>
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] font-semibold text-venflo-text">{column.id}</span>
                      <button type="button" aria-label={`Remove ${column.id}`}
                              onClick={(e) => { e.stopPropagation(); removeAt(setColumns)(index); }}
                              className="text-[11.5px] font-semibold text-venflo-red hover:underline">Remove</button>
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      {[['x', 'X (m)'], ['y', 'Y (m)'], ['width', 'W (m)'], ['height', 'D (m)']].map(([key, label]) => (
                        <label key={key} className="block">
                          <span className="text-[10px] text-venflo-text-soft">{label}</span>
                          <input type="number" min={key === 'width' || key === 'height' ? '0.05' : '0'}
                                 step="0.1" value={column[key]}
                                 onChange={(e) => updateAt(setColumns)(index, { [key]: e.target.value })}
                                 className={`${smallInputClass} w-full`} />
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
                {columns.length === 0 && <p className="text-[11.5px] text-venflo-text-soft">No structural columns.</p>}
              </div>
            </div>

            {shape === 'irregular' && (
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft">Boundary points</span>
                  <button type="button" onClick={addPoint}
                          className="text-[11.5px] font-semibold text-venflo-blue hover:underline">+ Add point</button>
                </div>
                <div className="space-y-1.5">
                  {(boundary.points || []).map((point, index) => (
                    <div key={index} className="flex items-center gap-2">
                      <span className="w-14 text-[11px] font-semibold text-venflo-text-soft">P{index + 1}</span>
                      <input type="number" step="0.1" value={point[0]} aria-label={`Point ${index + 1} x`}
                             onChange={(e) => updatePoint(index, 0, e.target.value)}
                             className={`${smallInputClass} w-24`} />
                      <input type="number" step="0.1" value={point[1]} aria-label={`Point ${index + 1} y`}
                             onChange={(e) => updatePoint(index, 1, e.target.value)}
                             className={`${smallInputClass} w-24`} />
                      <button type="button" onClick={() => removePoint(index)}
                              disabled={(boundary.points || []).length <= 3}
                              className="text-[11.5px] font-semibold text-venflo-red hover:underline disabled:text-venflo-gray-300">
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-venflo-border p-5">
          <button onClick={save} disabled={busy || !nameOk || !widthOk || !heightOk || !capacityOk}
                  className="rounded-lg bg-venflo-blue px-5 py-2.5 text-[13px] font-bold text-white hover:bg-venflo-blue-light disabled:opacity-50">
            {busy ? 'Saving…' : isEdit ? 'Save changes' : 'Create venue type'}
          </button>
          <button onClick={onCancel} disabled={busy}
                  className="rounded-lg border border-venflo-border px-4 py-2.5 text-[13px] font-semibold text-venflo-text hover:bg-venflo-gray-50 disabled:opacity-50">
            Cancel
          </button>
          <span className="text-[11.5px] text-venflo-text-soft">
            {doors.length} door(s) · {windows.length} window(s) · {columns.length} column(s)
          </span>
        </div>
      </div>
    </div>
  );
}
