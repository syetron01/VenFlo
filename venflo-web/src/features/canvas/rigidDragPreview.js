import Konva from 'konva';

// Clone the selected room once. During a rigid move only this group's native
// transform changes; topology, paths, labels and React are left at rest.
export function createRigidDragPreview(root,controls,room,faces,graph,scale){
  const architecture=root?.findOne?.('.venue-architecture');
  if(!architecture?.getChildren)return null;
  const wallIds=new Set(room.walls.map(w=>w.id)),shared=new Set(faces.filter(f=>f.id!==room.id).flatMap(f=>f.walls.map(w=>w.id)));
  const names=new Set([`room-${room.id}`,`room-label-${room.id}`,...[...wallIds].map(id=>`wall-${id}`),...graph.openings.filter(o=>wallIds.has(o.wall_id)).map(o=>`opening-${o.id}`)]);
  const group=new Konva.Group({listening:false,name:'venue-edit-controls'}),drawing=new Konva.Group({scaleX:scale,scaleY:scale,listening:false});
  group.add(drawing);const hidden=[],labels=[];
  const zoom=architecture.getAbsoluteScale().x/scale;
  const guideGroup=new Konva.Group({listening:false,name:'venue-edit-controls'});
  const guides=[0,1].map(()=>new Konva.Line({stroke:'#3366D7',strokeWidth:1/zoom,dash:[5/zoom,5/zoom],listening:false,visible:false}));
  guides.forEach(line=>guideGroup.add(line));
  for(const node of architecture.getChildren()){
    const name=node.name();if(!names.has(name))continue;
    const clone=node.clone({listening:false,draggable:false});drawing.add(clone);
    if(name===`room-label-${room.id}`)labels.push(clone);
    const sharedWall=[...shared].some(id=>name===`wall-${id}`||graph.openings.some(o=>o.wall_id===id&&name===`opening-${o.id}`));
    if(!sharedWall){hidden.push([node,node.opacity()]);node.opacity(0);}
  }
  if(controls){group.add(controls.clone({listening:false,opacity:1}));hidden.push([controls,controls.opacity()]);controls.opacity(0);}
  let cached=false;
  if(!architecture.isCached()){
    const bounds=architecture.getClientRect({skipTransform:true}),longest=Math.max(bounds.width,bounds.height);
    const pixelRatio=Math.min(architecture.getAbsoluteScale().x*Math.min(globalThis.devicePixelRatio||1,2),2048/longest);
    if(longest>0&&pixelRatio>0){architecture.cache({...bounds,pixelRatio,offset:1});cached=true;}
  }
  root.add(group);root.add(guideGroup);group.moveToTop();
  return {
    update({dx=0,dy=0,angle=0,pivot=[0,0],guides:lines=[]}){
      group.setAttrs({x:(pivot[0]+dx)*scale,y:(pivot[1]+dy)*scale,offsetX:pivot[0]*scale,offsetY:pivot[1]*scale,rotation:angle});
      guides.forEach((line,index)=>{const g=lines[index];line.visible(Boolean(g));if(g)line.points(g.axis==='x'?[g.value*scale,-500*scale,g.value*scale,500*scale]:[-500*scale,g.value*scale,500*scale,g.value*scale]);});
      labels.forEach(label=>label.rotation(-angle));group.getLayer()?.batchDraw();
    },
    destroy(){if(cached)architecture.clearCache();hidden.forEach(([node,opacity])=>node.opacity(opacity));group.destroy();guideGroup.destroy();root.getLayer()?.batchDraw();},
  };
}
