import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Group, Line, Circle, Path, Text, Image as CanvasImage } from 'react-konva';
import ArchitectureVenue from './ArchitectureVenue';
import { wallEnds, roomPresetPoints, arcPoints, arcChain, interiorArcNodeSet, reshapeArc } from './floorplanTools';
import { CANVAS_SCALE } from './canvasScale';
import { roomFaces, ringBounds, cornerAngle, wallMove, prepareRoomTransform, transformRoom, snapRoomTranslation, editOpening, validateGesture, previewBoundary, applyNodeMove } from './floorplanInteraction';
import { snapCornerNode, assertWallLocks } from './structuralSnapping';
import {createRigidDragPreview} from './rigidDragPreview';
import { handleSharedStructureClick, handleSharedDblClick, resetSharedStructureClick } from './structureClickTracker';
import { Measurements, OpeningDimension, DimensionBadge } from './venueDimensionDrawing';

const SCALE=CANVAS_SCALE, BLUE='#3366D7';
const stop=e=>{e.cancelBubble=true;};
const world=e=>{const p=e.target.getStage().getRelativePointerPosition();return [p.x/SCALE,p.y/SCALE];};

function DirectionHandle({x,y,radius,normal,rotation=false,...events}) {
  const r=radius;
  const arrow=([dx,dy],key)=><Group key={key} listening={false}>
    <Line points={[dx*r*.15,dy*r*.15,dx*r*.8,dy*r*.8]} stroke={BLUE} strokeWidth={r*.16}/>
    <Line points={[(dx*.5-dy*.25)*r,(dy*.5+dx*.25)*r,dx*r*.8,dy*r*.8,(dx*.5+dy*.25)*r,(dy*.5-dx*.25)*r]} stroke={BLUE} strokeWidth={r*.16}/>
  </Group>;
  return <Group x={x} y={y} draggable {...events}>
    <Circle radius={r} fill="white" stroke={BLUE} strokeWidth={r*.14}/>
    {rotation?<Path data="M 5 -3 A 6 6 0 1 0 5 3 M 5 -7 L 5 -3 L 1 -3" scaleX={r/9} scaleY={r/9} stroke={BLUE} strokeWidth={1.5} listening={false}/>
      :(normal?[normal,normal.map(n=>-n)]:[[1,0],[-1,0],[0,1],[0,-1]]).map(arrow)}
  </Group>;
}

