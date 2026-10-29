import { useEffect, useMemo, useRef, useState } from 'react';
import { doorOrientation, boundaryEdge, openingSegment, partitionPolygons } from '../../utils/venueGeometry';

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
  'min-w-0 w-full rounded-lg border border-venflo-border bg-white px-3 py-2 text-base sm:text-[12.5px] text-venflo-text outline-none focus:border-transparent focus:ring-2 focus:ring-venflo-blue';
const smallInputClass =
  'min-w-0 rounded-lg border border-venflo-border bg-white px-2 py-1.5 text-base sm:text-[12px] text-venflo-text outline-none focus:border-transparent focus:ring-2 focus:ring-venflo-blue';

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

function toPolygonOpening(opening, width, height) {
  if (opening.edge != null) return opening;
  const edge = WALL_TO_EDGE[opening.wall] ?? 0;
  const position = edge === 2 ? Number(width) - Number(opening.position || 0)
    : edge === 3 ? Number(height) - Number(opening.position || 0) : Number(opening.position || 0);
  const { wall: _wall, ...rest } = opening;
  const hinge = opening.hinge === 'bottom' ? 'right'
    : opening.hinge === 'top' ? 'left' : opening.hinge;
  return { ...rest, edge, position, ...(hinge ? { hinge } : {}) };
}

function toWallOpening(opening, width, height) {
  if (opening.wall) return opening;
  const wall = EDGE_TO_WALL[opening.edge];
  if (!wall) return { ...opening, wall: 'bottom' };
  const position = opening.edge === 2 ? Number(width) - Number(opening.position || 0)
    : opening.edge === 3 ? Number(height) - Number(opening.position || 0) : Number(opening.position || 0);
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

function Preview({ width, height, boundary, doors, windows, columns, partitions, selected, onSelect, onCorner }) {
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
      role="group"
      aria-label="Venue template preview"
    >
      <path d={path} fill="#FFFFFF" stroke="#1A2B6D" strokeWidth="0.08" />
      {partitions.flatMap(partition=>partitionPolygons(partition).map((poly,index)=>(
        <polygon key={`${partition.id}-${index}`} points={poly.map(p=>p.join(',')).join(' ')} fill="#4A5568" />
      )))}
      {columns.map((column, index) => column.shape === 'circle' ? (
        <circle key={column.id} cx={Number(column.x)+Number(column.width)/2} cy={Number(column.y)+Number(column.height)/2}
          r={Number(column.width)/2} fill="#4A5568" />
      ) : (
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
        const line = openingLine({...window,edge:boundaryEdge(boundary,window)}, width, height, isPolygon ? points : null);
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
        const line = openingLine({...door,edge:boundaryEdge(boundary,door)}, width, height, isPolygon ? points : null);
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
      {isPolygon && points.map((point,index)=><circle key={boundary.edge_ids?.[index] || index}
        cx={point[0]} cy={point[1]} r={Math.max(width,height)*.012} fill="#FFFFFF" stroke="#1A2B6D" strokeWidth=".06"
        tabIndex={0} role="button" aria-label={`Move corner ${index+1}`} className="cursor-move focus:stroke-[#D33B3B]" style={{touchAction:'none'}}
        onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);onSelect({kind:'corner',index});}}
        onPointerMove={e=>{if(!e.currentTarget.hasPointerCapture(e.pointerId))return;
          const svg=e.currentTarget.ownerSVGElement;const p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;
          const local=p.matrixTransform(svg.getScreenCTM().inverse());
          onCorner(index,[Math.max(0,Math.min(width,Math.round(local.x*10)/10)),Math.max(0,Math.min(height,Math.round(local.y*10)/10))]);}}
        onPointerUp={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);}}
        onKeyDown={e=>{const delta={ArrowLeft:[-.1,0],ArrowRight:[.1,0],ArrowUp:[0,-.1],ArrowDown:[0,.1]}[e.key];
          if(delta){e.preventDefault();onCorner(index,[Math.max(0,Math.min(width,point[0]+delta[0])),Math.max(0,Math.min(height,point[1]+delta[1]))]);}}} />)}
    </svg>
  );
}

