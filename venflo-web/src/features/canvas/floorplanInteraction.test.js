import { describe, expect, it } from 'vitest';
import { addRoomPreset, moveNodes } from './floorplanTools';
import { roomFaces, signedArea, usableRing, wallMove, prepareRoomTransform, transformRoom, snapRoomTranslation, editOpening, validateGesture, previewBoundary, removeRoom, cornerAngle, nudgeOpening } from './floorplanInteraction';

const empty=()=>({nodes:[],walls:[],spaces:[],openings:[],features:[],groups:[],dimensions:[]});
function square(x=2,y=2,w=4,h=4){return addRoomPreset(empty(),'square',[x,y],w,h);}

describe('recorded structural gestures',()=>{
  it('previews a new left-wall door swinging indoors even when the wall direction is reversed',()=>{
    const graph=square(),wall=graph.walls.find(w=>{
      const nodes=graph.nodes.filter(n=>n.id===w.start||n.id===w.end);
      return nodes.every(n=>n.x===2);
    });
    [wall.start,wall.end]=[wall.end,wall.start];
    graph.openings.push({id:'new-door',wall_id:wall.id,position:2,width:.9,kind:'door',hinge:'left',swing:'inward'});
    expect(previewBoundary(graph,roomFaces(graph)).architecture.openings[0].normal[0]).toBe(1);
  });
  it('nudges doors in screen direction on every wall and clamps them to the wall',()=>{
    for(const wallIndex of [0,1,2,3]){
      const graph=square(),wall=graph.walls[wallIndex],a=graph.nodes.find(n=>n.id===wall.start),b=graph.nodes.find(n=>n.id===wall.end);
      graph.openings.push({id:'door',wall_id:wall.id,position:2,width:1});
      const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
      expect(nudgeOpening(graph,'door',dx/length*.1,dy/length*.1).openings[0].position).toBe(2.1);
      expect(nudgeOpening(graph,'door',dx*100,dy*100).openings[0].position).toBe(3.5);
    }
  });
  it('discovers rectangular and concave rooms with stable metadata, usable areas and angles',()=>{
    for(const shape of ['square','l','u','t']){
      const graph=addRoomPreset(empty(),shape,[2,2],6,4),faces=roomFaces(graph);
      expect(faces).toHaveLength(1);expect(faces[0].id).toBe(graph.spaces[0].id);
      expect(signedArea(usableRing(faces[0]))).toBeGreaterThan(1);
      const boundary=previewBoundary(graph,faces);
      expect(boundary.architecture.spaces[0].area).toBeGreaterThan(1);
      expect(faces[0].ring.map((_,i)=>Math.round(cornerAngle(faces[0].ring,i)))).toContain(90);
      if(shape!=='square')expect(faces[0].ring.map((_,i)=>Math.round(cornerAngle(faces[0].ring,i)))).toContain(270);
    }
  });
  it('moves an edge only along its normal and keeps adjacent oblique wall lines',()=>{
    const graph=square(),room=roomFaces(graph)[0],top=room.walls[0];
    const changes=wallMove(graph,top,[1.7,1],{free:true});
    const next=moveNodes(graph,changes),face=roomFaces(next)[0];
    expect(face.ring).toContainEqual([2,3]);expect(face.ring).toContainEqual([6,3]);
    expect(signedArea(face.ring)).toBeCloseTo(12);
    const skew=moveNodes(graph,{[top.end]:{x:7,y:2}});
    const shifted=wallMove(skew,top,[4,1],{free:true});
    expect(shifted[top.end].x).toBeCloseTo(6.75);expect(shifted[top.end].y).toBeCloseTo(3);
  });
  it('keeps one side of an adjoining room fixed when the other is moved or rotated',()=>{
    let graph=square();graph=addRoomPreset(graph,'square',[6,2],4,4);
    // Server-normalized shared wall: keep one segment and its shared nodes.
    const seen=new Set();graph.walls=graph.walls.filter(w=>{const key=[w.start,w.end].sort().join('|');if(seen.has(key))return false;seen.add(key);return true;});
    const faces=roomFaces(graph),left=faces.find(f=>f.id===graph.spaces[0].id),right=faces.find(f=>f.id===graph.spaces[1].id);
    expect(faces).toHaveLength(2);
    const prepared=prepareRoomTransform(graph,left,faces),next=transformRoom(prepared,{dx:0,dy:6});
    const nextFaces=roomFaces(next);
    expect(nextFaces.find(f=>f.id===right.id).ring).toEqual(right.ring);
    expect(nextFaces.find(f=>f.id===left.id).ring.every(p=>p[1]>=8)).toBe(true);
    expect(graph.nodes.every(n=>n.y<=6)).toBe(true);
    const turned=transformRoom(prepareRoomTransform(graph,right,faces),{angle:180,pivot:[8,4]});
    expect(signedArea(roomFaces(turned).find(f=>f.id===right.id).ring)).toBeCloseTo(16);
    expect(roomFaces(turned).find(f=>f.id===left.id).ring).toEqual(left.ring);
  });
  it('moves a real shared boundary when an edge is edited',()=>{
    let graph=square();graph=addRoomPreset(graph,'square',[6,2],4,4);
    const seen=new Set();graph.walls=graph.walls.filter(w=>{const key=[w.start,w.end].sort().join('|');if(seen.has(key))return false;seen.add(key);return true;});
    const shared=graph.walls.find(w=>{const a=graph.nodes.find(n=>n.id===w.start),b=graph.nodes.find(n=>n.id===w.end);return a.x===6&&b.x===6;});
    const next=moveNodes(graph,wallMove(graph,shared,[1,0],{free:true}));
    expect(roomFaces(next).map(f=>signedArea(f.ring)).sort((a,b)=>a-b)).toEqual([12,20]);
  });
  it('shows alignment guides and uses a bounded translation',()=>{
    let graph=square();graph=addRoomPreset(graph,'u',[10,2],6,4);
    const faces=roomFaces(graph),prepared=prepareRoomTransform(graph,faces[0],faces);
    const snap=snapRoomTranslation(prepared.graph,prepared.nodeIds,[.03,.04],.1);
    expect(snap.dy).toBe(0);expect(snap.guides.some(g=>g.axis==='y')).toBe(true);
    const bounded=snapRoomTranslation(prepared.graph,prepared.nodeIds,[-1000,-1000],.1,true);
    expect(bounded.dx).toBe(-2);expect(bounded.dy).toBe(-2);
  });
  it('resizes a double door from 1.5 m to 2 m with the opposite endpoint fixed',()=>{
    const graph=square(),wall=graph.walls[0];graph.openings.push({id:'double',wall_id:wall.id,position:2,width:1.5,kind:'door',style:'double'});
    const result=editOpening(graph,'double',[5.25,2],1),door=result.openings[0];
    expect(door.width).toBe(2);expect(door.position-door.width/2).toBe(1.25);
    const boundary=previewBoundary(result,roomFaces(result));
    expect(boundary.architecture.openings[0].segment).toEqual([3.25,2,5.25,2]);
    expect(graph.openings[0].width).toBe(1.5);
  });
  it('constrains opening moves and endpoint resize against neighbouring openings',()=>{
    const graph=square(),wall=graph.walls[0];graph.openings=[{id:'one',wall_id:wall.id,position:1,width:1},{id:'two',wall_id:wall.id,position:3,width:1}];
    expect(editOpening(graph,'one',[6,2]).openings[0].position).toBe(2);
    const resized=editOpening(graph,'one',[6,2],1).openings[0];
    expect(resized.position+resized.width/2).toBe(2.5);
    expect(resized.position-resized.width/2).toBe(.5);
  });
  it('rotates door preview normals with the host wall without changing the swing side',()=>{
    const graph=square(),wall=graph.walls[0];graph.openings.push({id:'door',wall_id:wall.id,position:2,width:1,kind:'door',style:'single',swing:'inward'});
    const faces=roomFaces(graph),compiled={floorplan:graph,boundary:previewBoundary(graph,faces)};
    const prepared=prepareRoomTransform(graph,faces[0],faces);
    for(const angle of [90,180,-120]){
      const turned=transformRoom(prepared,{angle,pivot:[4,4]}),preview=previewBoundary(turned,roomFaces(turned),compiled);
      const normal=preview.architecture.openings[0].normal,r=angle*Math.PI/180;
      expect(normal[0]).toBeCloseTo(-Math.sin(r));expect(normal[1]).toBeCloseTo(Math.cos(r));
    }
  });
  it('rejects wall collapse, crossing and openings that no longer fit',()=>{
    const graph=square(),top=graph.walls[0];
    expect(()=>validateGesture(moveNodes(graph,{[top.end]:{x:2,y:2}}),graph)).toThrow(/0.05/);
    expect(()=>validateGesture(moveNodes(graph,{[top.end]:{x:1,y:7}}),graph)).toThrow(/cross|collapses/);
    graph.openings.push({id:'door',wall_id:top.id,position:2,width:3});
    expect(()=>validateGesture(moveNodes(graph,{[top.end]:{x:3,y:2}}),graph)).toThrow(/opening/);
  });
  it('deletes a room without deleting its neighbour or leaving orphaned openings',()=>{
    let graph=square();graph=addRoomPreset(graph,'square',[8,2],4,4);
    graph.openings.push({id:'door',wall_id:graph.walls[0].id,position:2,width:1});
    const result=removeRoom(graph,graph.spaces[0].id);
    expect(result.spaces).toHaveLength(1);expect(result.walls).toHaveLength(4);expect(result.openings).toEqual([]);
    expect(roomFaces(result)).toHaveLength(1);
    const cleared=removeRoom(result,result.spaces[0].id);
    expect(cleared.spaces).toEqual([]);expect(cleared.walls).toEqual([]);expect(cleared.nodes).toEqual([]);expect(roomFaces(cleared)).toHaveLength(0);
  });
  it('closes wall corners with join patches in previewBoundary',()=>{
    const graph=square(),faces=roomFaces(graph),boundary=previewBoundary(graph,faces);
    const totalSolids=boundary.architecture.walls.reduce((sum,w)=>sum+w.solids.length,0);
    expect(totalSolids).toBeGreaterThan(4);
  });
});
