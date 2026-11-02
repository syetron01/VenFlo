import { clone, uid, wallEnds, projectToWall, moveNodes } from './floorplanTools.js';
import { pointInOutline } from '../../utils/venueGeometry.js';
import { snapCornerNode,assertWallLocks } from './structuralSnapping.js';

const EPS = 1e-5;
const round = n => Math.round(n * 10000) / 10000;
export const signedArea = ring => ring.reduce((sum, p, i) => {
  const q = ring[(i + 1) % ring.length];
  return sum + p[0] * q[1] - q[0] * p[1];
}, 0) / 2;
export const ringBounds = ring => {
  const xs = ring.map(p => p[0]), ys = ring.map(p => p[1]);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
};

// Walk bounded faces of the committed planar graph. Coordinate aliases also
// let a room preview touch another room before server-side junction splitting.
export function roomFaces(graph) {
  const nodes = new Map(), aliases = new Map(), adjacency = new Map(), edges = new Map();
  for (const n of graph.nodes) {
    const key = `${round(n.x)},${round(n.y)}`;
    if (!nodes.has(key)) nodes.set(key, n);
    aliases.set(n.id, key);
  }
  for (const w of graph.walls) {
    const a = aliases.get(w.start), b = aliases.get(w.end);
    if (!a || !b || a === b) continue;
    const pair = [a, b].sort().join('|');
    if (edges.has(pair)) continue;
    edges.set(pair, w);
    for (const [from, to] of [[a,b],[b,a]]) {
      if (!adjacency.has(from)) adjacency.set(from, []);
      adjacency.get(from).push(to);
    }
  }
  for (const [key, neighbours] of adjacency) {
    const a = nodes.get(key);
    neighbours.sort((x,y) => Math.atan2(nodes.get(x).y-a.y,nodes.get(x).x-a.x)-Math.atan2(nodes.get(y).y-a.y,nodes.get(y).x-a.x));
  }
  const visited = new Set(), faces = [];
  for (const [start, neighbours] of adjacency) for (const first of neighbours) {
    if (visited.has(`${start}|${first}`)) continue;
    let a = start, b = first;
    const keys = [], walls = [];
    for (let step=0; step<=edges.size*2; step++) {
      const direction = `${a}|${b}`;
      if (visited.has(direction)) break;
      visited.add(direction); keys.push(a); walls.push(edges.get([a,b].sort().join('|')));
      const next = adjacency.get(b), index = next.indexOf(a);
      [a,b] = [b,next[(index-1+next.length)%next.length]];
      if (a===start && b===first) {
        const ring = keys.map(k => [nodes.get(k).x,nodes.get(k).y]);
        if (signedArea(ring) > .0025) faces.push({ ring, nodeIds: keys.map(k=>nodes.get(k).id), walls });
        break;
      }
    }
  }
  // Smallest containing face owns a seed when rooms are nested.
  const claimed = new Set();
  return faces.sort((a,b)=>signedArea(a.ring)-signedArea(b.ring)).map(face => {
    const meta = graph.spaces.find(s=>!claimed.has(s.id)&&pointInOutline(s.seed,face.ring));
    if (meta) claimed.add(meta.id);
    const contained = faces.filter(other=>other!==face && signedArea(other.ring)<signedArea(face.ring) && other.ring.every(p=>pointInOutline(p,face.ring)));
    const holes=contained.filter(h=>!contained.some(other=>other!==h&&signedArea(other.ring)>signedArea(h.ring)&&pointInOutline(h.ring[0],other.ring)));
    return { ...face, holes, id: meta?.id || `preview-${face.walls.map(w=>w.id).sort().join('-')}`, name: meta?.name || 'Room', use: meta?.use || 'event', active: meta?.active !== false, seed: meta?.seed };
  });
}

export function lineIntersection(a,b,c,d) {
  const ab=[b[0]-a[0],b[1]-a[1]], cd=[d[0]-c[0],d[1]-c[1]], cross=ab[0]*cd[1]-ab[1]*cd[0];
  if (Math.abs(cross)<EPS) return null;
  const t=((c[0]-a[0])*cd[1]-(c[1]-a[1])*cd[0])/cross;
  return [a[0]+t*ab[0],a[1]+t*ab[1]];
}

