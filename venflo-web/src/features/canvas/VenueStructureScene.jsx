import { useEffect, useMemo, useRef, useState } from 'react';
import { Group, Line, Circle, Path, Text, Image as CanvasImage } from 'react-konva';
import ArchitectureVenue from './ArchitectureVenue';
import { wallEnds, roomPresetPoints } from './floorplanTools';
import { CANVAS_SCALE } from './canvasScale';
import { roomFaces, ringBounds, cornerAngle, wallMove, prepareRoomTransform, transformRoom, snapRoomTranslation, editOpening, validateGesture, previewBoundary, applyNodeMove } from './floorplanInteraction';
import { snapCornerNode, assertWallLocks } from './structuralSnapping';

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

function Measurements({graph,faces,selection,zoom,live,angle}) {
  const k=1/(zoom/100),font=11*k,offset=30*k,tick=5*k;
  if(!graph.nodes.length)return null;
  const xs=graph.nodes.map(n=>n.x*SCALE),ys=graph.nodes.map(n=>n.y*SCALE),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
  const thickness=Math.max(...graph.walls.map(w=>w.thickness))*SCALE/2;
  const rail=(vertical,side)=>{
    const start=vertical?minY:minX,end=vertical?maxY:maxX,at=vertical?(side<0?minX-offset:maxX+offset):(side<0?minY-offset:maxY+offset);
    const positions=[start-thickness,start,end,end+thickness];
    return <Group key={`${vertical}-${side}`} listening={false}>
      <Line points={vertical?[at,positions[0],at,positions[3]]:[positions[0],at,positions[3],at]} stroke="#7D8797" strokeWidth={k}/>
      {positions.map((p,i)=><Line key={i} points={vertical?[at-tick,p,at+tick,p]:[p,at-tick,p,at+tick]} stroke="#7D8797" strokeWidth={k}/>)}
      {[0,1,2].map(i=>{const center=(positions[i]+positions[i+1])/2,text=`${((positions[i+1]-positions[i])/SCALE).toFixed(2)} m`;
        if(i!==1&&thickness<font*3)return null;
        return <Text key={i} x={vertical?at-font*1.6:center-55*k} y={vertical?center+55*k:at-font*1.6} width={110*k} rotation={vertical?-90:0} text={text} align="center" fontSize={font} fill="#536276"/>;
      })}
    </Group>;
  };
  const room=selection?.kind==='space'?faces.find(f=>f.id===selection.id):live&&selection?.kind==='node'?faces.find(f=>f.nodeIds.includes(selection.id)):null;
  const reshaping=live==='corner'||live==='edge';
  const selectedWalls=selection?.kind==='wall'?graph.walls.filter(w=>w.id===selection.id):reshaping?room?.walls||[]:[];
  return <Group listening={false}>
    {[-1,1].flatMap(side=>[rail(false,side),rail(true,side)])}
    <Group name="venue-edit-controls">
    {selectedWalls.map(w=>{const[a,b]=wallEnds(graph,w),x=(a.x+b.x)/2*SCALE,y=(a.y+b.y)/2*SCALE;
      return <Text key={w.id} x={x-45*k} y={y-22*k} width={90*k} align="center" text={`${Math.hypot(b.x-a.x,b.y-a.y).toFixed(2)} m`} fontSize={font} fontStyle="bold" fill="#284BA2"/>;
    })}
    {reshaping&&room?.ring.map((p,i)=><Text key={i} x={p[0]*SCALE+12*k} y={p[1]*SCALE+12*k} text={`${cornerAngle(room.ring,i).toFixed(1)}°`} fontSize={font} fill="#284BA2"/>)}
    {angle!==undefined&&room&&(()=>{const b=ringBounds(room.ring);return <Text x={(b.x+b.w/2)*SCALE-45*k} y={(b.y+b.h/2)*SCALE+26*k} width={90*k} text={`${angle.toFixed(1)}°`} align="center" fontSize={font} fontStyle="bold" fill={BLUE}/>;})()}
    </Group>
    {graph.dimensions.map((d,i)=><Group key={`dimension-${i}`}><Line points={[...d.start,...d.end].map(n=>n*SCALE)} stroke="#8693A5" strokeWidth={k}/><Text x={(d.start[0]+d.end[0])/2*SCALE-60*k} y={(d.start[1]+d.end[1])/2*SCALE-18*k} width={120*k} text={d.text} align="center" fontSize={font} fill="#637285"/></Group>)}
  </Group>;
}

