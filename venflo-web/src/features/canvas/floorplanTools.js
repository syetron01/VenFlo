// These operations modify the authoritative graph, never the compiled mesh.
import { pointInOutline } from '../../utils/venueGeometry.js';
export const clone = value => structuredClone(value);
export const uid = prefix => `${prefix}-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
export const nodePoint = n => [n.x,n.y];
export const wallEnds = (graph,wall) => [graph.nodes.find(n=>n.id===wall.start),graph.nodes.find(n=>n.id===wall.end)];
export function projectToWall(graph,wall,point) {
  const [a,b]=wallEnds(graph,wall),dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
  const t=Math.max(0,Math.min(1,((point[0]-a.x)*dx+(point[1]-a.y)*dy)/(length*length)));
  return {point:[a.x+t*dx,a.y+t*dy],position:t*length,length,distance:Math.hypot(point[0]-a.x-t*dx,point[1]-a.y-t*dy)};
}
export function snapPoint(graph,point,{grid=.1,tolerance=.25,origin,orthogonal=false,exclude=[]}={}) {
  let p=point.map(v=>Math.round(v/grid)*grid);
  if(origin&&orthogonal){if(Math.abs(p[0]-origin[0])>Math.abs(p[1]-origin[1]))p[1]=origin[1];else p[0]=origin[0];}
  const nodes=graph.nodes.filter(n=>!exclude.includes(n.id));
  const candidates=[...nodes.map(nodePoint),...graph.walls.filter(w=>!exclude.includes(w.start)&&!exclude.includes(w.end)).map(w=>{const[a,b]=wallEnds(graph,w);return[(a.x+b.x)/2,(a.y+b.y)/2];})];
  let best=tolerance;
  for(const candidate of candidates){const d=Math.hypot(p[0]-candidate[0],p[1]-candidate[1]);if(d<best){best=d;p=candidate;}}
  let wallSnapped=false;
  for(const wall of graph.walls){
    if(exclude.includes(wall.start)||exclude.includes(wall.end))continue;
    const hit=projectToWall(graph,wall,p);
    if(hit.distance>1e-8&&hit.distance<best){best=hit.distance;p=hit.point;wallSnapped=true;}
  }
  // Independent alignment keeps shared junctions on the same axis.
  if(!wallSnapped&&(!origin||!orthogonal))for(let i=0;i<2;i++){const closest=nodes.map(nodePoint).sort((a,b)=>Math.abs(a[i]-p[i])-Math.abs(b[i]-p[i]))[0];if(closest&&Math.abs(closest[i]-p[i])<tolerance/3)p[i]=closest[i];}
  return p.map(v=>Math.round(v*10000)/10000);
}
export function addWall(graph,a,b) {
  const next=clone(graph);
  const node=p=>{let n=next.nodes.find(n=>Math.hypot(n.x-p[0],n.y-p[1])<.005);if(!n){n={id:uid('node'),x:p[0],y:p[1]};next.nodes.push(n);}return n.id;};
  const start=node(a),end=node(b);if(start===end)return graph;
  next.walls.push({id:uid('wall'),start,end,thickness:.2,kind:'fixed',state:'deployed',alignment:'center'});return next;
}

export function arcPoints(a,b,c,fixedCount=null) {
  const chord=Math.hypot(b[0]-a[0],b[1]-a[1]);
  if(chord<.05)return [a,b];
  const d=2*(a[0]*(b[1]-c[1])+b[0]*(c[1]-a[1])+c[0]*(a[1]-b[1]));
  if(Math.abs(d)<1e-4){
    if(!fixedCount)return [a,b];
    return Array.from({length:fixedCount+1},(_,i)=>[a[0]+(b[0]-a[0])*(i/fixedCount),a[1]+(b[1]-a[1])*(i/fixedCount)]);
  }
  const a2=a[0]*a[0]+a[1]*a[1],b2=b[0]*b[0]+b[1]*b[1],c2=c[0]*c[0]+c[1]*c[1];
  const ux=(a2*(b[1]-c[1])+b2*(c[1]-a[1])+c2*(a[1]-b[1]))/d;
  const uy=(a2*(c[0]-b[0])+b2*(a[0]-c[0])+c2*(b[0]-a[0]))/d;
  const r=Math.hypot(a[0]-ux,a[1]-uy);
  if(!Number.isFinite(r)||r>500){
    if(!fixedCount)return [a,b];
    return Array.from({length:fixedCount+1},(_,i)=>[a[0]+(b[0]-a[0])*(i/fixedCount),a[1]+(b[1]-a[1])*(i/fixedCount)]);
  }
  const angA=Math.atan2(a[1]-uy,a[0]-ux),angB=Math.atan2(b[1]-uy,b[0]-ux),angC=Math.atan2(c[1]-uy,c[0]-ux);
  const norm=ang=>((ang-angA)%(Math.PI*2)+Math.PI*2)%(Math.PI*2);
  const relB=norm(angB),relC=norm(angC);
  const sweep=relC<relB?relB:relB-Math.PI*2;
  const arcLen=Math.abs(sweep)*r;
  let count=fixedCount||Math.max(4,Math.min(18,Math.round(arcLen/.35)));
  if(!fixedCount)while(count>1&&arcLen/count<.08)count--;
  const pts=[];
  for(let i=0;i<=count;i++){
    const ang=angA+sweep*(i/count);
    pts.push([Math.round((ux+r*Math.cos(ang))*10000)/10000,Math.round((uy+r*Math.sin(ang))*10000)/10000]);
  }
  pts[0]=a;pts[pts.length-1]=b;
  return pts;
}

export function arcChain(graph,arcId) {
  const segs=(graph?.walls||[]).filter(w=>w.arc_id===arcId);
  if(!segs.length)return null;
  const byId=new Map((graph?.nodes||[]).map(n=>[n.id,n]));
  const nodeIds=[];
  segs.forEach((w,i)=>{if(i===0)nodeIds.push(w.start);nodeIds.push(w.end);});
  const pts=nodeIds.map(id=>byId.get(id)).filter(Boolean).map(n=>[n.x,n.y]);
  return pts.length===nodeIds.length?{segs,nodeIds,pts}:null;
}

export function interiorArcNodeSet(graph) {
  const byNode=new Map();
  for(const w of graph?.walls||[]){
    for(const nid of [w.start,w.end]){
      if(!byNode.has(nid))byNode.set(nid,[]);
      byNode.get(nid).push(w.arc_id||null);
    }
  }
  const set=new Set();
  for(const [nid,arcs] of byNode)if(arcs.length>=2&&arcs[0]&&arcs.every(a=>a===arcs[0]))set.add(nid);
  return set;
}

export function reshapeArc(graph,arcId,throughPoint) {
  const chain=arcChain(graph,arcId);
  if(!chain||chain.pts.length<3)return graph;
  const pts=arcPoints(chain.pts[0],chain.pts[chain.pts.length-1],throughPoint,chain.segs.length);
  if(pts.length!==chain.nodeIds.length)return graph;
  const next=clone(graph);
  const updates=new Map();
  for(let i=1;i<chain.nodeIds.length-1;i++)updates.set(chain.nodeIds[i],pts[i]);
  next.nodes=next.nodes.map(n=>updates.has(n.id)?{...n,x:updates.get(n.id)[0],y:updates.get(n.id)[1]}:n);
  return next;
}

export function addArcWall(graph,a,b,c) {
  const pts=arcPoints(a,b,c),arcId=uid('arc');
  let next=graph;
  for(let i=0;i<pts.length-1;i++){
    const before=next.walls.length;
    next=addWall(next,pts[i],pts[i+1]);
    if(next.walls.length>before)next.walls[next.walls.length-1].arc_id=arcId;
  }
  return next;
}

export function roomPresetPoints(shape,x,y,w,h) {
  const shapes={square:[[0,0],[1,0],[1,1],[0,1]],l:[[0,0],[.45,0],[.45,.55],[1,.55],[1,1],[0,1]],
    u:[[0,0],[.3,0],[.3,.65],[.7,.65],[.7,0],[1,0],[1,1],[0,1]],t:[[0,0],[1,0],[1,.35],[.65,.35],[.65,1],[.35,1],[.35,.35],[0,.35]]};
  if(!shapes[shape]||!Number.isFinite(w)||!Number.isFinite(h)||w<1||h<1||w>500||h>500)throw Error('Set room width and depth between 1 m and 500 m.');
  return shapes[shape].map(([px,py])=>[Math.round((x+px*w)*10000)/10000,Math.round((y+py*h)*10000)/10000]);
}

export function addRoomPreset(graph,shape,point,w,h,compiled) {
  const points=roomPresetPoints(shape,...point,w,h);let next=clone(graph);
  for(let i=0;i<points.length;i++)next=addWall(next,points[i],points[(i+1)%points.length]);
  // Preserve an existing room's label when an inserted room encloses it.
  const inside=(p,ring)=>{let yes=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])yes=!yes;}return yes;};
  for(const s of next.spaces){
    if(!inside(s.seed,points))continue;
    const original=compiled?.boundary.architecture.spaces.find(room=>room.id===s.id)?.polygon.coordinates[0];if(!original)continue;
    const xs=original.map(p=>p[0]),ys=original.map(p=>p[1]);let found=null;
    for(let iy=1;iy<10&&!found;iy++)for(let ix=1;ix<10&&!found;ix++){
      const p=[Math.min(...xs)+(Math.max(...xs)-Math.min(...xs))*ix/10,Math.min(...ys)+(Math.max(...ys)-Math.min(...ys))*iy/10];
      if(inside(p,original)&&!inside(p,points))found=p;
    }
    if(found)s.seed=found;
  }
  let seed;
  for(let iy=1;iy<10&&!seed;iy++)for(let ix=1;ix<10&&!seed;ix++){
    const p=[point[0]+w*ix/10,point[1]+h*iy/10];if(inside(p,points))seed=p;
  }
  next.spaces.push({id:uid('space'),name:`Room ${next.spaces.length+1}`,seed,use:'event',active:true});
  return next;
}

export function moveNodes(graph,changes,spaces=[]) {
  const old=new Map(graph.nodes.map(n=>[n.id,n]));
  const nodes=graph.nodes.map(n=>changes[n.id]?{...n,...changes[n.id]}:n);
  const byId=new Map(nodes.map(n=>[n.id,n]));
  const openings=graph.openings.map(opening=>{
    const w=graph.walls.find(w=>w.id===opening.wall_id);if(!changes[w.start]&&!changes[w.end])return opening;
    const a=byId.get(w.start),b=byId.get(w.end),oa=old.get(w.start),ob=old.get(w.end),before=Math.hypot(ob.x-oa.x,ob.y-oa.y),after=Math.hypot(b.x-a.x,b.y-a.y);
    return {...opening,position:Math.round(opening.position*after/before*10000)/10000};
  });
  const nextSpaces=graph.spaces.map(s=>{
    const ring=spaces.find(room=>room.id===s.id)?.polygon?.coordinates?.[0];if(!ring)return s;
    const mapped=ring.map(p=>{const n=graph.nodes.find(n=>Math.hypot(n.x-p[0],n.y-p[1])<.01);return n&&changes[n.id]?[changes[n.id].x,changes[n.id].y]:p;});
    if(mapped.every((p,i)=>p===ring[i]))return s;
    const dx=mapped.reduce((sum,p,i)=>sum+p[0]-ring[i][0],0)/mapped.length,dy=mapped.reduce((sum,p,i)=>sum+p[1]-ring[i][1],0)/mapped.length;
    let candidate=[s.seed[0]+dx,s.seed[1]+dy];
    if(!pointInOutline(candidate,mapped)){
      const xs=mapped.map(p=>p[0]),ys=mapped.map(p=>p[1]);let found=null;
      for(let iy=1;iy<10&&!found;iy++)for(let ix=1;ix<10&&!found;ix++){const p=[Math.min(...xs)+(Math.max(...xs)-Math.min(...xs))*ix/10,Math.min(...ys)+(Math.max(...ys)-Math.min(...ys))*iy/10];if(pointInOutline(p,mapped))found=p;}
      if(found)candidate=found;
    }
    return {...s,seed:candidate};
  });
  return {...graph,nodes,openings,spaces:nextSpaces};
}
export function removeEntity(graph,selection) {
  const next=clone(graph);if(!selection)return next;
  if(selection.kind==='arc'){
    const removed=new Set(next.walls.filter(w=>w.arc_id===selection.id).map(w=>w.id));
    next.walls=next.walls.filter(w=>!removed.has(w.id));
    next.openings=next.openings.filter(o=>!removed.has(o.wall_id));
    const used=new Set(next.walls.flatMap(w=>[w.start,w.end]));
    next.nodes=next.nodes.filter(n=>used.has(n.id));
    return next;
  }
  const list={wall:'walls',opening:'openings',feature:'features',space:'spaces',dimension:'dimensions',group:'groups'}[selection.kind];
  if(list)next[list]=next[list].filter((x,i)=>(x.id??i)!==selection.id);
  if(selection.kind==='wall')next.openings=next.openings.filter(o=>o.wall_id!==selection.id);
  if(selection.kind==='node'){
    const incident=next.walls.filter(w=>w.start===selection.id||w.end===selection.id);
    if(incident.length!==2)throw Error('Remove a corner only where two walls meet. Select an individual wall to remove a junction.');
    const[first,second]=incident;
    if(incident.some(w=>w.length_locked||w.position_locked))throw Error('Unlock adjoining walls before removing this corner.');
    if(['thickness','kind','state','alignment'].some(k=>first[k]!==second[k]))throw Error('The two adjoining walls must have matching thickness, alignment and state.');
    const a=first.start===selection.id?first.end:first.start,b=second.start===selection.id?second.end:second.start,merged={...first,start:a,end:b};
    if(a===b)throw Error('Removing this corner would collapse the wall loop.');
    const oldOpenings=graph.openings.filter(o=>incident.some(w=>w.id===o.wall_id));
    next.nodes=next.nodes.filter(n=>n.id!==selection.id);next.walls=next.walls.filter(w=>!incident.some(i=>i.id===w.id));next.walls.push(merged);
    next.openings=next.openings.filter(o=>!incident.some(w=>w.id===o.wall_id));
    for(const o of oldOpenings){const w=graph.walls.find(w=>w.id===o.wall_id),[oldA,oldB]=wallEnds(graph,w),length=Math.hypot(oldB.x-oldA.x,oldB.y-oldA.y),p=[oldA.x+(oldB.x-oldA.x)*o.position/length,oldA.y+(oldB.y-oldA.y)*o.position/length],hit=projectToWall(next,merged,p),[newA,newB]=wallEnds(next,merged),reversed=(newB.x-newA.x)*(oldB.x-oldA.x)+(newB.y-newA.y)*(oldB.y-oldA.y)<0;next.openings.push({...o,wall_id:merged.id,position:hit.position,hinge:reversed?(o.hinge==='left'?'right':'left'):o.hinge});}
  }
  if(selection.kind==='space')next.groups=next.groups.map(g=>({...g,members:g.members.filter(id=>id!==selection.id)})).filter(g=>g.members.length);
  return next;
}
export function splitWall(graph,id,position) {
  const next=clone(graph),wall=next.walls.find(w=>w.id===id);if(!wall)throw Error('Select a wall.');
  if(wall.length_locked)throw Error('Unlock the wall length before adding a corner.');
  const[a,b]=wallEnds(next,wall),length=Math.hypot(b.x-a.x,b.y-a.y),at=position??length/2;
  if(at<.05||at>length-.05)throw Error('Split must be at least 0.05 m from each endpoint.');
  if(next.openings.some(o=>o.wall_id===id&&Math.abs(o.position-at)<o.width/2+.005))throw Error('Move the opening before splitting here.');
  const node={id:uid('node'),x:a.x+(b.x-a.x)*at/length,y:a.y+(b.y-a.y)*at/length},second={...wall,id:uid('wall'),start:node.id};
  next.nodes.push(node);wall.end=node.id;next.walls.push(second);
  next.openings=next.openings.map(o=>o.wall_id===id&&o.position>at?{...o,wall_id:second.id,position:o.position-at}:o);return next;
}
export function joinWall(graph,id) {
  const next=clone(graph),wall=next.walls.find(w=>w.id===id);if(!wall)throw Error('Select a wall.');
  for(const joint of [wall.start,wall.end]){
    const incident=next.walls.filter(w=>w.start===joint||w.end===joint);if(incident.length!==2)continue;
    const other=incident.find(w=>w.id!==id);if(other.thickness!==wall.thickness||other.kind!==wall.kind||other.state!==wall.state||other.alignment!==wall.alignment)continue;
    if([wall,other].some(w=>w.length_locked||w.position_locked))throw Error('Unlock adjoining walls before joining them.');
    const a=next.nodes.find(n=>n.id===(wall.start===joint?wall.end:wall.start)),b=next.nodes.find(n=>n.id===joint),c=next.nodes.find(n=>n.id===(other.start===joint?other.end:other.start));
    if(Math.abs((b.x-a.x)*(c.y-b.y)-(b.y-a.y)*(c.x-b.x))>.001||(b.x-a.x)*(c.x-b.x)+(b.y-a.y)*(c.y-b.y)<=0)continue;
    const firstLength=Math.hypot(b.x-a.x,b.y-a.y),secondLength=Math.hypot(c.x-b.x,c.y-b.y);
    const flip=o=>o.hinge==='right'?'left':'right';
    next.openings=next.openings.map(o=>o.wall_id===id?{...o,position:wall.start===a.id?o.position:firstLength-o.position,hinge:wall.start===a.id?o.hinge:flip(o)}:o.wall_id===other.id?{...o,wall_id:id,position:firstLength+(other.start===joint?o.position:secondLength-o.position),hinge:other.start===joint?o.hinge:flip(o)}:o);
    wall.start=a.id;wall.end=c.id;next.walls=next.walls.filter(w=>w.id!==other.id);next.nodes=next.nodes.filter(n=>n.id!==joint);return next;
  }
  throw Error('Join needs two collinear walls with matching thickness and state, and no third wall at the junction.');
}
export function transformPlan(graph,{dx=0,dy=0,angle=0,cx=0,cy=0}) {
  const next=clone(graph),r=angle*Math.PI/180,point=([x,y])=>[cx+(x-cx)*Math.cos(r)-(y-cy)*Math.sin(r)+dx,cy+(x-cx)*Math.sin(r)+(y-cy)*Math.cos(r)+dy];
  next.nodes=next.nodes.map(n=>{const[x,y]=point([n.x,n.y]);return{...n,x,y};});
  next.spaces=next.spaces.map(s=>({...s,seed:point(s.seed)}));next.features=next.features.map(f=>({...f,points:f.points.map(point)}));
  next.dimensions=next.dimensions.map(d=>({...d,start:point(d.start),end:point(d.end)}));
  if(next.reference){const[x,y]=point([next.reference.x,next.reference.y]);next.reference={...next.reference,x,y,rotation:next.reference.rotation+angle};}return next;
}