export function usableRing(face) {
  const offsets=face.ring.map((a,i)=>{
    const b=face.ring[(i+1)%face.ring.length], l=Math.hypot(b[0]-a[0],b[1]-a[1]);
    const offset=face.walls[i].alignment==='outside'||face.walls[i].state==='retracted'?0:face.walls[i].thickness/2;
    const dx=-(b[1]-a[1])/l*offset,dy=(b[0]-a[0])/l*offset;
    return [[a[0]+dx,a[1]+dy],[b[0]+dx,b[1]+dy]];
  });
  return offsets.map((line,i)=>lineIntersection(...offsets[(i-1+offsets.length)%offsets.length],...line)||line[0]);
}

export function cornerAngle(ring,index) {
  const a=ring[(index-1+ring.length)%ring.length],p=ring[index],b=ring[(index+1)%ring.length];
  const u=[a[0]-p[0],a[1]-p[1]],v=[b[0]-p[0],b[1]-p[1]];
  const small=Math.acos(Math.max(-1,Math.min(1,(u[0]*v[0]+u[1]*v[1])/(Math.hypot(...u)*Math.hypot(...v)))))*180/Math.PI;
  return u[0]*v[1]-u[1]*v[0]>0?360-small:small;
}

export function wallMove(graph,wall,delta,{tolerance=.15,free=false}={}) {
  if(wall.position_locked)throw Error('Unlock this wall’s position before moving it.');
  const [a,b]=wallEnds(graph,wall),length=Math.hypot(b.x-a.x,b.y-a.y),normal=[-(b.y-a.y)/length,(b.x-a.x)/length];
  let offset=delta[0]*normal[0]+delta[1]*normal[1];
  if (!free) {
    offset=Math.round(offset*10)/10;
    let best=tolerance;
    for (const n of graph.nodes) {
      if (n.id===a.id||n.id===b.id) continue;
      const candidate=(n.x-a.x)*normal[0]+(n.y-a.y)*normal[1];
      if (Math.abs(candidate-offset)<best) { best=Math.abs(candidate-offset); offset=candidate; }
    }
  }
  const shift=p=>[p.x+normal[0]*offset,p.y+normal[1]*offset],sa=shift(a),sb=shift(b),changes={};
  for (const node of [a,b]) {
    const neighbours=graph.walls.filter(w=>w.id!==wall.id&&(w.start===node.id||w.end===node.id));
    const adjacent=neighbours.length===1?wallEnds(graph,neighbours[0]):null;
    const at=adjacent?lineIntersection(sa,sb,...adjacent.map(n=>[n.x,n.y])):null;
    const p=at||shift(node); changes[node.id]={x:round(p[0]),y:round(p[1])};
  }
  return changes;
}

// A rigid room move detaches shared walls/corners; an edge/corner edit instead
// moves the actual shared nodes. Neighbours therefore stay put when a whole
// room is picked up, and remain connected when its shared boundary is edited.
export function prepareRoomTransform(graph,room,faces=roomFaces(graph)) {
  const next=clone(graph),wallIds=new Set(room.walls.map(w=>w.id)),nodeIds=new Set(room.nodeIds);
  const mapping=new Map(),movingWalls=new Set();
  for (const id of nodeIds) {
    const n=graph.nodes.find(n=>n.id===id),shared=graph.walls.some(w=>!wallIds.has(w.id)&&(w.start===id||w.end===id));
    const sharedWall=faces.some(f=>f.id!==room.id&&f.walls.some(w=>wallIds.has(w.id)&&(w.start===id||w.end===id)));
    const target=shared||sharedWall?uid('node'):id; mapping.set(id,target);
    if (target!==id) next.nodes.push({...n,id:target});
  }
  for (const id of wallIds) {
    const w=next.walls.find(w=>w.id===id),shared=faces.some(f=>f.id!==room.id&&f.walls.some(edge=>edge.id===id));
    const target=shared?{...w,id:uid('wall')}:w;
    target.start=mapping.get(w.start);target.end=mapping.get(w.end);movingWalls.add(target.id);
    if (shared) {
      next.walls.push(target);
      next.openings.push(...graph.openings.filter(o=>o.wall_id===id).map(o=>({...o,id:uid('opening'),wall_id:target.id})));
    }
  }
  return {graph:next,nodeIds:[...mapping.values()],roomId:room.id,movingWalls};
}