export default function VenueStructureScene({graph,compiled,draft,selection,onSelect,onCommit,onError,onMeasure,tool,editable=true,handActive,labels,dimensions,underlay,image,opacity,cursorLine,points,cursor,zoom=100,preset,placement}) {
  const [live,setLive]=useState(null),[checking,setChecking]=useState(false);
  const gesture=useRef(null),press=useRef(null),frame=useRef(null),queued=useRef(null),mounted=useRef(true);
  const baseFaces=useMemo(()=>graph?roomFaces(graph):[],[graph]);
  const shown=live?.graph||graph;
  const faces=useMemo(()=>shown?roomFaces(shown):[],[shown]);
  const unsynced=useMemo(()=>graph&&compiled&&JSON.stringify(graph)!==JSON.stringify(compiled.floorplan),[graph,compiled]);
  const localBoundary=useMemo(()=>shown&&(live||unsynced)?previewBoundary(shown,faces,compiled):null,[shown,faces,compiled,live,unsynced]);
  const boundary=localBoundary||compiled?.boundary;
  const readonly=!editable||tool!=='select'||handActive||checking;
  const radius=9/(zoom/100),stroke=1.5/(zoom/100);
  const room=selection?.kind==='space'?faces.find(f=>f.id===selection.id):null;
  useEffect(()=>{const space=boundary?.architecture?.spaces.find(s=>s.id===selection?.id);if(space)onMeasure?.({area:space.area,approx:Boolean(localBoundary)});},[boundary,selection,localBoundary,onMeasure]);
  const selectedWall=selection?.kind==='wall'?shown?.walls.find(w=>w.id===selection.id):null;
  const selectedNodes=new Set(selection?.kind==='node'?[selection.id]:selectedWall?[selectedWall.start,selectedWall.end]:room?[...room.nodeIds,...room.holes.flatMap(h=>h.nodeIds)]:[]);
  const reset=()=>{
    if(frame.current!==null)cancelAnimationFrame(frame.current);frame.current=null;queued.current=null;
    const g=gesture.current;gesture.current=null;press.current=null;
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
  const select=(kind,id)=>e=>{if(readonly)return;stop(e);onSelect({kind,id});};
  const inspectOpening=id=>e=>{if(handActive||checking||tool!=='select')return;stop(e);onSelect({kind:'opening',id});};
  const begin=(kind,id,extra={})=>e=>{
    stop(e);if(readonly)return;
    const down=press.current?.kind===kind&&press.current.id===id?press.current:null;
    const p=down?.point||world(e),f=baseFaces.find(f=>f.id===id);
    gesture.current={kind,id,...extra,base:graph,start:p,target:e.target,originalPosition:down?.position||e.target.position(),faces:baseFaces};
    if(kind==='room'||kind==='rotate'){
      const bounds=ringBounds(f.ring);gesture.current.prepared=prepareRoomTransform(graph,f,baseFaces);gesture.current.pivot=[bounds.x+bounds.w/2,bounds.y+bounds.h/2];
    }
    const context=selection?.kind==='space'&&baseFaces.find(face=>face.id===selection.id);
    if(context&&(kind==='corner'&&context.nodeIds.includes(id)||kind==='edge'&&context.walls.some(w=>w.id===id)))onSelect(selection);
    else onSelect({kind:kind==='room'||kind==='rotate'?'space':kind==='corner'?'node':kind==='edge'?'wall':'opening',id});
  };
  const calculate=e=>{
    const g=gesture.current;if(!g)return null;
    const p=world(e),delta=[p[0]-g.start[0],p[1]-g.start[1]],tolerance=8/(SCALE*zoom/100),free=e.evt?.altKey;
    let next,angle,snapLabel,snapPoint,guides=[];
    if(g.kind==='corner'){
      const snap=snapCornerNode(g.base,g.id,p,{tolerance,free,increment:e.evt?.shiftKey?15:45,state:g.snap||{}});
      g.snap=snap.state;guides=snap.guides;snapLabel=snap.label;
      snapPoint=snap.changes[g.id];next=applyNodeMove(g.base,snap.changes,compiled);
    }
    else if(g.kind==='edge')next=applyNodeMove(g.base,wallMove(g.base,g.base.walls.find(w=>w.id===g.id),delta,{tolerance,free}),compiled);
    else if(g.kind==='room'){
      const snap=snapRoomTranslation(g.prepared.graph,g.prepared.nodeIds,delta,tolerance,free);guides=snap.guides;next=transformRoom(g.prepared,snap);
    }else if(g.kind==='rotate'){
      const pivot=g.pivot;
      angle=(Math.atan2(p[1]-pivot[1],p[0]-pivot[0])-Math.atan2(g.start[1]-pivot[1],g.start[0]-pivot[0]))*180/Math.PI;
      angle=(angle+540)%360-180;
      const snapped=Math.round(angle/15)*15;if(!free&&(e.evt?.shiftKey||Math.abs(snapped-angle)<3))angle=snapped;
      next=transformRoom(g.prepared,{angle,pivot});
    }else next=editOpening(g.base,g.id,p,g.endpoint??null);
    assertWallLocks(next);
    return {graph:next,kind:g.kind,angle,guides,snapLabel,snapPoint};
  };
  const move=e=>{
    stop(e);if(!gesture.current)return;
    queued.current=e;
    if(['room','edge'].includes(gesture.current.kind))e.target.position(gesture.current.originalPosition);
    if(frame.current===null)frame.current=requestAnimationFrame(()=>{
      frame.current=null;if(!mounted.current||!gesture.current)return;
      try{setLive(calculate(queued.current));}catch(error){setLive(null);onError?.(error.message||String(error));}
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
      validateGesture(next.graph,g.base,{rigid:g.kind==='room'||g.kind==='rotate'});setLive(next);setChecking(true);
      await onCommit(next.graph);
    }catch(error){onError?.(error.message||String(error));}
    finally{gesture.current=null;press.current=null;e.target.position(g.originalPosition);if(mounted.current){setChecking(false);setLive(null);}}
  };
  const drag=(kind,id,extra)=>{
    const record=e=>{stop(e);if(!readonly)press.current={kind,id,point:world(e),position:(e.currentTarget||e.target).position()};};
    return {onMouseDown:record,onTouchStart:record,onDragStart:begin(kind,id,extra),onDragMove:move,onDragEnd:end};
  };
  const hover=cursor=>({onMouseEnter:e=>{if(!readonly)e.target.getStage().container().style.cursor=cursor;},onMouseLeave:e=>{e.target.getStage().container().style.cursor='';}});
  const spaceHandlers=space=>readonly?{}:{draggable:true,...drag('room',space.id),...hover('move')};
  const opening=selection?.kind==='opening'?shown?.openings.find(o=>o.id===selection.id):null;
  const validPreset=preset&&Number.isFinite(preset.width)&&Number.isFinite(preset.height)&&preset.width>=1&&preset.height>=1&&preset.width<=500&&preset.height<=500;
  return <Group>
    {underlay&&image&&shown?.reference&&<CanvasImage image={image} x={shown.reference.x*SCALE} y={shown.reference.y*SCALE} width={shown.reference.width*SCALE} height={shown.reference.height*SCALE} rotation={shown.reference.rotation} opacity={opacity} listening={false}/>}
    {boundary&&<Group opacity={underlay?.6:1}><ArchitectureVenue boundary={boundary} width={draft.width} height={draft.height} scale={SCALE} labels={labels} dimensions={false} onSelect={!readonly?onSelect:undefined} spaceHandlers={spaceHandlers} inertLabels preview={Boolean(localBoundary)}/></Group>}
    <Group name="venue-edit-controls">
    {room&&<Line points={room.ring.flatMap(p=>p.map(n=>n*SCALE))} closed stroke={BLUE} strokeWidth={stroke} listening={false}/>}
    {!readonly&&shown?.walls.map(w=>{const[a,b]=wallEnds(shown,w);return <Line key={w.id} points={[a.x*SCALE,a.y*SCALE,b.x*SCALE,b.y*SCALE]} stroke={selectedWall?.id===w.id?BLUE:'transparent'} strokeWidth={stroke} hitStrokeWidth={12/(zoom/100)} onClick={select('wall',w.id)} onTap={select('wall',w.id)} draggable {...drag('edge',w.id)} {...hover('move')}/>;})}
    {shown?.features.map(f=><Line key={f.id} points={f.points.flatMap(p=>p.map(n=>n*SCALE))} closed fill="rgba(255,255,255,0.001)" stroke={selection?.kind==='feature'&&selection.id===f.id?BLUE:'transparent'} strokeWidth={stroke} listening={!readonly} draggable={!readonly} onClick={select('feature',f.id)} onDragEnd={e=>{stop(e);const dx=e.target.x()/SCALE,dy=e.target.y()/SCALE;e.target.position({x:0,y:0});onCommit({...graph,features:graph.features.map(item=>item.id===f.id?{...item,points:item.points.map(([x,y])=>[x+dx,y+dy])}:item)});}}/>)}
    {!handActive&&tool==='select'&&!checking&&shown?.openings.map(o=>{const w=shown.walls.find(w=>w.id===o.wall_id),[a,b]=wallEnds(shown,w),l=Math.hypot(b.x-a.x,b.y-a.y),ux=(b.x-a.x)/l,uy=(b.y-a.y)/l;
      return <Line key={o.id} name={`opening-hit-${o.id}`} points={[(a.x+ux*(o.position-o.width/2))*SCALE,(a.y+uy*(o.position-o.width/2))*SCALE,(a.x+ux*(o.position+o.width/2))*SCALE,(a.y+uy*(o.position+o.width/2))*SCALE]} stroke={opening?.id===o.id?BLUE:'transparent'} strokeWidth={stroke} hitStrokeWidth={16/(zoom/100)} onClick={inspectOpening(o.id)} onTap={inspectOpening(o.id)} draggable={!readonly} {...(!readonly?drag('opening',o.id):{})} {...hover('move')}/>;
    })}
    {!readonly&&shown?.nodes.filter(n=>selectedNodes.has(n.id)).map(n=><DirectionHandle key={n.id} name={`corner-${n.id}`} x={n.x*SCALE} y={n.y*SCALE} radius={radius} onClick={room?e=>{stop(e);}:select('node',n.id)} {...drag('corner',n.id)} {...hover('move')}/>)}
    {!readonly&&shown?.walls.filter(w=>selectedWall?.id===w.id||room?.walls.some(edge=>edge.id===w.id)).map(w=>{const[a,b]=wallEnds(shown,w),l=Math.hypot(b.x-a.x,b.y-a.y),normal=[-(b.y-a.y)/l,(b.x-a.x)/l];
      return <DirectionHandle key={`edge-${w.id}`} name={`edge-${w.id}`} x={(a.x+b.x)/2*SCALE} y={(a.y+b.y)/2*SCALE} radius={radius} normal={normal} {...drag('edge',w.id)} {...hover(Math.abs(normal[0])>.7?'ew-resize':'ns-resize')}/>;
    })}
    {!readonly&&room&&(()=>{const b=ringBounds(room.ring),x=(b.x+b.w/2)*SCALE,y=(b.y+b.h)*SCALE+54/(zoom/100);return <Group>
      <Line points={[x,(b.y+b.h/2)*SCALE,x,y]} stroke={BLUE} strokeWidth={stroke*.7} dash={[4/(zoom/100),4/(zoom/100)]} listening={false}/>
      <DirectionHandle name={`rotate-${room.id}`} x={x} y={y} radius={radius*1.2} rotation {...drag('rotate',room.id)} {...hover('grab')}/>
    </Group>;})()}
    {!readonly&&opening&&(()=>{const w=shown.walls.find(w=>w.id===opening.wall_id),[a,b]=wallEnds(shown,w),l=Math.hypot(b.x-a.x,b.y-a.y),u=[(b.x-a.x)/l,(b.y-a.y)/l];
      return <Group>{[-1,1].map((sign,i)=><DirectionHandle key={`${opening.id}-${i}`} name={`opening-${opening.id}-${i}`} x={(a.x+u[0]*(opening.position+sign*opening.width/2))*SCALE} y={(a.y+u[1]*(opening.position+sign*opening.width/2))*SCALE} radius={radius} normal={u} {...drag('opening',opening.id,{endpoint:i})} {...hover(Math.abs(u[0])>.7?'ew-resize':'ns-resize')}/>)}
        <Text x={(a.x+u[0]*opening.position)*SCALE+15/(zoom/100)} y={(a.y+u[1]*opening.position)*SCALE-22/(zoom/100)} text={`${opening.width.toFixed(2)} m`} fontSize={12/(zoom/100)} fontStyle="bold" fill={BLUE} listening={false}/>
        {dimensions&&[opening.position-opening.width/2,l-opening.position-opening.width/2].map((distance,i)=><Text key={i} x={(a.x+u[0]*(i?(opening.position+opening.width/2+l)/2:(opening.position-opening.width/2)/2))*SCALE+12/(zoom/100)} y={(a.y+u[1]*(i?(opening.position+opening.width/2+l)/2:(opening.position-opening.width/2)/2))*SCALE} text={`${distance.toFixed(2)} m`} fontSize={10/(zoom/100)} fill="#536276" listening={false}/>)}
      </Group>;
    })()}
    </Group>
    {dimensions&&shown&&<Measurements graph={shown} faces={faces} selection={selection} zoom={zoom} live={live?.kind} angle={live?.angle}/>}
    <Group name="venue-edit-controls">
    {live?.guides?.map((g,i)=><Line key={`${g.axis}-${i}`} points={g.points?g.points.flatMap(p=>p.map(n=>n*SCALE)):g.axis==='x'?[g.value*SCALE,-500*SCALE,g.value*SCALE,500*SCALE]:[-500*SCALE,g.value*SCALE,500*SCALE,g.value*SCALE]} stroke={BLUE} strokeWidth={stroke*.65} dash={[5/(zoom/100),5/(zoom/100)]} listening={false}/>)}
    {live?.snapLabel&&live.snapPoint&&<Text x={live.snapPoint.x*SCALE+16/(zoom/100)} y={live.snapPoint.y*SCALE-24/(zoom/100)} text={live.snapLabel} fontSize={12/(zoom/100)} fontStyle="bold" fill={BLUE} listening={false}/>}
    {points.length>0&&<Line ref={cursorLine} points={[...points,...(cursor.current?[cursor.current]:[])].flatMap(p=>p.map(n=>n*SCALE))} stroke={BLUE} strokeWidth={stroke} dash={[6,4]} listening={false}/>}
    {tool.startsWith('room-')&&placement&&validPreset&&<Line points={roomPresetPoints(tool.slice(5),placement[0],placement[1],preset.width,preset.height).flatMap(p=>p.map(n=>n*SCALE))} closed fill="rgba(51,102,215,.06)" stroke={BLUE} strokeWidth={stroke} dash={[6,4]} listening={false}/>}
    </Group>
  </Group>;
}
