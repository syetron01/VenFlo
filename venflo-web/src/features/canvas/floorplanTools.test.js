import { expect, it } from 'vitest';
import { addWall,splitWall,joinWall,snapPoint,transformPlan,removeEntity,addRoomPreset,moveNodes } from './floorplanTools';
const graph=()=>({nodes:[{id:'a',x:0,y:0},{id:'b',x:10,y:0}],walls:[{id:'wall',start:'a',end:'b',thickness:.2,kind:'fixed',state:'deployed'}],openings:[{id:'door',wall_id:'wall',position:7,width:1.2,hinge:'left'}],spaces:[{id:'room',seed:[5,3]}],features:[],groups:[],dimensions:[]});
it('splits and joins without changing the physical opening position',()=>{
  const split=splitWall(graph(),'wall',4);expect(split.walls).toHaveLength(2);
  expect(split.openings[0].position).toBe(3);
  const joined=joinWall(split,'wall');expect(joined.walls).toHaveLength(1);expect(joined.openings[0].position).toBe(7);
});
it('rejects splitting through a doorway without changing the graph',()=>{
  const g=graph();expect(()=>splitWall(g,'wall',7)).toThrow(/opening/);expect(g.walls).toHaveLength(1);
});
it('reuses shared endpoints and snaps to nodes, midpoints, grid and orthogonal aid',()=>{
  const g=addWall(graph(),[10,0],[10,8]);expect(g.nodes).toHaveLength(3);expect(g.walls[1].start).toBe('b');
  expect(snapPoint(g,[9.97,.02])).toEqual([10,0]);expect(snapPoint(g,[5.03,.02])).toEqual([5,0]);
  expect(snapPoint(g,[8.2,3.5],{origin:[2,1],orthogonal:true})).toEqual([8.2,1]);
});
it('transforms room metadata and private underlay together',()=>{
  const g=graph();g.reference={x:0,y:0,rotation:0,width:10,height:8};
  const next=transformPlan(g,{dx:2,dy:1,angle:90});expect(next.nodes[1].x).toBeCloseTo(2);expect(next.nodes[1].y).toBeCloseTo(11);
  expect(next.spaces[0].seed[0]).toBeCloseTo(-1);expect(next.reference).toMatchObject({x:2,y:1,rotation:90});expect(g.nodes[1].x).toBe(10);
});
it('deleting a wall also removes its attached openings and remains reversible from the original',()=>{
  const g=graph(),next=removeEntity(g,{kind:'wall',id:'wall'});expect(next.openings).toHaveLength(0);expect(g.openings).toHaveLength(1);
});
it('adds room presets using the same shared graph and keeps opening positions attached after resizing',()=>{
  const g=addRoomPreset(graph(),'l',[10,0],6,4);expect(g.walls).toHaveLength(7);expect(g.walls[1].start).toBe('b');
  const moved=moveNodes(graph(),{b:{x:20,y:0}});expect(moved.openings[0].position).toBe(14);expect(moved.openings[0].width).toBe(1.2);
});