export function transformRoom(prepared,{dx=0,dy=0,angle=0,pivot=[0,0]}) {
  const ids=new Set(prepared.nodeIds),r=angle*Math.PI/180;
  const point=([x,y])=>[round(pivot[0]+(x-pivot[0])*Math.cos(r)-(y-pivot[1])*Math.sin(r)+dx),round(pivot[1]+(x-pivot[0])*Math.sin(r)+(y-pivot[1])*Math.cos(r)+dy)];
  const nodes=prepared.graph.nodes.map(n=>{if(!ids.has(n.id))return n;const[x,y]=point([n.x,n.y]);return {...n,x,y};});
  const spaces=prepared.graph.spaces.map(s=>s.id===prepared.roomId?{...s,seed:point(s.seed)}:s);
  return {...prepared.graph,nodes,spaces};
}

export function snapRoomTranslation(graph,ids,delta,tolerance=.15,free=false) {
  const moving=graph.nodes.filter(n=>ids.includes(n.id)),fixed=graph.nodes.filter(n=>!ids.includes(n.id));
  let [dx,dy]=free?delta:delta.map(n=>Math.round(n*10)/10);
  const guides=[];
  if (!free) for (const [axis,key] of [[0,'x'],[1,'y']]) {
    let best=tolerance,correction=0,line;
    for (const n of moving) for (const other of fixed) {
      const shift=other[key]-(n[key]+(axis?dy:dx));
      if(Math.abs(shift)<best){best=Math.abs(shift);correction=shift;line=other[key];}
    }
    if(axis)dy+=correction;else dx+=correction;
    if(line!==undefined)guides.push({axis:key,value:line});
  }
  dx=Math.max(-Math.min(...moving.map(n=>n.x)),Math.min(500-Math.max(...moving.map(n=>n.x)),dx));
  dy=Math.max(-Math.min(...moving.map(n=>n.y)),Math.min(500-Math.max(...moving.map(n=>n.y)),dy));
  return {dx:round(dx),dy:round(dy),guides};
}

export function editOpening(graph,id,point,endpoint=null) {
  const opening=graph.openings.find(o=>o.id===id);
  if(!opening)return graph;
  const wall=graph.walls.find(w=>w.id===opening.wall_id);
  if(!wall)return graph;
  const hit=projectToWall(graph,wall,point);
  const lo=opening.position-opening.width/2,hi=opening.position+opening.width/2;
  const neighbours=graph.openings.filter(o=>o.id!==id&&o.wall_id===wall.id);
  const min=Math.max(0,...neighbours.filter(o=>o.position<opening.position).map(o=>o.position+o.width/2));
  const max=Math.min(hit.length,...neighbours.filter(o=>o.position>opening.position).map(o=>o.position-o.width/2));
  let width=opening.width,position=opening.position;
  if(endpoint!==null){
    const fixed=endpoint===0?hi:lo;
    const at=endpoint===0?Math.max(min,Math.min(fixed-.1,hit.position)):Math.min(max,Math.max(fixed+.1,hit.position));
    const spanLo=Math.min(fixed,at),spanHi=Math.max(fixed,at);
    width=round(spanHi-spanLo);
    position=round((spanLo+spanHi)/2);
    if(round(position+width/2)>round(max)){position=round(max-width/2);}
    if(round(position-width/2)<round(min)){position=round(min+width/2);}
  }else{
    const half=opening.width/2;
    const clamped=Math.max(min+half,Math.min(max-half,hit.position));
    position=round(clamped);
    if(round(position+half)>round(max)){position=round(max-half);}
    if(round(position-half)<round(min)){position=round(min+half);}
  }
  return {...graph,openings:graph.openings.map(o=>o.id===id?{...o,width,position}:o)};
}