export default function VenueTypeEditor({ venueType = null, onCancel, onSubmit, projectMode = false, title, submitLabel }) {
  const isEdit = Boolean(venueType);
  const initialStructure = venueType?.VenuT_StructuralData || {};
  const firstField = useRef(null);
  const dialogRef = useRef(null);

  const [name, setName] = useState(venueType?.VenuT_Name || '');
  const [shape, setShape] = useState(
    initialStructure.boundary?.kind === 'polygon' ? 'irregular' : 'rectangular',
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
  const [partitions, setPartitions] = useState(initialStructure.partitions || []);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { firstField.current?.focus(); }, []);
  useEffect(()=>{
    const previouslyFocused=document.activeElement;
    const dialog=dialogRef.current;
    if(projectMode)dialog?.querySelector('input')?.focus();
    const keydown=e=>{
      if(e.key==='Escape'&&!busy){e.preventDefault();e.stopPropagation();onCancel();}
      if(e.key!=='Tab')return;
      const items=[...dialog.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),[tabindex="0"]')];
      const first=items[0],last=items.at(-1);
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}
      else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
    };
    dialog?.addEventListener('keydown',keydown);
    return()=>{dialog?.removeEventListener('keydown',keydown);previouslyFocused?.focus?.();};
  },[onCancel,busy,projectMode]);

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
    if(next==='rectangular'){applyPreset('Rectangle');return;}
    if (next === 'irregular') {
      const points = RECT_POINTS(previewWidth, previewHeight);
      setBoundary({ kind: 'polygon', points, edge_ids: points.map((_,i)=>`edge-${i}`) });
      setDoors((list) => list.map((opening) => toPolygonOpening(opening, previewWidth, previewHeight)));
      setWindows((list) => list.map((opening) => toPolygonOpening(opening, previewWidth, previewHeight)));
    } else {
      setBoundary({ kind: 'rectangular' });
      setDoors((list) => list.map((opening) => toWallOpening(opening, previewWidth, previewHeight)));
      setWindows((list) => list.map((opening) => toWallOpening(opening, previewWidth, previewHeight)));
    }
    setSelected(null);
    setShape(next);
  };

  const applyPreset = (preset) => {
    const w=previewWidth,h=previewHeight;
    const sets={Rectangle:RECT_POINTS(w,h),'L-shape':[[0,0],[w,0],[w,h/2],[w/2,h/2],[w/2,h],[0,h]],
      'T-shape':[[0,0],[w,0],[w,h/3],[w*2/3,h/3],[w*2/3,h],[w/3,h],[w/3,h/3],[0,h/3]],
      'U-shape':[[0,0],[w/3,0],[w/3,h*2/3],[w*2/3,h*2/3],[w*2/3,0],[w,0],[w,h],[0,h]]};
    const points=sets[preset].map(p=>p.map(v=>Math.round(v*100)/100));
    const next={kind:'polygon',points,edge_ids:points.map((_,i)=>`edge-${i}-${Date.now()}`)};
    const remap=(opening)=>{
      const line=openingSegment(opening,{width:w,height:h,boundary});if(!line)return opening;
      const cx=(line[0]+line[2])/2,cy=(line[1]+line[3])/2;
      let best=null;
      points.forEach((a,i)=>{const b=points[(i+1)%points.length],length=Math.hypot(b[0]-a[0],b[1]-a[1]);
        if(length<Number(opening.width))return;
        const ux=(b[0]-a[0])/length,uy=(b[1]-a[1])/length;
        const position=Math.max(Number(opening.width)/2,Math.min(length-Number(opening.width)/2,(cx-a[0])*ux+(cy-a[1])*uy));
        const distance=Math.hypot(a[0]+ux*position-cx,a[1]+uy*position-cy);
        if(!best||distance<best.distance)best={edge:i,edge_id:next.edge_ids[i],position:Math.round(position*100)/100,distance};});
      if(!best)return opening;
      const {wall:_wall,segment:_segment,normal:_normal,...rest}=opening;
      return {...rest,edge:best.edge,edge_id:best.edge_id,position:best.position};
    };
    const transform=opening=>preset==='Rectangle'?toWallOpening(remap(opening),w,h):remap(opening);
    setDoors(list=>list.map(transform));setWindows(list=>list.map(transform));
    setBoundary(preset==='Rectangle'?{kind:'rectangular'}:next);setShape(preset==='Rectangle'?'rectangular':'irregular');setSelected(null);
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
    const index=selected?.kind==='corner'?selected.index:boundary.points.length-1;
    const a=boundary.points[index],b=boundary.points[(index+1)%boundary.points.length];
    const ids=boundary.edge_ids || boundary.points.map((_,i)=>`edge-${i}`);
    setBoundary(prev=>({...prev,points:[...prev.points.slice(0,index+1),[(Number(a[0])+Number(b[0]))/2,(Number(a[1])+Number(b[1]))/2],...prev.points.slice(index+1)],
      edge_ids:[...ids.slice(0,index+1),`edge-${Date.now()}`,...ids.slice(index+1)]}));
    for(const setter of [setDoors,setWindows])setter(list=>list.map(o=>({...o,edge_id:o.edge_id||ids[Number(o.edge)]})));
  };
  const removePoint = (index) => {
    const previous=(index+boundary.points.length-1)%boundary.points.length;
    if([...doors,...windows].some(o=>[index,previous].includes(boundaryEdge(boundary,o)))) {
      setError('Move or remove openings on the adjoining edges before removing this corner.');return;
    }
    const ids=boundary.edge_ids||boundary.points.map((_,i)=>`edge-${i}`);
    for(const setter of [setDoors,setWindows])setter(list=>list.map(o=>({...o,edge_id:o.edge_id||ids[Number(o.edge)]})));
    setBoundary((prev) => ({
      ...prev,
      points: (prev.points || []).filter((_, i) => i !== index),
      edge_ids: (prev.edge_ids || prev.points.map((_,i)=>`edge-${i}`)).filter((_,i)=>i!==index),
    }));
    setSelected(null);
  };

  const payload = useMemo(() => ({
    Vntyp_Name: name.trim(),
    Vntyp_Dimensions: { width: Number(width), height: Number(height) },
    Vntyp_Shape: shape,
    Vntyp_MaxCapacity: capacity === '' ? null : Number(capacity),
    Vntyp_StructuralData: {
      format: 2,
      boundary: shape === 'irregular'
        ? {
          kind: 'polygon',
          points: (boundary.points || []).map((point) => [Number(point[0]), Number(point[1])]),
          edge_ids: boundary.edge_ids || boundary.points.map((_,i)=>`edge-${i}`),
        }
        : { kind: 'rectangular' },
      doors: doors.map((door) => ({
        ...door,
        ...(shape==='irregular'?{edge:boundaryEdge(boundary,door),edge_id:(boundary.edge_ids||boundary.points.map((_,i)=>`edge-${i}`))[boundaryEdge(boundary,door)]}:{}),
        ...doorOrientation(door),
        position: Number(door.position),
        width: Number(door.width),
      })),
      windows: windows.map((window) => ({
        ...window,
        ...(shape==='irregular'?{edge:boundaryEdge(boundary,window),edge_id:(boundary.edge_ids||boundary.points.map((_,i)=>`edge-${i}`))[boundaryEdge(boundary,window)]}:{}),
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
      partitions:partitions.map(p=>({...p,...Object.fromEntries(['x1','y1','x2','y2','thickness'].map(k=>[k,Number(p[k])])),
        openings:(p.openings||[]).map(o=>({...o,position:Number(o.position),width:Number(o.width)}))})),
    },
  }), [name, width, height, shape, capacity, boundary, doors, windows, columns, partitions]);

  const history=useRef({items:[],index:-1});
  const [,setHistoryVersion]=useState(0);
  const snapshot=JSON.stringify({name,shape,width,height,capacity,boundary,doors,windows,columns,partitions});
  useEffect(()=>{const stack=history.current;if(stack.items[stack.index]===snapshot)return;
    stack.items=stack.items.slice(0,stack.index+1);stack.items.push(snapshot);if(stack.items.length>60)stack.items.shift();
    stack.index=stack.items.length-1;setHistoryVersion(v=>v+1);
  },[snapshot]);
  const restore=(delta)=>{const stack=history.current;stack.index+=delta;const item=JSON.parse(stack.items[stack.index]);
    setName(item.name);setShape(item.shape);setWidth(item.width);setHeight(item.height);setCapacity(item.capacity);
    setBoundary(item.boundary);setDoors(item.doors);setWindows(item.windows);setColumns(item.columns);setPartitions(item.partitions);setError('');setHistoryVersion(v=>v+1);};

  const save = async () => {
    if (!nameOk || !widthOk || !heightOk || !capacityOk) return;
    setBusy(true);
    setError('');
    try {
      await onSubmit(payload);
    } catch (err) {
      let message=typeof err==='string'?err:err?.message;
      try {const details=JSON.parse(message);if(Array.isArray(details))message=details.map(item=>item.msg?.replace(/^Value error, /,'')||'Review the venue dimensions.').join(' ');}catch{/* Plain API errors are already readable. */}
      setError(message || 'Could not save the venue structure. Try again.');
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
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="venue-type-title"
        className="relative z-10 flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-venflo-border p-5">
          <div>
            <h2 id="venue-type-title" className="text-[16px] font-bold text-venflo-text">
              {title || (projectMode ? 'Edit venue structure' : isEdit ? 'Edit venue type' : 'Create venue type')}
            </h2>
            <p className="mt-0.5 text-[11.5px] text-venflo-text-soft">
              {projectMode ? 'Edit this project’s floor plan. The shared venue template stays unchanged.' : 'A reusable structural template. Enter measured dimensions in metres.'}
            </p>
          </div>
          <button onClick={onCancel} disabled={busy} aria-label="Close"
                  className="rounded p-1 text-venflo-text-soft hover:bg-venflo-gray-50">✕</button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
        <fieldset disabled={busy} className="grid min-w-0 gap-5 p-5 lg:grid-cols-2">
          <div className="min-w-0 space-y-4">
            {error && (
              <p role="alert" className="rounded-lg border border-venflo-red/25 bg-venflo-red-tint p-3 text-[12.5px] font-semibold text-venflo-red">
                {error}
              </p>
            )}

            {!projectMode && <label className="block">
              <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft">
                Template name <span className="text-venflo-red">*</span>
              </span>
              <input ref={firstField} type="text" value={name} maxLength={150}
                     onChange={(e) => setName(e.target.value)} className={inputClass}
                     placeholder="e.g. Convention Hall — 4 Halls Combined" />
              {!nameOk && <span className="mt-1 block text-[11px] font-semibold text-venflo-accent">Give the template a name.</span>}
            </label>}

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
              <div className="mt-2 flex flex-wrap gap-2" aria-label="Outline presets">
                {['Rectangle','L-shape','T-shape','U-shape'].map(preset=><button key={preset} type="button" onClick={()=>applyPreset(preset)}
                  className="rounded-lg border border-venflo-border px-2.5 py-2 text-xs font-semibold text-venflo-blue hover:bg-venflo-navy-tint">{preset}</button>)}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-venflo-text-soft">Presets use the bounds below. Review doors after changing the outline. Drag a corner on the 0.1 m grid, use arrow keys, or enter exact coordinates.</p>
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

            {!projectMode && <label className="block">
              <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft">
                Maximum capacity (optional)
              </span>
              <input type="number" min="1" step="1" value={capacity}
                     onChange={(e) => setCapacity(e.target.value)} className={inputClass}
                     placeholder="e.g. 300" />
              {!capacityOk && <span className="mt-1 block text-[11px] font-semibold text-venflo-accent">Capacity must be a positive whole number.</span>}
            </label>}

            <div className="rounded-lg border border-venflo-accent/40 bg-venflo-accent-light p-3 text-[11.5px] leading-relaxed text-venflo-text">
              Verify measured dimensions, openings, columns and partitions against the venue.
            </div>
          </div>

          <div className="min-w-0 space-y-4">
            <div className="flex gap-2">
              <button type="button" onClick={()=>restore(-1)} disabled={history.current.index<=0||busy} className="rounded-lg border border-venflo-border px-3 py-2 text-xs disabled:opacity-40">Undo structure edit</button>
              <button type="button" onClick={()=>restore(1)} disabled={history.current.index>=history.current.items.length-1||busy} className="rounded-lg border border-venflo-border px-3 py-2 text-xs disabled:opacity-40">Redo</button>
            </div>
            <Preview
              width={previewWidth}
              height={previewHeight}
              boundary={shape === 'irregular' ? boundary : { kind: 'rectangular' }}
              doors={doors}
              windows={windows}
              columns={columns}
              partitions={partitions}
              selected={selected}
              onSelect={setSelected}
              onCorner={(index,point)=>setBoundary(prev=>({...prev,points:prev.points.map((p,i)=>i===index?point:p)}))}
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
                          <select value={boundaryEdge(boundary,door)}
                                 onChange={(e) => updateAt(setDoors)(index, { edge: Number(e.target.value),edge_id:boundary.edge_ids?.[Number(e.target.value)] })}
                                 className={`${smallInputClass} w-full`}>
                            {boundary.points.map((_,i)=><option key={i} value={i}>Edge {i+1}</option>)}
                          </select>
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
                          <select value={boundaryEdge(boundary,window)}
                                 onChange={(e) => updateAt(setWindows)(index, { edge: Number(e.target.value),edge_id:boundary.edge_ids?.[Number(e.target.value)] })}
                                 className={`${smallInputClass} w-full`}>
                            {boundary.points.map((_,i)=><option key={i} value={i}>Edge {i+1}</option>)}
                          </select>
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
                      <button type="button" aria-label={`Duplicate ${column.id}`} className="text-xs font-semibold text-venflo-blue" onClick={e=>{
                        e.stopPropagation();setColumns(list=>[...list,{...column,id:`c-${Date.now()}`,x:Number(column.x)+Number(column.width)+.2}]);}}>Duplicate</button>
                    </div>
                    <label className="block text-xs text-venflo-text-soft">Column shape
                      <select value={column.shape||'rectangle'} onChange={e=>updateAt(setColumns)(index,{shape:e.target.value,...(e.target.value==='circle'?{height:column.width}:{})})} className={`${smallInputClass} ml-2`}>
                        <option value="rectangle">Rectangle</option><option value="circle">Circle</option>
                      </select>
                    </label>
                    <div className="grid grid-cols-4 gap-2">
                      {[['x', 'X (m)'], ['y', 'Y (m)'], ['width', 'W (m)'], ['height', 'D (m)']].map(([key, label]) => (
                        <label key={key} className="block">
                          <span className="text-[10px] text-venflo-text-soft">{label}</span>
                          <input type="number" min={key === 'width' || key === 'height' ? '0.05' : '0'}
                                 step="0.1" value={column[key]}
                                 onChange={(e) => updateAt(setColumns)(index, { [key]: e.target.value,
                                   ...(column.shape==='circle'&&['width','height'].includes(key)?{width:e.target.value,height:e.target.value}:{}) })}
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
                          className={`${smallInputClass} min-w-0 flex-1`} />
                      <input type="number" step="0.1" value={point[1]} aria-label={`Point ${index + 1} y`}
                             onChange={(e) => updatePoint(index, 1, e.target.value)}
                          className={`${smallInputClass} min-w-0 flex-1`} />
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
            <section aria-label="Fixed partitions" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-venflo-text">Fixed partitions</h3>
                <button type="button" className="text-xs font-semibold text-venflo-blue hover:underline" onClick={()=>setPartitions(list=>[...list,
                  {id:`p-${Date.now()}`,x1:.5,y1:1,x2:Math.min(previewWidth/3,4),y2:1,thickness:.15,openings:[]}])}>+ Add partition</button>
              </div>
              <p className="text-xs leading-relaxed text-venflo-text-soft">Use horizontal or vertical segments. Openings are walkable gaps. A closed partition that isolates floor space must be revised before simulation.</p>
              {partitions.map((partition,index)=><div key={partition.id} className="space-y-2 rounded-lg border border-venflo-border p-3">
                <div className="flex justify-between gap-2"><span className="text-xs font-semibold">Partition {index+1}</span>
                  <button type="button" className="text-xs text-venflo-red" onClick={()=>removeAt(setPartitions)(index)}>Remove partition</button></div>
                <div className="grid grid-cols-2 gap-2">
                  {['x1','y1','x2','y2','thickness'].map(key=><label key={key} className="text-xs text-venflo-text-soft">{({x1:'Start X',y1:'Start Y',x2:'End X',y2:'End Y',thickness:'Thickness'})[key]} (m)
                    <input type="number" step=".1" aria-label={`Partition ${index+1} ${key}`} value={partition[key]}
                      onChange={e=>updateAt(setPartitions)(index,{[key]:e.target.value})} className={`${smallInputClass} mt-1 w-full`}/></label>)}
                </div>
                {(partition.openings||[]).map((opening,oi)=><div key={opening.id} className="flex items-end gap-2">
                  {['position','width'].map(key=><label key={key} className="min-w-0 flex-1 text-xs text-venflo-text-soft">{key==='position'?'Opening centre':'Clear width'} (m)
                    <input type="number" step=".1" value={opening[key]} aria-label={`Partition ${index+1} opening ${oi+1} ${key}`}
                      onChange={e=>updateAt(setPartitions)(index,{openings:partition.openings.map((o,i)=>i===oi?{...o,[key]:e.target.value}:o)})}
                      className={`${smallInputClass} mt-1 w-full`}/></label>)}
                  <button type="button" className="pb-2 text-xs text-venflo-red" aria-label={`Close partition ${index+1} opening ${oi+1}`}
                    onClick={()=>updateAt(setPartitions)(index,{openings:partition.openings.filter((_,i)=>i!==oi)})}>Close gap</button>
                </div>)}
                <button type="button" className="text-xs font-semibold text-venflo-blue" onClick={()=>updateAt(setPartitions)(index,{openings:[...(partition.openings||[]),
                  {id:`gap-${Date.now()}`,position:Math.round(Math.hypot(partition.x2-partition.x1,partition.y2-partition.y1)*50)/100,width:.9}]})}>+ Add opening</button>
              </div>)}
            </section>
          </div>
        </fieldset>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-venflo-border p-5">
          <button onClick={save} disabled={busy || !nameOk || !widthOk || !heightOk || !capacityOk}
                  className="rounded-lg bg-venflo-blue px-5 py-2.5 text-[13px] font-bold text-white hover:bg-venflo-blue-light disabled:opacity-50">
            {busy ? 'Saving…' : submitLabel || (projectMode ? 'Save venue structure' : isEdit ? 'Save changes' : 'Create venue type')}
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
