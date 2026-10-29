/**
 * Venue geometry resolution — one place for the precedence every screen used
 * to re-implement (and get subtly different).
 *
 *     project custom geometry  >  venue template  >  last-resort default room
 *
 * A template that declares its own openings is never replaced by the generic
 * two-door/four-window default; only a template that says nothing about
 * openings falls back to it. A project-level `doors`/`windows` key wins even
 * when empty — a planner who described a doorless room must not be handed the
 * template's doors back.
 *
 * Mirrors backend `app/venue_types.py::resolve_geometry`.
 */

export const DEFAULT_WIDTH = 20;
export const DEFAULT_HEIGHT = 15;

export function defaultDoors(width, _height) {
  return [
    { id: 'd1', wall: 'bottom', position: width / 2, width: 1.2, type: 'entrance', hinge: 'left', swing: 'inward' },
    { id: 'd2', wall: 'top', position: width * 0.75, width: 0.91, type: 'exit', hinge: 'left', swing: 'outward' },
  ];
}

export function defaultWindows(width, height) {
  return [
    { id: 'w1', wall: 'left', position: height * 0.25, width: 1.5 },
    { id: 'w2', wall: 'left', position: height * 0.75, width: 1.5 },
    { id: 'w3', wall: 'right', position: height * 0.25, width: 1.5 },
    { id: 'w4', wall: 'right', position: height * 0.75, width: 1.5 },
  ];
}

export function doorOrientation(door) {
  const vertical = door.wall === 'left' || door.wall === 'right';
  const hinges = vertical ? ['top', 'bottom'] : ['left', 'right'];
  return {
    hinge: hinges.includes(door.hinge) ? door.hinge : hinges[0],
    swing: door.swing === 'outward' ? 'outward' : 'inward',
  };
}

function asObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function positive(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function hasKey(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function hasValue(value) {
  if (value == null || value === '') return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.keys(value).length > 0;
  return true;
}

export function resolveVenueGeometry(project, venueType) {
  const custom = asObject(project?.Proj_CustomDimensions);
  const structure = asObject(venueType?.VenuT_StructuralData);
  const dims = asObject(venueType?.VenuT_Dimensions);

  const width = positive(custom.width) ?? positive(dims.width) ?? DEFAULT_WIDTH;
  const height = positive(custom.height) ?? positive(dims.height) ?? DEFAULT_HEIGHT;
  const shape = venueType?.VenuT_Shape || 'rectangular';

  const customHasGeometry = ['width', 'height', 'doors', 'windows', 'columns', 'boundary', 'partitions']
    .some((key) => hasValue(custom[key]));
  const templateHasGeometry = Boolean(venueType) && (
    positive(dims.width) != null
    || positive(dims.height) != null
    || ['doors', 'windows', 'columns', 'boundary', 'partitions'].some((key) => hasKey(structure, key))
  );
  const source = customHasGeometry ? 'project'
    : templateHasGeometry ? 'template' : 'default';

  const doors = hasKey(custom, 'doors') ? (custom.doors || [])
    : hasKey(structure, 'doors') ? (structure.doors || [])
      : defaultDoors(width, height);
  const windows = hasKey(custom, 'windows') ? (custom.windows || [])
    : hasKey(structure, 'windows') ? (structure.windows || [])
      : defaultWindows(width, height);
  const columns = hasKey(custom, 'columns') ? (custom.columns || [])
    : (structure.columns || []);
  const boundary = custom.boundary || structure.boundary || { kind: 'rectangular' };
  const partitions = hasKey(custom, 'partitions') ? (custom.partitions || []) : (structure.partitions || []);

  const limitations = [];
  limitations.push(...(boundary.architecture?.notes||[]));
  if (custom.capture_provenance?.scale_basis === 'estimated') {
    limitations.push('Blueprint dimensions are AI estimates. Verify them against the venue before relying on analysis results.');
  }
  if (source === 'template') {
    limitations.push(
      'Geometry comes from the venue template. Verify dimensions, openings and columns '
      + 'against the physical venue before relying on compliance or egress results.');
  }

  return {
    width,
    height,
    shape,
    doors,
    windows,
    columns,
    boundary,
    partitions,
    floorplan: custom.floorplan || structure.floorplan,
    source,
    usingDefaults: source === 'default',
    requiresVerification: source === 'template',
    limitations,
  };
}

export const outlinePoints = (geometry) => geometry.boundary?.kind === 'polygon'
  ? (geometry.boundary.points || []).map(p=>p.map(Number)) : [[0, 0], [Number(geometry.width), 0], [Number(geometry.width), Number(geometry.height)], [0, Number(geometry.height)]];

export function boundaryEdge(boundary, opening) {
  const ids = boundary?.edge_ids || [];
  const stable = ids.indexOf(opening.edge_id);
  return stable >= 0 ? stable : Number(opening.edge ?? 0);
}

export function openingSegment(opening, geometry) {
  if(opening.wall_id&&opening.segment)return opening.segment;
  const half = Number(opening.width) / 2;
  const p = Number(opening.position);
  if (geometry.boundary?.kind === 'polygon') {
    const points = outlinePoints(geometry);
    const index = boundaryEdge(geometry.boundary, opening);
    const a = points[index]; const b = points[(index + 1) % points.length];
    if (!a || !b) return null;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!length) return null;
    const ux = (b[0] - a[0]) / length; const uy = (b[1] - a[1]) / length;
    return [a[0] + ux*(p-half), a[1] + uy*(p-half), a[0] + ux*(p+half), a[1] + uy*(p+half)];
  }
  if (opening.wall === 'top') return [p-half, 0, p+half, 0];
  if (opening.wall === 'bottom') return [p-half, geometry.height, p+half, geometry.height];
  if (opening.wall === 'left') return [0, p-half, 0, p+half];
  return [geometry.width, p-half, geometry.width, p+half];
}

const cross = (a, b, c) => (b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0]);
function onLine(p, a, b) {
  return Math.abs(cross(a,b,p)) < 1e-7 && p[0] >= Math.min(a[0],b[0])-1e-7 && p[0] <= Math.max(a[0],b[0])+1e-7
    && p[1] >= Math.min(a[1],b[1])-1e-7 && p[1] <= Math.max(a[1],b[1])+1e-7;
}
export function pointInOutline(p, points) {
  let inside = false;
  for (let i=0, j=points.length-1; i<points.length; j=i++) {
    const a=points[j], b=points[i];
    if (onLine(p,a,b)) return true;
    if ((a[1]>p[1]) !== (b[1]>p[1]) && p[0] < (b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0]) inside=!inside;
  }
  return inside;
}
function crosses(a,b,c,d) {
  return cross(a,b,c)*cross(a,b,d)<-1e-10 && cross(c,d,a)*cross(c,d,b)<-1e-10;
}
export function footprintPoints(placement) {
  const { x, y, w, h, rotation = 0 } = placement;
  const angle=rotation*Math.PI/180, c=Math.cos(angle), s=Math.sin(angle);
  return [[0,0],[w,0],[w,h],[0,h]].map(([px,py]) => [x+w/2+(px-w/2)*c-(py-h/2)*s, y+h/2+(px-w/2)*s+(py-h/2)*c]);
}
export function partitionPolygons(partition) {
  const [x1,y1,x2,y2] = ['x1','y1','x2','y2'].map(k=>Number(partition[k]));
  const { thickness = .15, openings = [] } = partition;
  const length = Math.hypot(x2-x1,y2-y1);
  if (!length) return [];
  const ux=(x2-x1)/length, uy=(y2-y1)/length, half=thickness/2;
  let start = 0; const out = [];
  const gaps = openings.map(o => [Number(o.position)-Number(o.width)/2,Number(o.position)+Number(o.width)/2]).sort((a,b)=>a[0]-b[0]);
  for (const [lo,hi] of [...gaps,[length,length]]) {
    if (lo>start) {
      const ax=x1+ux*start, ay=y1+uy*start, bx=x1+ux*lo, by=y1+uy*lo;
      out.push([[ax-uy*half,ay+ux*half],[bx-uy*half,by+ux*half],[bx+uy*half,by-ux*half],[ax+uy*half,ay-ux*half]]);
    }
    start=hi;
  }
  return out;
}
export function structurePolygons(geometry) {
  return [...(geometry.columns||[]).map(column => {
    const [x,y,w,h]=['x','y','width','height'].map(k=>Number(column[k]));
    return column.shape === 'circle' ? Array.from({length:96},(_,i)=>[x+w/2+Math.cos(i*Math.PI/48)*w/2,y+h/2+Math.sin(i*Math.PI/48)*h/2])
      : [[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
  }), ...(geometry.partitions||[]).flatMap(partitionPolygons)];
}
export function fitsVenue(placement, geometry, checkStructure = true) {
  const compiled=geometry.floorplan?.target_space_id ? geometry.boundary?.placement : geometry.boundary?.walkable || geometry.boundary?.placement;
  if(compiled)return footprintInMesh(footprintPoints(placement),compiled);
  const footprint=footprintPoints(placement), outline=outlinePoints(geometry);
  if (!outline.length || !footprint.every(p=>pointInOutline(p,outline))) return false;
  for (let i=0;i<footprint.length;i++) {
    const a=footprint[i], b=footprint[(i+1)%footprint.length];
    if (!pointInOutline([(a[0]+b[0])/2,(a[1]+b[1])/2],outline)) return false;
    for (let j=0;j<outline.length;j++) if(crosses(a,b,outline[j],outline[(j+1)%outline.length])) return false;
  }
  return !checkStructure || !structurePolygons(geometry).some(poly => {
    if (footprint.some(p=>pointInOutline(p,poly)) || poly.some(p=>pointInOutline(p,footprint))) return true;
    return footprint.some((a,i)=>poly.some((b,j)=>crosses(a,footprint[(i+1)%4],b,poly[(j+1)%poly.length])));
  });
}

export function venueClip(geometry, scale) {
  return (ctx) => {
    const outer=outlinePoints(geometry);
    const signed=(points)=>points.reduce((n,p,i)=>n+p[0]*points[(i+1)%points.length][1]-points[(i+1)%points.length][0]*p[1],0);
    const ring=(points,positive)=>{
      const list=(signed(points)>0)===positive?points:[...points].reverse();
      list.forEach(([x,y],i)=>i?ctx.lineTo(x*scale,y*scale):ctx.moveTo(x*scale,y*scale));ctx.closePath();
    };
    if(geometry.boundary?.walkable){
      const mesh=geometry.boundary.walkable;
      const polys=mesh.type==='Polygon'?[mesh.coordinates]:mesh.type==='MultiPolygon'?mesh.coordinates:[];
      ctx.beginPath();polys.forEach(poly=>poly.forEach((points,i)=>ring(points,i===0)));ctx.clip();
      ctx.beginPath();polys.forEach(poly=>poly.forEach((points,i)=>ring(points,i===0)));return;
    }
    ctx.beginPath();ring(outer,true);ctx.clip();
    // Intersect one exclusion at a time so overlapping fixed obstacles remain
    // excluded, including partition junctions and columns touching a wall.
    structurePolygons(geometry).forEach(points=>{ctx.beginPath();ring(outer,true);ring(points,false);ctx.clip();});
    ctx.beginPath();ring(outer,true);
  };
}

export function meshPolygons(mesh){return mesh?.type==='Polygon'?[mesh.coordinates]:mesh?.type==='MultiPolygon'?mesh.coordinates:[];}
export function pointInMesh(point,mesh){return meshPolygons(mesh).some(poly=>pointInOutline(point,poly[0])&&!poly.slice(1).some(hole=>pointInOutline(point,hole)));}
export function footprintInMesh(points,mesh){
  if(!points.every(p=>pointInMesh(p,mesh)))return false;
  const rings=meshPolygons(mesh).flat();
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length];
    if(!pointInMesh([(a[0]+b[0])/2,(a[1]+b[1])/2],mesh))return false;
    if(rings.some(r=>r.some((p,j)=>crosses(a,b,p,r[(j+1)%r.length]))))return false;
  }
  return !meshPolygons(mesh).some(poly=>poly.slice(1).some(hole=>hole.some(p=>pointInOutline(p,points))));
}