export function nudgeOpening(graph, id, dx, dy) {
  const opening = graph.openings.find(item => item.id === id);
  const wall = opening && graph.walls.find(item => item.id === opening.wall_id);
  if (!wall) return graph;
  const [a, b] = wallEnds(graph, wall), length = Math.hypot(b.x - a.x, b.y - a.y);
  const ux = (b.x - a.x) / length, uy = (b.y - a.y) / length;
  return editOpening(graph, id, [a.x + ux * opening.position + dx, a.y + uy * opening.position + dy]);
}

export function removeRoom(graph,id) {
  const faces=roomFaces(graph),room=faces.find(f=>f.id===id);
  if(!room)throw Error('Select an enclosed room to delete.');
  if(faces.length<2)throw Error('Keep at least one room in the project.');
  const next=clone(graph),owned=new Set(room.walls.map(w=>w.id));
  const shared=new Set(faces.filter(f=>f.id!==id).flatMap(f=>f.walls.map(w=>w.id)));
  const removed=new Set([...owned].filter(key=>!shared.has(key)));
  next.walls=next.walls.filter(w=>!removed.has(w.id));
  const used=new Set(next.walls.flatMap(w=>[w.start,w.end]));
  next.nodes=next.nodes.filter(n=>used.has(n.id));
  next.openings=next.openings.filter(o=>!removed.has(o.wall_id));
  next.spaces=next.spaces.filter(s=>s.id!==id);
  next.groups=next.groups.map(g=>({...g,members:g.members.filter(key=>key!==id)})).filter(g=>g.members.length);
  if(next.target_space_id===id||!next.groups.some(g=>g.id===next.target_space_id)&&!next.spaces.some(s=>s.id===next.target_space_id))delete next.target_space_id;
  return next;
}

export function validateGesture(graph,previous,{rigid=false}={}) {
  assertWallLocks(graph);
  for (const n of graph.nodes) if(!Number.isFinite(n.x)||!Number.isFinite(n.y)||n.x<0||n.y<0||n.x>500||n.y>500) throw Error('Keep the room inside the 500 m drawing bounds.');
  for (const w of graph.walls) {
    const[a,b]=wallEnds(graph,w);
    if(Math.hypot(b.x-a.x,b.y-a.y)<.05)throw Error('Keep each wall at least 0.05 m long.');
  }
  // Crossing walls during an edge/corner drag can silently create extra rooms.
  // New template placement and explicit wall drawing still use server noding.
  // Test each original room's moved outline independently. A new touching
  // junction is not noded until server validation and must not look like a
  // collapsed room merely because the temporary face walk cannot split it.
  const byId=new Map(graph.nodes.map(n=>[n.id,n]));
  const faces=rigid?[]:roomFaces(previous).map(face=>({...face,ring:face.nodeIds.map(id=>{const n=byId.get(id);return[n.x,n.y];}),walls:face.walls.map(w=>graph.walls.find(edge=>edge.id===w.id)||w)}));
  for(const face of faces){
    const ring=face.ring;
    if(signedArea(ring)<.0025)throw Error('That edit collapses or crosses a room. Move the handle back to keep a closed room.');
    for(let i=0;i<ring.length;i++)for(let j=i+2;j<ring.length;j++){
      if(i===0&&j===ring.length-1)continue;
      const a=ring[i],b=ring[(i+1)%ring.length],c=ring[j],d=ring[(j+1)%ring.length];
      const hit=lineIntersection(a,b,c,d);
      const on=(p,u,v)=>p[0]>=Math.min(u[0],v[0])-EPS&&p[0]<=Math.max(u[0],v[0])+EPS&&p[1]>=Math.min(u[1],v[1])-EPS&&p[1]<=Math.max(u[1],v[1])+EPS;
      if(hit&&on(hit,a,b)&&on(hit,c,d))throw Error('Room walls cannot cross. Move the handle back to keep a simple outline.');
    }
    if(Math.abs(signedArea(usableRing(face)))<.01)throw Error('Leave usable floor between the walls.');
  }
  const openingsByWall = new Map();
  for(const o of graph.openings){
    const w=graph.walls.find(w=>w.id===o.wall_id);
    if(!w)throw Error('An opening references a missing wall.');
    const [a,b]=wallEnds(graph,w),length=Math.hypot(b.x-a.x,b.y-a.y);
    if(o.width<.1||o.position-o.width/2<-.0001||o.position+o.width/2>length+.0001)throw Error('This wall is too short for its opening. Resize or move the opening first.');
    if(!openingsByWall.has(o.wall_id))openingsByWall.set(o.wall_id,[]);
    openingsByWall.get(o.wall_id).push(o);
  }
  for(const [,ops] of openingsByWall){
    const spans=ops.map(o=>[round(o.position-o.width/2),round(o.position+o.width/2)]).sort((a,b)=>a[0]-b[0]);
    for(let i=0;i<spans.length-1;i++){
      if(spans[i][1]>spans[i+1][0]+1e-4){
        throw Error('Openings on the same wall cannot overlap. Keep clear space between doors and windows.');
      }
    }
  }
}