function VenueStructureScene({graph,compiled,draft,selection,hoverSelection,onSelect,onCommit,onRoomDragPreview,onError,onMeasure,onLive,tool,editable=true,handActive,labels,dimensions,underlay,image,opacity,cursorLine,points=[],cursor,zoom=100,preset,placement}) {
  const [live,setLive]=useState(null);
  const gesture=useRef(null),press=useRef(null),frame=useRef(null),queued=useRef(null),mounted=useRef(true),rootRef=useRef(null),controlsRef=useRef(null),validating=useRef(false);
  const baseFaces=useMemo(()=>graph?roomFaces(graph):[],[graph]);
  const shown=live?.graph||graph;
  const faces=useMemo(()=>{
    if(!shown)return [];
    if(live&&['corner','edge','opening'].includes(live.kind)){
      if(live.kind==='opening')return baseFaces;
      const nodes=new Map(shown.nodes.map(n=>[n.id,n])),walls=new Map(shown.walls.map(w=>[w.id,w]));
      const mapped=f=>({...f,ring:f.nodeIds.map(id=>{const n=nodes.get(id);return[n.x,n.y];}),walls:f.walls.map(w=>walls.get(w.id)||w),holes:f.holes?.map(mapped)||[]});
      return baseFaces.map(mapped);
    }
    return roomFaces(shown);
  },[shown,live,baseFaces]);
  const unsynced=useMemo(()=>graph&&compiled&&graph!==compiled.floorplan,[graph,compiled]);
  const localBoundary=useMemo(()=>shown&&(live||unsynced)?previewBoundary(shown,faces,compiled):null,[shown,faces,compiled,live,unsynced]);
  const boundary=localBoundary||compiled?.boundary;
  const readonly=!editable||tool!=='select'||handActive;
  const radius=9/(zoom/100),stroke=1.5/(zoom/100);
  const room=selection?.kind==='space'?faces.find(f=>f.id===selection.id):null;
  useEffect(()=>{const space=boundary?.architecture?.spaces.find(s=>s.id===selection?.id);if(space)onMeasure?.({area:space.area,approx:Boolean(localBoundary)});},[boundary,selection,localBoundary,onMeasure]);
  const selectedWall=selection?.kind==='wall'?shown?.walls.find(w=>w.id===selection.id):null;
  const selectedNodes=new Set(selection?.kind==='node'?[selection.id]:selectedWall?[selectedWall.start,selectedWall.end]:room?[...room.nodeIds,...room.holes.flatMap(h=>h.nodeIds)]:[]);
  const reset=()=>{
    if(frame.current!==null)cancelAnimationFrame(frame.current);frame.current=null;queued.current=null;
    const g=gesture.current;gesture.current=null;press.current=null;
    g?.native?.destroy();
    onRoomDragPreview?.(null);
    if(g?.target){g.target.stopDrag();g.target.position(g.originalPosition);}
    if(mounted.current)setLive(null);
  };
  useEffect(()=>{
    mounted.current=true;
    const cancel=e=>{if(e.type==='blur'||e.key==='Escape')reset();};
    window.addEventListener('keydown',cancel);window.addEventListener('blur',cancel);window.addEventListener('pointercancel',reset);
    return()=>{mounted.current=false;window.removeEventListener('keydown',cancel);window.removeEventListener('blur',cancel);window.removeEventListener('pointercancel',reset);reset();};
  },[]);
  useEffect(()=>{if(!editable||handActive||tool!=='select')reset();},[editable,handActive,tool]);
  const select=(kind,id)=>e=>{if(handActive||tool!=='select')return;stop(e);resetSharedStructureClick();onSelect({kind,id});};
  const dblSelect=(kind,id)=>e=>{if(handActive||tool!=='select')return;stop(e);handleSharedDblClick(kind,id,onSelect,e);};
  const handleStructureClick=(kind,id)=>e=>{stop(e);if(handActive||tool!=='select')return;if(editable){resetSharedStructureClick();onSelect({kind,id,dblClick:e?.evt?.detail===2});return;}handleSharedStructureClick(kind,id,onSelect,e);};
  const roomClickTracker = useRef({ id: null, count: 0, time: 0 });
  const handleFloorplanClick=id=>e=>{
    stop(e);if(handActive||tool!=='select')return;
    const now=Date.now(),tracker=roomClickTracker.current,detail=e.evt?.detail;
    if(detail===3){tracker.count=0;tracker.id=null;onSelect({kind:'space',id,tripleClick:true,dblClick:true});return;}
    if(tracker.id===id&&(now-tracker.time)<500){tracker.count+=1;tracker.time=now;}
    else{tracker.id=id;tracker.count=1;tracker.time=now;}
    if(tracker.count>=3){tracker.count=0;tracker.id=null;onSelect({kind:'space',id,tripleClick:true,dblClick:true});}
  };
  const inspectOpening=id=>e=>{if(handActive||tool!=='select')return;stop(e);onSelect({kind:'opening',id});};
  const begin=(kind,id,extra={})=>e=>{
    stop(e);if(readonly)return;
    const down=press.current?.kind===kind&&press.current.id===id?press.current:null;
    // A second topology edit must start from the normalized first result.
    // Database persistence is deferred and never holds this short guard.
    if(validating.current){e.target.stopDrag();if(down)e.target.position(down.position);return;}
    const p=down?.point||world(e),f=baseFaces.find(f=>f.id===id);
    gesture.current={kind,id,...extra,base:graph,start:p,target:e.target,originalPosition:down?.position||e.target.position(),faces:baseFaces};
    if(kind==='room'||kind==='rotate'){
      const bounds=ringBounds(f.ring);gesture.current.prepared=prepareRoomTransform(graph,f,baseFaces);gesture.current.pivot=[bounds.x+bounds.w/2,bounds.y+bounds.h/2];gesture.current.roomId=id;gesture.current.ring=f.ring;
      gesture.current.locked=graph.walls.filter(w=>f.walls.some(edge=>edge.id===w.id)&&w.position_locked).map(w=>({line:w.locked_line||wallEnds(graph,w).map(n=>[n.x,n.y]),points:wallEnds(graph,w).map(n=>[n.x,n.y])}));
    }
    const context=selection?.kind==='space'&&baseFaces.find(face=>face.id===selection.id);
    if(context&&(kind==='corner'&&context.nodeIds.includes(id)||kind==='edge'&&context.walls.some(w=>w.id===id)||kind==='arc'&&context.walls.some(w=>w.arc_id===id)))onSelect(selection);
    else onSelect({kind:kind==='room'||kind==='rotate'?'space':kind==='corner'?'node':kind==='edge'?'wall':kind==='arc'?'arc':'opening',id});
    if(kind==='room'||kind==='rotate'){
      e.target.position(gesture.current.originalPosition);
      gesture.current.native=createRigidDragPreview(rootRef.current,controlsRef.current,f,baseFaces,graph,SCALE);
    }
  };
  const calculate=(e,poseOnly=false)=>{
    const g=gesture.current;if(!g)return null;
    const p=world(e),delta=[p[0]-g.start[0],p[1]-g.start[1]],tolerance=8/(SCALE*zoom/100),free=e.evt?.altKey;
    let next,angle,snapLabel,snapPoint,guides=[],roomTransform=null;
    if(g.kind==='corner'){
      const snap=snapCornerNode(g.base,g.id,p,{tolerance,free,increment:e.evt?.shiftKey?15:45,state:g.snap||{}});
      g.snap=snap.state;guides=snap.guides;snapLabel=snap.label;
      snapPoint=snap.changes[g.id];next=applyNodeMove(g.base,snap.changes,compiled);
    }
    else if(g.kind==='edge')next=applyNodeMove(g.base,wallMove(g.base,g.base.walls.find(w=>w.id===g.id),delta,{tolerance,free}),compiled);
    else if(g.kind==='arc')next=reshapeArc(g.base,g.id,p);
    else if(g.kind==='room'){
      const snap=snapRoomTranslation(g.prepared.graph,g.prepared.nodeIds,delta,tolerance,free);guides=snap.guides;if(!poseOnly)next=transformRoom(g.prepared,snap);
      roomTransform={kind:'room',roomId:g.id,ring:g.ring,dx:snap.dx,dy:snap.dy,angle:0,pivot:g.pivot};
    }else if(g.kind==='rotate'){
      const pivot=g.pivot;
      angle=(Math.atan2(p[1]-pivot[1],p[0]-pivot[0])-Math.atan2(g.start[1]-pivot[1],g.start[0]-pivot[0]))*180/Math.PI;
      angle=(angle+540)%360-180;
      const snapped=Math.round(angle/15)*15;if(!free&&(e.evt?.shiftKey||Math.abs(snapped-angle)<3))angle=snapped;
      if(!poseOnly)next=transformRoom(g.prepared,{angle,pivot});
      roomTransform={kind:'rotate',roomId:g.id,ring:g.ring,dx:0,dy:0,angle,pivot};
    }else next=editOpening(g.base,g.id,p,g.endpoint??null);
    if(next)assertWallLocks(next);
    if(poseOnly&&roomTransform&&g.locked?.length){
      const {pivot,angle,dx,dy}=roomTransform,r=angle*Math.PI/180;
      for(const lock of g.locked){const[a,b]=lock.line,ux=b[0]-a[0],uy=b[1]-a[1],length=Math.hypot(ux,uy);
        for(const p of lock.points){const x=pivot[0]+(p[0]-pivot[0])*Math.cos(r)-(p[1]-pivot[1])*Math.sin(r)+dx,y=pivot[1]+(p[0]-pivot[0])*Math.sin(r)+(p[1]-pivot[1])*Math.cos(r)+dy;
          if(Math.abs(ux*(y-a[1])-uy*(x-a[0]))/length>.0003)throw Error('Unlock the wall position before moving or tilting it.');
        }
      }
    }
    return {graph:next,kind:g.kind,angle,guides,snapLabel,snapPoint,roomTransform};
  };
  const move=e=>{
    stop(e);if(!gesture.current)return;
    queued.current=e;
    if(['room','edge','opening','arc'].includes(gesture.current.kind))e.target.position(gesture.current.originalPosition);
    if(frame.current===null)frame.current=requestAnimationFrame(()=>{
      frame.current=null;if(!mounted.current||!gesture.current)return;
      try{
        const g=gesture.current;
        if(onLive && Date.now()-(g.lastLive||0)>=75){
          g.lastLive=Date.now();
          const next=calculate(queued.current);
          if(next?.graph)onLive({...compiled,boundary:{...compiled?.boundary,...previewBoundary(next.graph,roomFaces(next.graph),compiled)}});
        }
        if(g.native){const next=calculate(queued.current,true);g.native.update({...next.roomTransform,guides:next.guides});onRoomDragPreview?.(next.roomTransform);}
        else setLive(calculate(queued.current));
      }catch(error){setLive(null);onError?.(error.message||String(error));}
    });
  };
  const end=async e=>{
    stop(e);const g=gesture.current;if(!g)return;
    if(frame.current!==null)cancelAnimationFrame(frame.current);frame.current=null;
    const moved=Math.hypot(...world(e).map((n,i)=>n-g.start[i]))>1e-4;
    try{
      if(!moved)return;
      const next=calculate(e);
      gesture.current=null;press.current=null;e.target.position(g.originalPosition);
      validateGesture(next.graph,g.base,{rigid:g.kind==='room'||g.kind==='rotate'});g.native?.destroy();g.native=null;setLive(next);
      validating.current=true;
      await onCommit(next.graph,next.roomTransform);
    }catch(error){onError?.(error.message||String(error));}
    finally{validating.current=false;g.native?.destroy();onRoomDragPreview?.(null);e.target.position(g.originalPosition);if(!gesture.current||gesture.current===g){gesture.current=null;press.current=null;if(mounted.current)setLive(null);}}
  };
  const drag=(kind,id,extra)=>{
    const record=e=>{stop(e);if(!readonly)press.current={kind,id,point:world(e),position:(e.currentTarget||e.target).position()};};
    return {onMouseDown:record,onTouchStart:record,onDragStart:begin(kind,id,extra),onDragMove:move,onDragEnd:end};
  };
  const hover=(cursor,onEnter,onLeave)=>({
    onMouseEnter:e=>{if(!handActive&&tool==='select')e.target.getStage().container().style.cursor=cursor;onEnter?.(e);},
    onMouseLeave:e=>{e.target.getStage().container().style.cursor='';onLeave?.(e);},
  });
  const hitHover=(isSel,isExtHov,widen=true)=>hover(
    'move',
    e=>{
      if(isSel||isExtHov)return;
      e.target.stroke?.('rgba(51,102,215,0.55)');
      if(widen)e.target.strokeWidth?.(stroke*1.4);
      e.target.getLayer?.()?.batchDraw?.();
    },
    e=>{
      if(isSel||isExtHov)return;
      e.target.stroke?.('transparent');
      if(widen)e.target.strokeWidth?.(stroke);
      e.target.getLayer?.()?.batchDraw?.();
    },
  );
  const spaceHandlers=space=>{
    const isSel=room?.id===space.id;
    return {
      onClick:handleFloorplanClick(space.id),
      onTap:handleFloorplanClick(space.id),
      ...(!readonly&&isSel?{draggable:true,...drag('room',space.id),...hover('move')}:{}),
    };
  };
  const opening=selection?.kind==='opening'?shown?.openings.find(o=>o.id===selection.id):null;
  const validPreset=preset&&Number.isFinite(preset.width)&&Number.isFinite(preset.height)&&preset.width>=1&&preset.height>=1&&preset.width<=500&&preset.height<=500;
  return <Group ref={rootRef}>
    {underlay&&image&&shown?.reference&&<CanvasImage image={image} x={shown.reference.x*SCALE} y={shown.reference.y*SCALE} width={shown.reference.width*SCALE} height={shown.reference.height*SCALE} rotation={shown.reference.rotation} opacity={opacity} listening={false}/>}
    {boundary&&<Group opacity={underlay?.6:1}><ArchitectureVenue boundary={boundary} width={draft.width} height={draft.height} scale={SCALE} labels={labels} dimensions={false} onSelect={!handActive&&tool==='select'?onSelect:undefined} singleClickSelect={editable} spaceHandlers={spaceHandlers} inertLabels={false} preview={Boolean(localBoundary)}/></Group>}
    <Group name="venue-edit-controls" ref={controlsRef}>
    {room&&<Line points={room.ring.flatMap(p=>p.map(n=>n*SCALE))} closed stroke={BLUE} strokeWidth={stroke} listening={false}/>}
    {!handActive&&tool==='select'&&shown?.walls.map(w=>{const[a,b]=wallEnds(shown,w),kind=w.arc_id?'arc':'wall',targetId=w.arc_id||w.id,isSel=(selection?.kind==='arc'&&w.arc_id===selection.id)||selectedWall?.id===w.id,isHov=(hoverSelection?.kind==='arc'&&w.arc_id===hoverSelection.id)||(hoverSelection?.kind==='wall'&&hoverSelection.id===w.id);return <Line key={w.id} name={`wall-hit-${w.id}`} points={[a.x*SCALE,a.y*SCALE,b.x*SCALE,b.y*SCALE]} stroke={isSel?BLUE:isHov?'rgba(51,102,215,0.55)':'transparent'} strokeWidth={isHov&&!isSel?stroke*1.4:stroke} hitStrokeWidth={14/(zoom/100)} perfectDrawEnabled={false} onClick={handleStructureClick(kind,targetId)} onTap={handleStructureClick(kind,targetId)} onDblClick={dblSelect(kind,targetId)} onDblTap={dblSelect(kind,targetId)} draggable={!readonly&&isSel&&!w.arc_id} {...(!readonly&&isSel&&!w.arc_id?drag('edge',w.id):{})} {...hitHover(isSel,isHov,true)}/>;})}
    {shown?.features.map(f=>{const isSel=selection?.kind==='feature'&&selection.id===f.id,isHov=hoverSelection?.kind==='feature'&&hoverSelection.id===f.id;return <Line key={f.id} name={`feature-hit-${f.id}`} points={f.points.flatMap(p=>p.map(n=>n*SCALE))} closed fill="rgba(255,255,255,0.001)" stroke={isSel?BLUE:isHov?'rgba(51,102,215,0.55)':'transparent'} strokeWidth={stroke} perfectDrawEnabled={false} listening={!handActive&&tool==='select'} draggable={!readonly&&isSel} onClick={handleStructureClick('feature',f.id)} onTap={handleStructureClick('feature',f.id)} onDblClick={dblSelect('feature',f.id)} onDblTap={dblSelect('feature',f.id)} {...hitHover(isSel,isHov,false)} onDragEnd={e=>{stop(e);const dx=e.target.x()/SCALE,dy=e.target.y()/SCALE;e.target.position({x:0,y:0});onCommit({...graph,features:graph.features.map(item=>item.id===f.id?{...item,points:item.points.map(([x,y])=>[x+dx,y+dy])}:item)});}}/>;})}
    {!handActive&&tool==='select'&&shown?.openings.map(o=>{const w=shown.walls.find(w=>w.id===o.wall_id),[a,b]=wallEnds(shown,w),l=Math.hypot(b.x-a.x,b.y-a.y),ux=(b.x-a.x)/l,uy=(b.y-a.y)/l,isSel=opening?.id===o.id,isHov=hoverSelection?.kind==='opening'&&hoverSelection.id===o.id;
      return <Line key={o.id} name={`opening-hit-${o.id}`} points={[(a.x+ux*(o.position-o.width/2))*SCALE,(a.y+uy*(o.position-o.width/2))*SCALE,(a.x+ux*(o.position+o.width/2))*SCALE,(a.y+uy*(o.position+o.width/2))*SCALE]} stroke={isSel?BLUE:isHov?'rgba(51,102,215,0.55)':'transparent'} strokeWidth={isHov&&!isSel?stroke*1.4:stroke} hitStrokeWidth={24/(zoom/100)} perfectDrawEnabled={false} onClick={handleStructureClick('opening',o.id)} onTap={handleStructureClick('opening',o.id)} onDblClick={dblSelect('opening',o.id)} onDblTap={dblSelect('opening',o.id)} draggable={!readonly&&isSel} {...(!readonly&&isSel?drag('opening',o.id,{endpoint:null}):{})} {...hitHover(isSel,isHov,true)}/>;
    })}
    {!handActive&&tool==='select'&&(()=>{const skipArc=interiorArcNodeSet(shown);return shown?.nodes.filter(n=>selectedNodes.has(n.id)&&!skipArc.has(n.id)).map(n=><DirectionHandle key={n.id} name={`corner-${n.id}`} x={n.x*SCALE} y={n.y*SCALE} radius={radius} onClick={room?e=>{stop(e);}:select('node',n.id)} {...drag('corner',n.id)} {...hover('move')}/>);})()}
    {!handActive&&tool==='select'&&shown?.walls.filter(w=>!w.arc_id&&(selectedWall?.id===w.id||room?.walls.some(edge=>edge.id===w.id))).map(w=>{const[a,b]=wallEnds(shown,w),l=Math.hypot(b.x-a.x,b.y-a.y),normal=[-(b.y-a.y)/l,(b.x-a.x)/l];
      return <DirectionHandle key={`edge-${w.id}`} name={`edge-${w.id}`} x={(a.x+b.x)/2*SCALE} y={(a.y+b.y)/2*SCALE} radius={radius} normal={normal} {...drag('edge',w.id)} {...hover(Math.abs(normal[0])>.7?'ew-resize':'ns-resize')}/>;
    })}
    {!handActive&&tool==='select'&&(()=>{const arcIds=selection?.kind==='arc'?[selection.id]:room?[...new Set(room.walls.map(w=>w.arc_id).filter(Boolean))]:[];return arcIds.map(arcId=>{const chain=arcChain(shown,arcId);if(!chain)return null;const a=chain.pts[0],b=chain.pts[chain.pts.length-1],mid=chain.pts[Math.floor(chain.pts.length/2)],cl=Math.hypot(b[0]-a[0],b[1]-a[1])||1,normal=[-(b[1]-a[1])/cl,(b[0]-a[0])/cl];return <DirectionHandle key={`arc-${arcId}`} name={`arc-${arcId}`} x={mid[0]*SCALE} y={mid[1]*SCALE} radius={radius} normal={normal} {...drag('arc',arcId)} {...hover(Math.abs(normal[0])>.7?'ew-resize':'ns-resize')}/>;});})()}
    {!handActive&&tool==='select'&&room&&(()=>{const b=ringBounds(room.ring),x=(b.x+b.w/2)*SCALE,y=(b.y+b.h)*SCALE+54/(zoom/100);return <Group>
      <Line points={[x,(b.y+b.h/2)*SCALE,x,y]} stroke={BLUE} strokeWidth={stroke*.7} dash={[4/(zoom/100),4/(zoom/100)]} listening={false}/>
      <DirectionHandle name={`rotate-${room.id}`} x={x} y={y} radius={radius*1.2} rotation {...drag('rotate',room.id)} {...hover('grab')}/>
    </Group>;})()}
    {!handActive&&tool==='select'&&opening&&(()=>{const w=shown.walls.find(w=>w.id===opening.wall_id),[a,b]=wallEnds(shown,w),l=Math.hypot(b.x-a.x,b.y-a.y),u=[(b.x-a.x)/l,(b.y-a.y)/l];
      const cx=(a.x+u[0]*opening.position)*SCALE,cy=(a.y+u[1]*opening.position)*SCALE;
      return <Group>
        {[-1,1].map((sign,i)=><DirectionHandle key={`${opening.id}-${i}`} name={`opening-${opening.id}-${i}`} x={(a.x+u[0]*(opening.position+sign*opening.width/2))*SCALE} y={(a.y+u[1]*(opening.position+sign*opening.width/2))*SCALE} radius={radius} normal={u} {...drag('opening',opening.id,{endpoint:i})} {...hover(Math.abs(u[0])>.7?'ew-resize':'ns-resize')}/>)}
        <DirectionHandle key={`${opening.id}-move`} name={`opening-${opening.id}-move`} x={cx} y={cy} radius={radius*1.15} normal={u} {...drag('opening',opening.id,{endpoint:null})} {...hover('move')}/>
        {dimensions&&<OpeningDimension opening={opening} shown={shown} faces={faces} k={1/(zoom/100)}/>}
      </Group>;
    })()}
    </Group>
    {dimensions&&shown&&<Measurements graph={shown} faces={faces} selection={selection} zoom={zoom} live={live?.kind} angle={live?.angle}/>}
    <Group name="venue-edit-controls">
    {live?.guides?.map((g,i)=><Line key={`${g.axis}-${i}`} points={g.points?g.points.flatMap(p=>p.map(n=>n*SCALE)):g.axis==='x'?[g.value*SCALE,-500*SCALE,g.value*SCALE,500*SCALE]:[-500*SCALE,g.value*SCALE,500*SCALE,g.value*SCALE]} stroke={BLUE} strokeWidth={stroke*.65} dash={[5/(zoom/100),5/(zoom/100)]} listening={false}/>)}
    {live?.snapLabel&&live.snapPoint&&<DimensionBadge x={live.snapPoint.x*SCALE+20/(zoom/100)} y={live.snapPoint.y*SCALE-20/(zoom/100)} text={live.snapLabel} fontSize={11/(zoom/100)} k={1/(zoom/100)} variant="accent"/>}
    {points.length>0&&<Line ref={cursorLine} points={(tool==='arc'&&points.length===2&&cursor.current?arcPoints(points[0],points[1],cursor.current):[...points,...(cursor.current?[cursor.current]:[])]).flatMap(p=>p.map(n=>n*SCALE))} stroke={BLUE} strokeWidth={stroke} dash={[6,4]} listening={false}/>}
    {tool.startsWith('room-')&&placement&&validPreset&&<Line points={roomPresetPoints(tool.slice(5),placement[0],placement[1],preset.width,preset.height).flatMap(p=>p.map(n=>n*SCALE))} closed fill="rgba(51,102,215,.06)" stroke={BLUE} strokeWidth={stroke} dash={[6,4]} listening={false}/>}
    </Group>
  </Group>;
}

export default memo(VenueStructureScene);
