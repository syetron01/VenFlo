import { expect,it } from 'vitest';
import { snapCornerNode,constrainCorner,assertWallLocks } from './structuralSnapping';
import { splitWall,joinWall } from './floorplanTools';

const graph=()=>({nodes:[{id:'a',x:0,y:0},{id:'b',x:4,y:3},{id:'c',x:8,y:0}],walls:[{id:'ab',start:'a',end:'b'},{id:'bc',start:'b',end:'c'}],openings:[]});
const location=result=>Object.values(result.changes).map(n=>[n.x,n.y])[0];
const polar=angle=>[5*Math.cos(angle*Math.PI/180),5*Math.sin(angle*Math.PI/180)];

it('acquires a 45 degree direction near the target and releases after the hysteresis band',()=>{
  const g=graph();g.walls.pop();g.nodes.pop();
  const acquired=snapCornerNode(g,'b',polar(47),{tolerance:.001});
  expect(location(acquired)[0]).toBeCloseTo(location(acquired)[1],4);
  const retained=snapCornerNode(g,'b',polar(49),{tolerance:.001,state:acquired.state});
  expect(retained.state.angle).toBe(acquired.state.angle);
  const released=snapCornerNode(g,'b',polar(51),{tolerance:.001,state:retained.state});
  expect(released.state.angle).toBeUndefined();expect(location(released)[0]).not.toBeCloseTo(location(released)[1],1);
});
it('prioritizes independent coordinate alignment and keeps axis magnets until release',()=>{
  const g=graph();g.nodes.push({id:'d',x:6,y:5});
  const acquired=snapCornerNode(g,'b',[6.07,3.08],{tolerance:.1});
  expect(location(acquired)).toEqual([6,3.08]);
  const retained=snapCornerNode(g,'b',[6.14,3.2],{tolerance:.1,state:acquired.state});expect(location(retained)[0]).toBe(6);
  const released=snapCornerNode(g,'b',[6.2,3.2],{tolerance:.1,state:retained.state});expect(location(released)[0]).not.toBe(6);
  const both=snapCornerNode(g,'b',[6.06,5.06],{tolerance:.1});expect(location(both)).toEqual([6,5]);expect(both.guides).toHaveLength(2);
});
it('makes a middle corner collinear while allowing a deliberate kink with Alt',()=>{
  const g=graph();const snapped=snapCornerNode(g,'b',[4,.07],{tolerance:.01});
  expect(location(snapped)).toEqual([4,0]);expect(snapped.label).toBe('180°');
  expect(location(snapCornerNode(g,'b',[4,.07],{free:true}))).toEqual([4,.07]);
});
it('supports optional 15 degree angle increments',()=>{
  const g=graph();g.walls.pop();g.nodes.pop();const snap=snapCornerNode(g,'b',polar(31),{increment:15,tolerance:.001});
  expect(Math.atan2(...location(snap).toReversed())*180/Math.PI).toBeCloseTo(30,2);
});
it('combines coordinate alignment with a 135 degree corner instead of latching a redundant horizontal ray',()=>{
  const g={nodes:[{id:'a',x:2,y:2},{id:'b',x:18,y:2},{id:'c',x:18,y:12}],walls:[{id:'ab',start:'a',end:'b'},{id:'bc',start:'b',end:'c'}]};
  const snap=snapCornerNode(g,'b',[8.1143,2.2],{tolerance:.23,state:{axes:{y:2},angle:'ray-a-0'}});
  expect(location(snap)).toEqual([8,2]);expect(snap.label).toBe('135°');
});
it('locks length on a circle and position on an infinite line, including Alt drags',()=>{
  const g=graph();g.walls.pop();g.walls[0]={...g.walls[0],length_locked:true,locked_length:5};
  const p=location(snapCornerNode(g,'b',[6,2],{free:true}));expect(Math.hypot(...p)).toBeCloseTo(5,3);
  g.walls[0]={...g.walls[0],length_locked:false,position_locked:true,locked_line:[[0,0],[4,3]]};
  expect(constrainCorner(g,'b',[8,3])).toEqual([6.56,4.92]);
  g.nodes[1]={id:'b',x:8,y:6};expect(()=>assertWallLocks(g)).not.toThrow();
  g.nodes[1].y=7;expect(()=>assertWallLocks(g)).toThrow(/position/);
});
it('holds the shared corner when two locked lengths leave no continuous movement',()=>{
  const g=graph();g.walls=g.walls.map(w=>({...w,length_locked:true,locked_length:5}));
  expect(constrainCorner(g,'b',[5,4])).toEqual([4,3]);
  g.nodes[1].x=5;expect(()=>assertWallLocks(g)).toThrow(/length/);
});
it('requires unlocking before splitting a length or merging constrained walls',()=>{
  const g=graph();g.walls[0].length_locked=true;expect(()=>splitWall(g,'ab')).toThrow(/Unlock/);
  g.nodes[1].y=0;g.walls.forEach(w=>Object.assign(w,{thickness:.2,kind:'fixed',state:'deployed',alignment:'center'}));
  expect(()=>joinWall(g,'ab')).toThrow(/Unlock/);
});