export function previewBoundary(graph,faces,compiled) {
  const savedOpenings=new Map((compiled?.boundary?.architecture?.openings||[]).map(o=>[o.id,o]));
  const nodeJunctions=new Map();
  const addCorner=(id,p)=>{if(!nodeJunctions.has(id))nodeJunctions.set(id,[]);nodeJunctions.get(id).push(p);};
  const walls=graph.walls.map(w=>{
    const[a,b]=wallEnds(graph,w),l=Math.hypot(b.x-a.x,b.y-a.y)||1,ux=(b.x-a.x)/l,uy=(b.y-a.y)/l;
    const openings=graph.openings.filter(o=>o.wall_id===w.id).sort((a,b)=>a.position-b.position),ranges=[];let cursor=0;
    for(const o of openings){const lo=Math.max(0,o.position-o.width/2),hi=Math.min(l,o.position+o.width/2);if(lo>cursor)ranges.push([cursor,lo]);cursor=Math.max(cursor,hi);}if(cursor<l)ranges.push([cursor,l]);
    // Outside alignment uses the face orientation to retain legacy clear sizes.
    const face=faces.find(f=>f.walls.some(edge=>edge.id===w.id)),i=face?.walls.findIndex(edge=>edge.id===w.id),forward=face&&Math.hypot(face.ring[i][0]-a.x,face.ring[i][1]-a.y)<.005;
    const low=w.alignment==='outside'?(forward?-w.thickness:0):-w.thickness/2,high=w.alignment==='outside'?(forward?0:w.thickness):w.thickness/2;
    const pt=(at,offset)=>[a.x+ux*at-uy*offset,a.y+uy*at+ux*offset];
    if(w.state!=='retracted'){
      if(!openings.some(o=>o.position-o.width/2<=.01)){addCorner(w.start,pt(0,low));addCorner(w.start,pt(0,high));addCorner(w.start,[a.x,a.y]);}
      if(!openings.some(o=>o.position+o.width/2>=l-.01)){addCorner(w.end,pt(l,low));addCorner(w.end,pt(l,high));addCorner(w.end,[b.x,b.y]);}
    }
    return {id:w.id,a:[a.x,a.y],b:[b.x,b.y],retracted:w.state==='retracted',solids:ranges.map(([lo,hi])=>({type:'Polygon',coordinates:[[pt(lo,low),pt(hi,low),pt(hi,high),pt(lo,high),pt(lo,low)]]}))};
  });
  for(const [nodeId,pts] of nodeJunctions){
    if(pts.length<6)continue;
    const cx=pts.reduce((s,p)=>s+p[0],0)/pts.length,cy=pts.reduce((s,p)=>s+p[1],0)/pts.length;
    const sorted=[...pts].sort((u,v)=>Math.atan2(u[1]-cy,u[0]-cx)-Math.atan2(v[1]-cy,v[0]-cx));
    const host=walls.find(w=>!w.retracted&&(graph.walls.find(gw=>gw.id===w.id)?.start===nodeId||graph.walls.find(gw=>gw.id===w.id)?.end===nodeId));
    if(host&&sorted.length>=3)host.solids.push({type:'Polygon',coordinates:[[...sorted,sorted[0]]]});
  }
  const openings=graph.openings.map(o=>{const w=graph.walls.find(w=>w.id===o.wall_id),[a,b]=wallEnds(graph,w),l=Math.hypot(b.x-a.x,b.y-a.y)||1,ux=(b.x-a.x)/l,uy=(b.y-a.y)/l;
    const saved=savedOpenings.get(o.id),normal=[-uy,ux];
    const savedWall=saved&&compiled?.floorplan?.walls.find(w=>w.id===saved.wall_id);
    if(savedWall){
      const[oldA,oldB]=wallEnds(compiled.floorplan,savedWall);
      const side=-(oldB.y-oldA.y)*saved.normal[0]+(oldB.x-oldA.x)*saved.normal[1];
      if(side<0){normal[0]*=-1;normal[1]*=-1;}
    } else {
      // A new opening has no compiled normal yet. Pick the indoor side so
      // its swing does not flip when server validation finishes.
      const center=[a.x+ux*o.position,a.y+uy*o.position],distance=Math.max(.02,(w.thickness||.2)*.6);
      const sides=[1,-1].map(sign=>{
        const probe=[center[0]+normal[0]*sign*distance,center[1]+normal[1]*sign*distance];
        return faces.find(face=>face.use!=='outdoor'&&pointInOutline(probe,face.ring)
          &&!(face.holes||[]).some(hole=>pointInOutline(probe,hole.ring)));
      });
      const reference=sides.map((face,index)=>({face,index})).filter(item=>item.face)
        .sort((x,y)=>String(x.face.id).localeCompare(String(y.face.id)))[0];
      if(reference?.index===1){normal[0]*=-1;normal[1]*=-1;}
    }
    return {...o,segment:[a.x+ux*(o.position-o.width/2),a.y+uy*(o.position-o.width/2),a.x+ux*(o.position+o.width/2),a.y+uy*(o.position+o.width/2)],normal,external:saved?.external};
  });
  const spaces=faces.map(f=>{
    const inner=usableRing(f),bounds=ringBounds(inner),center=[bounds.x+bounds.w/2,bounds.y+bounds.h/2];
    const saved=compiled?.boundary?.architecture?.spaces.find(s=>s.id===f.id),old=saved&&ringBounds(saved.polygon.coordinates[0]),box=ringBounds(f.ring);
    const mapped=saved&&[box.x+(saved.label_point[0]-old.x)*box.w/old.w,box.y+(saved.label_point[1]-old.y)*box.h/old.h];
    const inside=p=>p&&pointInOutline(p,inner)&&!f.holes.some(h=>pointInOutline(p,h.ring));
    let label=inside(mapped)?mapped:inside(center)?center:inside(f.seed)?f.seed:f.ring[0];
    if(!inside(label))for(let iy=1;iy<10;iy++)for(let ix=1;ix<10;ix++){const p=[bounds.x+bounds.w*ix/10,bounds.y+bounds.h*iy/10];if(inside(p)){label=p;break;}}
    const gaps=graph.openings.filter(o=>o.kind!=='window'&&o.usable!==false).reduce((sum,o)=>{const w=f.walls.find(w=>w.id===o.wall_id);return sum+(w&&w.alignment!=='outside'&&w.state!=='retracted'?o.width*w.thickness/2:0);},0);
    const occupied=graph.features.filter(feature=>!feature.walkable&&feature.points.every(p=>inside(p))).reduce((sum,feature)=>sum+Math.abs(signedArea(feature.points)),0);
    return {...f,polygon:{type:'Polygon',coordinates:[[...f.ring,f.ring[0]],...f.holes.map(h=>[...h.ring,h.ring[0]])]},label_point:label,area:Math.max(0,Math.abs(signedArea(inner))+gaps-occupied-f.holes.reduce((sum,h)=>sum+Math.abs(signedArea(h.ring)),0))};
  });
  return {architecture:{walls,openings,spaces,features:graph.features,dimensions:graph.dimensions,floor_color:graph.floor_color||'#FFFFFF'}};
}

export function cornerMove(graph,id,point,tolerance,free=false) {
  return snapCornerNode(graph,id,point,{tolerance,free}).changes;
}
export const applyNodeMove=(graph,changes,compiled)=>moveNodes(graph,changes,compiled?.boundary?.architecture?.spaces);
