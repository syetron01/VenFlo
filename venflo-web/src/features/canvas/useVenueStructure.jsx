import { useCallback,useEffect, useRef, useState } from 'react';
import { canvasApi } from '../../api/endpoints';
import VenueStructureScene from './VenueStructureScene';
import { sendProjectPreview } from '../../utils/projectLive';
import {Field,Toggle,Button,RoomIcon} from './VenueInspectorControls';
import { isTypingTarget } from './useCanvasViewport';
import { useMediaUrl } from '../planner/captureUi';
import { pointInMesh } from '../../utils/venueGeometry';
import { clone, uid, wallEnds, projectToWall, snapPoint, addWall, removeEntity, splitWall, joinWall, transformPlan, addRoomPreset, moveNodes } from './floorplanTools';
import { roomFaces, prepareRoomTransform, transformRoom, removeRoom, nudgeOpening } from './floorplanInteraction';
import { CANVAS_SCALE } from './canvasScale';
import { assertWallLocks } from './structuralSnapping';
import { getCachedVenueStructure, setCachedVenueStructure } from './editorCache';

const SCALE=CANVAS_SCALE;
const tools=[['select','Select'],['wall','Wall'],['door','Door'],['double-door','Double door'],['window','Window'],['passage','Passage'],['space','Room'],['column','Column'],['obstacle','Obstacle'],['stage','Stage'],['ramp','Ramp'],['dimension','Measure']];
const errorSelection=(graph,id)=>{
  if(!id||!graph)return null;
  for(const [kind,list] of Object.entries({node:'nodes',wall:'walls',opening:'openings',space:'spaces',feature:'features'})){
    if(graph[list]?.some(item=>item.id===id))return {kind,id};
  }
  return null;
};
// One editing controller for the existing Layout Editor canvas and Venue tab.
// Native Konva dragging and imperative previews do not compile per pointer frame.
export default function useVenueStructure({projectId,geometry,onSave,onReady,onRoomTransform,active,enabled=active,stageRef,viewRef,handActive,onSelect,onToolChange,previewRequest,autoSave=true,cacheEnabled=true,structuralOnly=false,initialUnderlay=false}) {
  const sequence=useRef(0),sourceRef=useRef(geometry),projectRef=useRef(projectId),dirtyRef=useRef(false),onSaveRef=useRef(onSave),onSelectRef=useRef(onSelect),onRoomTransformRef=useRef(onRoomTransform),saveQueue=useRef(Promise.resolve()),normalized=useRef('');
  onSaveRef.current=onSave;onSelectRef.current=onSelect;onRoomTransformRef.current=onRoomTransform;sourceRef.current=geometry;
  const previewRef=useRef(previewRequest||canvasApi.previewStructure);previewRef.current=previewRequest||canvasApi.previewStructure;
  const onReadyRef=useRef(onReady);onReadyRef.current=onReady;
  const cachedVenue = cacheEnabled?getCachedVenueStructure(projectId):null;
  const [draft,setDraft]=useState(()=>{
    if(geometry.floorplan)return {width:geometry.width,height:geometry.height,floorplan:clone(geometry.floorplan)};
    if(cachedVenue?.draft)return clone(cachedVenue.draft);
    return null;
  });
  const [compiled,setCompiled]=useState(()=>{
    if(geometry.boundary?.architecture)return geometry;
    if(cachedVenue?.compiled)return cachedVenue.compiled;
    return null;
  }),[error,setError]=useState(''),[pending,setPending]=useState(false);
  const [history,setHistory]=useState([]),[future,setFuture]=useState([]),[selection,setSelection]=useState(null),[tool,setTool]=useState('select'),[points,setPoints]=useState([]),[ortho,setOrtho]=useState(true);
  const cursor=useRef(null),cursorLine=useRef(null),compiledRef=useRef(compiled);compiledRef.current=compiled;
  const [labels,setLabels]=useState(true),[dimensions,setDimensions]=useState(true),[underlay,setUnderlay]=useState(initialUnderlay),[opacity,setOpacity]=useState(.35),[image,setImage]=useState(null);
  const [saving,setSaving]=useState(false),[dirty,setDirty]=useState(false),[planMove,setPlanMove]=useState({dx:0,dy:0,angle:0});
  const saveTimer=useRef(null),pendingSave=useRef(null);
  const leaving=useRef(null),released=useRef(null);leaving.current={draft,projectId,onSave};
  const [preset,setPreset]=useState({width:6,height:4});
  const areaRef=useRef(null);
  const [placement,setPlacement]=useState(null),placementFrame=useRef(null),gestureJob=useRef(null);
  const graph=draft?.floorplan;
  const sourceUrl=useMediaUrl(underlay?graph?.reference?.url:null);
  useEffect(()=>{if(!sourceUrl){setImage(null);return;}let current=true;const img=new window.Image();img.onload=()=>{if(current)setImage(img);};img.src=sourceUrl;return()=>{current=false;};},[sourceUrl]);
  useEffect(()=>{
    const changedProject=projectRef.current!==projectId;projectRef.current=projectId;
    if(changedProject){
      sequence.current++;
      const previous=pendingSave.current;
      if(previous){
        if(saveTimer.current!==null)clearTimeout(saveTimer.current);pendingSave.current=null;
        saveQueue.current=saveQueue.current.catch(()=>{}).then(()=>previous.onSave?.(previous.result));
        saveQueue.current.catch(()=>{});
      }
    }
    if(!changedProject&&(dirtyRef.current||geometry.boundary?.revision&&geometry.boundary.revision===compiledRef.current?.boundary?.revision))return;
    setDraft(geometry.floorplan?{width:geometry.width,height:geometry.height,floorplan:clone(geometry.floorplan)}:null);setCompiled(geometry.boundary?.architecture?geometry:null);
    setHistory([]);setFuture([]);setSelection(null);setPoints([]);setError('');dirtyRef.current=false;setDirty(false);normalized.current='';
  },[projectId,geometry]);
  useEffect(()=>{
    if(draft||!enabled)return;let current=true;setPending(true);
    previewRef.current(projectId,sourceRef.current).then(result=>{if(current){const next={width:result.width,height:result.height,floorplan:result.floorplan};normalized.current=JSON.stringify(next);if(cacheEnabled)setCachedVenueStructure(projectId,{draft:next,compiled:result});setCompiled(result);setDraft(next);onReadyRef.current?.(result);setError('');setPending(false);}}).catch(e=>{if(current){setError(e?.message||String(e));setPending(false);}});
    return()=>{current=false;};
  },[projectId,draft,enabled,cacheEnabled]);
  const persistResult=useCallback(async(result)=>{
    setSaving(true);
    const targetProjectId=projectId;
    const operation=saveQueue.current.catch(()=>{}).then(async()=>{if(projectRef.current!==targetProjectId)return;await onSaveRef.current?.(result);dirtyRef.current=false;setDirty(false);});
    saveQueue.current=operation;
    try{await operation;}finally{setSaving(false);}
  },[projectId]);
  const flushSave=useCallback(async()=>{
    if(saveTimer.current!==null)clearTimeout(saveTimer.current);saveTimer.current=null;
    const next=pendingSave.current;pendingSave.current=null;
    if(next)await persistResult(next.result,next.revision);
    await saveQueue.current;
  },[persistResult]);
  const saveResult=useCallback((result,revision=sequence.current)=>{
    pendingSave.current={result,revision,onSave:onSaveRef.current};
    if(saveTimer.current!==null)clearTimeout(saveTimer.current);
    saveTimer.current=setTimeout(()=>flushSave().catch(e=>setError(e?.message||String(e))),1000);
  },[flushSave]);
  useEffect(()=>{
    if(!draft||!enabled&&!dirtyRef.current)return;
    const fingerprint=JSON.stringify(draft);if(fingerprint===normalized.current)return;
    const revision=++sequence.current;setPending(true);
    const timer=setTimeout(()=>previewRef.current(projectId,draft).then(async result=>{
      if(revision!==sequence.current)return;
      const next={width:result.width,height:result.height,floorplan:result.floorplan};normalized.current=JSON.stringify(next);
      setCompiled(result);setDraft(next);setError('');setPending(false);
      onReadyRef.current?.(result);
      if(dirtyRef.current&&autoSave)saveResult(result,revision);
    }).catch(e=>{if(revision===sequence.current){setError(e?.message||String(e));const found=errorSelection(draft.floorplan,e?.data?.error_node_id);if(found)setSelection(found);setPending(false);}}),180);
    return()=>clearTimeout(timer);
  },[draft,projectId,enabled,saveResult,autoSave]);
  useEffect(()=>()=>{
    sequence.current++;
    if(saveTimer.current!==null)clearTimeout(saveTimer.current);
    if(!autoSave)return;
    const validated=pendingSave.current;pendingSave.current=null;
    const last=leaving.current;
    // Leaving the editor during the debounce must not drop the last valid edit.
    // Queue it after an in-flight write so an older response cannot win.
    if(released.current){
      const gesture=released.current;
      saveQueue.current=saveQueue.current.catch(()=>{}).then(()=>previewRef.current(gesture.projectId,gesture.draft))
        .then(result=>gesture.onSave?.(result)).then(()=>{dirtyRef.current=false;}).catch(()=>{});
    }else if(validated&&last){
      saveQueue.current=saveQueue.current.catch(()=>{}).then(()=>validated.onSave?.(validated.result)).then(()=>{dirtyRef.current=false;}).catch(()=>{});
    }else if(dirtyRef.current&&last?.draft){
      saveQueue.current=saveQueue.current.catch(()=>{}).then(()=>previewRef.current(last.projectId,last.draft))
        .then(result=>last.onSave?.(result)).then(()=>{dirtyRef.current=false;}).catch(()=>{});
    }
  },[autoSave]);
  useEffect(()=>{if(!active){setPoints([]);setTool('select');}},[active]);
  const commit=next=>{try{assertWallLocks(next.floorplan);}catch(e){setError(e.message);return;}sequence.current++;released.current=null;setHistory(h=>[...h.slice(-59),clone(draft)]);setFuture([]);setDraft(next);dirtyRef.current=true;setDirty(true);setError('');};
  const edit=operation=>{try{const next=clone(draft);operation(next.floorplan,next);commit(next);}catch(e){setError(e?.message||String(e));}};
  const undo=()=>{if(!history.length)return;sequence.current++;released.current=null;setFuture(f=>[clone(draft),...f]);setDraft(history.at(-1));setHistory(h=>h.slice(0,-1));dirtyRef.current=true;setDirty(true);setPoints([]);};
  const redo=()=>{if(!future.length)return;sequence.current++;released.current=null;setHistory(h=>[...h,clone(draft)]);setDraft(future[0]);setFuture(f=>f.slice(1));dirtyRef.current=true;setDirty(true);};
  const commitGraph=next=>commit({...draft,width:Math.max(draft.width,...next.nodes.map(n=>n.x)),height:Math.max(draft.height,...next.nodes.map(n=>n.y)),floorplan:next});
  // Canvas gestures are validated once on release. Invalid gestures never enter
  // history or persistence; numeric/drawing drafts can still be corrected.
  const applyGesture=async(next,roomTransform=null)=>{
    const revision=++sequence.current;setPending(true);setError('');
    const proposed={...draft,width:Math.max(draft.width,...next.nodes.map(n=>n.x)),height:Math.max(draft.height,...next.nodes.map(n=>n.y)),floorplan:next};
    released.current={revision,projectId,draft:proposed,onSave:onSaveRef.current};
    try{
      const result=await previewRef.current(projectId,proposed);
      if(revision!==sequence.current)return false;
      const normalizedDraft={width:result.width,height:result.height,floorplan:result.floorplan};
      normalized.current=JSON.stringify(normalizedDraft);if(cacheEnabled)setCachedVenueStructure(projectId,{draft:normalizedDraft,compiled:result});setCompiled(result);commit(normalizedDraft);setPending(false);
      onReadyRef.current?.(result);
      if(roomTransform)onRoomTransformRef.current?.(roomTransform,result);
      if(autoSave)await saveResult(result,sequence.current);return true;
    }catch(e){if(released.current?.revision===revision)released.current=null;if(revision===sequence.current||dirtyRef.current){setError(e?.message||String(e));const found=errorSelection(next,e?.data?.error_node_id);if(found)setSelection(found);setPending(false);}return false;}
  };
  const commitGesture=(next,roomTransform=null)=>{const job=applyGesture(next,roomTransform);gestureJob.current=job;job.finally(()=>{if(gestureJob.current===job)gestureJob.current=null;});return job;};
  const patch=(list,id,changes)=>{if(list==='nodes'){commitGraph(moveNodes(graph,{[id]:changes},compiled?.boundary.architecture.spaces));return;}edit(g=>{const item=g[list].find(x=>x.id===id);if(item)Object.assign(item,changes);});};
  const selectEntity=next=>{
    if(!graph)return;
    if(next.kind==='space'&&!graph.spaces.some(s=>s.id===next.id)){
      const space=compiled?.floorplan.spaces.find(s=>s.id===next.id);if(space)edit(g=>g.spaces.push(clone(space)));
    }
    setSelection(next);onSelectRef.current?.(next);
  };
  const pointer=(event,snap=true)=>{
    const p=stageRef.current?.getPointerPosition();if(!p)return[0,0];const v=viewRef.current;
    const point=[(p.x-v.x)/(v.zoom/100*SCALE),(p.y-v.y)/(v.zoom/100*SCALE)].map(n=>Math.max(0,Math.min(500,n)));
    return snap?snapPoint(graph,point,{tolerance:8/(v.zoom/100*SCALE),origin:points.at(-1),orthogonal:tool==='wall'&&(event?.evt?.shiftKey?!ortho:ortho)}):point;
  };
  const finish=()=>{
    if(['obstacle','stage','ramp'].includes(tool)&&points.length>=3){edit(g=>g.features.push({id:uid('feature'),name:tool,kind:tool,points:clone(points),walkable:false,height:0}));}
    setPoints([]);cursor.current=null;
  };
  const chooseTool=id=>{finish();setTool(id);onToolChange?.(id);};
  const placeRoom=async(shape,at)=>{
    if(!graph)return;
    try{
      const point=[Math.max(0,Math.min(500-preset.width,at[0])),Math.max(0,Math.min(500-preset.height,at[1]))];
      const next=addRoomPreset(graph,shape,point,preset.width,preset.height,compiled),id=next.spaces.at(-1).id;
      if(await commitGesture(next)){setSelection({kind:'space',id});onSelectRef.current?.({kind:'space',id});setTool('select');setPlacement(null);}
    }catch(e){setError(e?.message||String(e));}
  };
  const click=event=>{
    if(!graph||!active||handActive||event.evt.button!==0)return;
    const p=pointer(event);if(tool==='select'){if(event.target===stageRef.current)setSelection(null);return;}
    if(tool.startsWith('room-')){
      placeRoom(tool.slice(5),p);return;
    }
    if(tool==='wall'){
      if(points.length){const next=addWall(graph,points.at(-1),p);if(next!==graph)commit({...draft,floorplan:next});}
      setPoints([p]);return;
    }
    if(['obstacle','stage','ramp'].includes(tool)){if(points.length>=128){setError('Finish this footprint before adding more corners (128 maximum).');return;}setPoints(old=>[...old,p]);return;}
    if(tool==='dimension'){
      if(!points.length){setPoints([p]);return;}
      edit(g=>g.dimensions.push({start:points[0],end:p,text:`${Math.hypot(p[0]-points[0][0],p[1]-points[0][1]).toFixed(2)} m`,basis:'edited'}));setSelection({kind:'dimension',id:graph.dimensions.length});setPoints([]);return;
    }
    if(['door','double-door','window','passage'].includes(tool)){
      const nearest=graph.walls.map(w=>({wall:w,...projectToWall(graph,w,p)})).sort((a,b)=>a.distance-b.distance)[0];
      if(!nearest||nearest.distance>.6){setError('Click a wall to place this opening.');return;}
      if(nearest.length<.3){setError('This wall is too short for an opening.');return;}
      const width=Math.min(tool==='window'||tool==='double-door'?1.5:.9,nearest.length-.1),position=Math.max(width/2+.02,Math.min(nearest.length-width/2-.02,nearest.position)),id=uid('opening');
      const next=clone(graph);next.openings.push({id,wall_id:nearest.wall.id,position,width,height:tool==='window'?1.2:2,kind:tool==='double-door'?'door':tool,type:'standard',style:tool==='double-door'?'double':'single',hinge:'left',swing:'inward',usable:true});
      commitGesture(next).then(ok=>{if(ok){setSelection({kind:'opening',id});setTool('select');}});return;
    }
    if(tool==='space'){
      const found=compiled?.boundary.architecture.spaces.find(s=>pointInMesh(p,s.polygon));
      if(found){selectEntity({kind:'space',id:found.id});setTool('select');}else setError('Close the surrounding walls first, then click inside the room.');return;
    }
    if(tool==='column'){
      const id=uid('feature');edit(g=>g.features.push({id,name:'Column',kind:'column',walkable:false,height:0,points:Array.from({length:48},(_,i)=>[p[0]+.3*Math.cos(i*Math.PI/24),p[1]+.3*Math.sin(i*Math.PI/24)])}));setSelection({kind:'feature',id});setTool('select');
    }
  };
  const save=async()=>{
    if(!draft||!draft.floorplan)return true;
    setSaving(true);setError('');try{const result=await previewRef.current(projectId,draft);pendingSave.current=null;if(saveTimer.current!==null)clearTimeout(saveTimer.current);if(autoSave)await persistResult(result);return true;}catch(e){setError(e?.message||String(e));return false;}finally{setSaving(false);}
  };
  const flush=async()=>{try{if(gestureJob.current&&await gestureJob.current===false)return false;await flushSave();if(dirtyRef.current&&draft?.floorplan)return await save();return true;}catch(e){setError(e?.message||String(e));return false;}};
  const selectedList={wall:'walls',opening:'openings',node:'nodes',space:'spaces',feature:'features',group:'groups'}[selection?.kind];
  const focusErrorNode=id=>{
    const found=errorSelection(graph,id);
    if(found)setSelection(found);
    return Boolean(found);
  };
  const selected=selection?.kind==='dimension'?graph?.dimensions[selection.id]:graph?.[selectedList]?.find(x=>x.id===selection?.id);
  const wall=selection?.kind==='wall'?selected:null,ends=wall?wallEnds(graph,wall):null;
  const openingView=selection?.kind==='opening'?compiled?.boundary.architecture.openings.find(o=>o.id===selected?.id):null;
  const updateSelected=changes=>patch(selectedList,selected.id,changes);
  const setWallVector=(length,angle)=>{const r=angle*Math.PI/180;patch('nodes',wall.end,{x:ends[0].x+length*Math.cos(r),y:ends[0].y+length*Math.sin(r)});};
  const featureBounds=selected?.points?{x:Math.min(...selected.points.map(p=>p[0])),y:Math.min(...selected.points.map(p=>p[1])),w:Math.max(...selected.points.map(p=>p[0]))-Math.min(...selected.points.map(p=>p[0])),h:Math.max(...selected.points.map(p=>p[1]))-Math.min(...selected.points.map(p=>p[1]))}:null;
  const resizeFeature=changes=>{const b=featureBounds,n={...b,...changes};updateSelected({points:selected.points.map(([x,y])=>[n.x+(x-b.x)*n.w/b.w,n.y+(y-b.y)*n.h/b.h])});};
  const selectedRoom=selection?.kind==='space'?compiled?.boundary.architecture.spaces.find(s=>s.id===selection.id):null;
  const ring=selectedRoom?.polygon?.coordinates?.[0]||[];
  const roomBounds=ring.length?{x:Math.min(...ring.map(p=>p[0])),y:Math.min(...ring.map(p=>p[1])),w:Math.max(...ring.map(p=>p[0]))-Math.min(...ring.map(p=>p[0])),h:Math.max(...ring.map(p=>p[1]))-Math.min(...ring.map(p=>p[1]))}:null;
  const resizeRoom=changes=>{
    if(!roomBounds)return;const box={...roomBounds,...changes},moves={};
    for(const n of graph.nodes)if(ring.some(p=>Math.hypot(p[0]-n.x,p[1]-n.y)<.01))moves[n.id]={x:box.x+(n.x-roomBounds.x)*box.w/roomBounds.w,y:box.y+(n.y-roomBounds.y)*box.h/roomBounds.h};
    const next=moveNodes(graph,moves);const meta=next.spaces.find(s=>s.id===selection.id);
    if(meta)meta.seed=[box.x+(meta.seed[0]-roomBounds.x)*box.w/roomBounds.w,box.y+(meta.seed[1]-roomBounds.y)*box.h/roomBounds.h];commitGraph(next);
  };
  const deleteSelected=()=>{
    try{
      const next=selection?.kind==='space'?removeRoom(graph,selection.id):removeEntity(graph,selection);
      if(selection?.kind==='wall'){
        const w=graph.walls.find(w=>w.id===selection.id),[a,b]=wallEnds(graph,w),length=Math.hypot(b.x-a.x,b.y-a.y),mid=[(a.x+b.x)/2,(a.y+b.y)/2],normal=[-(b.y-a.y)/length,(b.x-a.x)/length];
        const adjacent=[1,-1].map(sign=>compiled?.boundary.architecture.spaces.find(s=>pointInMesh([mid[0]+normal[0]*sign*.01,mid[1]+normal[1]*sign*.01],s.polygon)));
        if(adjacent[0]&&adjacent[1]&&adjacent[0].id!==adjacent[1].id){
          const[keep,drop]=adjacent,meta=next.spaces.find(s=>s.id===keep.id);
          if(meta){meta.name=`${keep.name} + ${drop.name}`;if(keep.use!==drop.use){meta.use='support';meta.active=false;}}
          next.spaces=next.spaces.filter(s=>s.id!==drop.id);next.groups=next.groups.map(g=>({...g,members:[...new Set(g.members.map(id=>id===drop.id?keep.id:id))]}));if(next.target_space_id===drop.id)next.target_space_id=keep.id;
          setSelection({kind:'space',id:keep.id});
        }else setSelection(null);
      }else setSelection(null);
      if(selection?.kind==='space')commitGesture(next);else commitGraph(next);
    }catch(e){setError(e?.message||String(e));}
  };

  const pointerMove=e=>{if(tool.startsWith('room-')){const p=pointer(e);if(placementFrame.current===null)placementFrame.current=requestAnimationFrame(()=>{placementFrame.current=null;setPlacement(p);});}else if(points.length){cursor.current=pointer(e);cursorLine.current?.points([...points,cursor.current].flatMap(([x,y])=>[x*SCALE,y*SCALE]));cursorLine.current?.getLayer()?.batchDraw();}};
  useEffect(()=>()=>{if(placementFrame.current!==null)cancelAnimationFrame(placementFrame.current);},[]);
  useEffect(()=>{
    if(!active)return;
    const key=e=>{if(isTypingTarget(e.target)||e.defaultPrevented)return;
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();if(e.shiftKey)redo();else undo();}
      else if(e.key==='Escape'){setPoints([]);setTool('select');setSelection(null);}
      else if(e.key==='Enter'){e.preventDefault();finish();}
      else if((e.key==='Delete'||e.key==='Backspace')&&selection){e.preventDefault();deleteSelected();}
      else if(e.key.startsWith('Arrow')&&selection){
        e.preventDefault();const step=e.shiftKey?1:.1,dx=e.key==='ArrowRight'?step:e.key==='ArrowLeft'?-step:0,dy=e.key==='ArrowDown'?step:e.key==='ArrowUp'?-step:0;
        if(selection.kind==='node'){const n=graph.nodes.find(n=>n.id===selection.id);patch('nodes',n.id,{x:n.x+dx,y:n.y+dy});}
        else if(selection.kind==='opening'){commitGesture(nudgeOpening(graph, selection.id, dx, dy));}
        else if(selection.kind==='feature'){updateSelected({points:selected.points.map(([x,y])=>[x+dx,y+dy])});}
        else if(selection.kind==='space'){const faces=roomFaces(graph),room=faces.find(f=>f.id===selection.id);if(room)commitGesture(transformRoom(prepareRoomTransform(graph,room,faces),{dx,dy}),{kind:'room',roomId:room.id,ring:room.ring,dx,dy,angle:0,pivot:[0,0]});}
      }
    };window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
  });
  const scene=<VenueStructureScene graph={graph} compiled={compiled} draft={draft} selection={selection} onSelect={selectEntity}
    onLive={autoSave ? geometry=>sendProjectPreview(projectId,geometry) : undefined}
    onCommit={commitGesture} onError={setError} onMeasure={metric=>{if(areaRef.current&&metric)areaRef.current.textContent=`${metric.approx?'≈ ':''}${metric.area.toFixed(2)} m² usable floor. Shared corners move with connected walls.`;}}
    tool={tool} editable={active||Boolean(selection)} handActive={handActive} labels={labels} dimensions={dimensions} underlay={underlay} image={image} opacity={opacity} cursorLine={cursorLine} points={points} cursor={cursor} zoom={viewRef.current.zoom} preset={preset} placement={placement}/>;
  const panel=<div className="p-4 overflow-y-auto flex-1 space-y-4">
    <details open={!selection}><summary className="cursor-pointer text-xs font-bold text-venflo-text">Draw and add rooms</summary><div className="mt-3 space-y-4">
    <div><p className="mb-2 text-[11px] font-bold text-venflo-text-soft uppercase">Add room</p><div className="grid grid-cols-4 gap-1.5">{['square','l','u','t'].map(shape=><button type="button" key={shape} draggable onDragStart={e=>{e.dataTransfer.setData('application/venflo-room',shape);e.dataTransfer.effectAllowed='copy';}} aria-pressed={tool===`room-${shape}`} onClick={()=>{chooseTool(`room-${shape}`);setSelection(null);}} className={`flex flex-col items-center gap-1 rounded-lg border p-2 text-[10px] font-semibold ${tool===`room-${shape}`?'border-venflo-blue bg-venflo-navy-tint text-venflo-blue':'border-venflo-border text-venflo-text'}`}><RoomIcon shape={shape}/>{shape==='square'?'Rectangle':`${shape.toUpperCase()}-shape`}</button>)}</div><div className="mt-2 grid grid-cols-2 gap-2"><Field label="New room width (m)" value={preset.width} min={1} onChange={width=>setPreset(p=>({...p,width}))}/><Field label="New room depth (m)" value={preset.height} min={1} onChange={height=>setPreset(p=>({...p,height}))}/></div><p className="mt-2 text-[11px] text-venflo-text-soft">Drag a room onto the canvas, or choose a shape and click to place it.</p></div>
    <div><p className="mb-2 text-[11px] font-bold text-venflo-text-soft uppercase">Draw / place</p><div className="flex flex-wrap gap-1.5" role="toolbar" aria-label="Venue drawing tools">{tools.filter(([id])=>!structuralOnly||id!=='stage').map(([id,label])=><Button key={id} aria-pressed={tool===id} onClick={()=>chooseTool(id)} className={tool===id?'bg-venflo-navy-tint text-venflo-blue':''}>{label}</Button>)}</div></div>
    </div></details>
    <p role="status" className={`text-xs leading-relaxed ${error?'text-red-700':'text-venflo-text-soft'}`}>{error|| (pending?'Validating venue…':saving?'Validating venue…':dirty?'Changes not saved':tool.startsWith('room-')?'Click the canvas to place the room beside an existing room, or inside the venue.':points.length?'Click the next point. Enter finishes; Esc cancels.':autoSave?'Drag a room to move it. Drag corners, wall arrows, or the rotation handle to reshape it. Alt disables snapping; Esc cancels. Changes save automatically.':'Drag a room, corner, wall, or opening to edit. Changes are saved when you select Save template.')}</p>
    {error&&dirty&&autoSave&&<Button onClick={save} disabled={pending||saving}>Retry saving valid changes</Button>}
    <div className="flex items-center justify-between border-t border-venflo-border pt-3"><strong className="text-xs capitalize">{selection?.kind||'Venue settings'}</strong>{selection&&<button type="button" onClick={()=>setSelection(null)} className="text-xs text-venflo-blue">Deselect</button>}</div>
      <div className="space-y-3">
        {selected&&selection?.kind==='node'&&<><Field label="X (m)" value={selected.x} onChange={x=>updateSelected({x})}/><Field label="Y (m)" value={selected.y} onChange={y=>updateSelected({y})}/><p className="text-xs text-venflo-text-soft">Moving this junction moves every connected wall. Arrow keys nudge by 0.1 m; Shift by 1 m.</p></>}
        {wall&&<><Toggle label="Lock wall length" value={wall.length_locked} onChange={length_locked=>updateSelected({length_locked,locked_length:length_locked?Math.hypot(ends[1].x-ends[0].x,ends[1].y-ends[0].y):undefined})}/><Toggle label="Lock wall position" value={wall.position_locked} onChange={position_locked=>updateSelected({position_locked,locked_line:position_locked?ends.map(n=>[n.x,n.y]):undefined})}/><p className="text-xs text-venflo-text-soft">Length lock keeps the span fixed. Position lock keeps the wall on its current line; corners can slide along it.</p><Field label="Length (m)" disabled={Boolean(wall.length_locked)} value={Number(Math.hypot(ends[1].x-ends[0].x,ends[1].y-ends[0].y).toFixed(3))} onChange={l=>setWallVector(l,Math.atan2(ends[1].y-ends[0].y,ends[1].x-ends[0].x)*180/Math.PI)}/><Field label="Angle (°)" disabled={Boolean(wall.position_locked)} value={Number((Math.atan2(ends[1].y-ends[0].y,ends[1].x-ends[0].x)*180/Math.PI).toFixed(2))} onChange={a=>setWallVector(Math.hypot(ends[1].x-ends[0].x,ends[1].y-ends[0].y),a)}/><Field label="Thickness (m)" value={wall.thickness} onChange={thickness=>updateSelected({thickness})} step={.05}/><Field label="Wall type" value={wall.kind} onChange={kind=>updateSelected({kind,state:'deployed'})}><option value="fixed">Fixed wall</option><option value="movable">Movable divider</option></Field>{wall.kind==='movable'&&<Field label="Divider state" value={wall.state} onChange={state=>updateSelected({state})}><option value="deployed">Deployed</option><option value="retracted">Retracted</option></Field>}<p className="text-xs text-venflo-text-soft">{wall.alignment==='outside'?'Interior face reference (converted legacy wall).':'Wall measurements reference the centreline.'}</p><div className="flex flex-wrap gap-2"><Button onClick={()=>{try{commit({...draft,floorplan:splitWall(graph,wall.id)});}catch(e){setError(e?.message||String(e));}}}>Add corner at midpoint</Button><Button onClick={()=>{try{commit({...draft,floorplan:joinWall(graph,wall.id)});}catch(e){setError(e?.message||String(e));}}}>Join collinear</Button><Button onClick={()=>edit(g=>{const old=wallEnds(g,wall),offset=.5,newA={...old[0],id:uid('node'),y:old[0].y+offset},newB={...old[1],id:uid('node'),y:old[1].y+offset};g.nodes.push(newA,newB);g.walls.push({...wall,id:uid('wall'),start:newA.id,end:newB.id,length_locked:false,position_locked:false});})}>Duplicate</Button></div></>}
        {selected&&selection?.kind==='opening'&&<><Field label="Opening" value={selected.kind} onChange={kind=>updateSelected({kind})}>{['door','window','passage'].map(x=><option key={x}>{x}</option>)}</Field><Field label="Clear width (m)" value={selected.width} onChange={width=>updateSelected({width})}/><Field label="Opening height (m)" value={selected.height??(selected.kind==='window'?1.2:2)} min={.1} onChange={height=>updateSelected({height})}/><Field label="Centre along wall (m)" value={selected.position} onChange={position=>updateSelected({position})}/><Field label="Operating role" value={selected.type} onChange={type=>updateSelected({type})}>{['standard','entrance','exit'].map(x=><option key={x}>{x}</option>)}</Field><p className="text-xs text-venflo-text-soft">{openingView?.external?'Exterior discharge opening.':'Internal connection; this never counts as a final exit.'}</p>{selected.kind==='door'&&<><Field label="Door style" value={selected.style} onChange={style=>updateSelected({style})}>{['single','double','sliding'].map(x=><option key={x}>{x}</option>)}</Field><Field label="Hinge" value={selected.hinge} onChange={hinge=>updateSelected({hinge})}>{['left','right'].map(x=><option key={x}>{x}</option>)}</Field><Field label="Swing" value={selected.swing} onChange={swing=>updateSelected({swing})}>{['inward','outward'].map(x=><option key={x}>{x}</option>)}</Field></>}<Toggle label="Available during event" value={selected.usable} onChange={usable=>updateSelected({usable})}/></>}
        {selected&&selection?.kind==='space'&&<><Field label="Original room name" type="text" value={selected.name} onChange={name=>updateSelected({name})}/><Field label="Use" value={selected.use} onChange={use=>updateSelected({use,active:!['support','outdoor'].includes(use)})}>{['event','foyer','corridor','support','outdoor'].map(x=><option key={x}>{x}</option>)}</Field><Toggle label="Include in event floor" value={selected.active} onChange={active=>updateSelected({active})}/><p className="text-xs text-venflo-text-soft">Outdoor spaces remain drawing context. Support rooms are excluded by default.</p></>}
        {selected&&selection?.kind==='feature'&&<><Field label="Name" type="text" value={selected.name} onChange={name=>updateSelected({name})}/><Field label="Feature type" value={selected.kind} onChange={kind=>updateSelected({kind,walkable:kind==='ramp'?selected.walkable:false})}>{[['column','Column'],['pier','Wall pier'],['obstacle','Obstacle / stairs'],['stage','Stage'],['ramp','Ramp']].map(([val,lbl])=><option key={val} value={val}>{lbl}</option>)}</Field>{['x','y','w','h'].map(k=><Field key={k} label={`${{x:'X',y:'Y',w:'Width',h:'Height'}[k]} (m)`} value={Number(featureBounds[k].toFixed(3))} onChange={value=>resizeFeature({[k]:value})}/>)}<Field label="Elevation metadata (m)" value={selected.height} onChange={height=>updateSelected({height})}/>{['stage','ramp'].includes(selected.kind)&&<><Toggle label="Verified usable at this level" value={selected.walkable} onChange={walkable=>updateSelected({walkable})}/><p className="text-xs text-venflo-text-soft">Enable only for verified 2D access. Height and ramp symbols do not certify accessibility.</p></>}<Button onClick={()=>edit(g=>g.features.push({...clone(selected),id:uid('feature'),points:selected.points.map(([x,y])=>[x+1,y])}))}>Duplicate feature</Button></>}
        {selected&&selection?.kind==='dimension'&&<><Field label="Source dimension text / units" type="text" value={selected.text} onChange={text=>edit(g=>g.dimensions[selection.id].text=text)}/><Field label="Basis" value={selected.basis} onChange={basis=>edit(g=>g.dimensions[selection.id].basis=basis)}>{['drawing','estimated','edited'].map(x=><option key={x}>{x}</option>)}</Field></>}
        {selectedRoom&&roomBounds&&<><div className="grid grid-cols-2 gap-2"><Field label="Room width (m)" value={Number(roomBounds.w.toFixed(3))} onChange={w=>resizeRoom({w})}/><Field label="Room depth (m)" value={Number(roomBounds.h.toFixed(3))} onChange={h=>resizeRoom({h})}/></div><p ref={areaRef} className="text-xs text-venflo-text-soft">{selectedRoom.area.toFixed(2)} m² usable floor. Shared corners move with connected walls.</p></>}
        {selection&&<Button onClick={deleteSelected} className="text-red-700">Delete {selection.kind==='space'?'room':selection.kind}</Button>}
        {graph&&(graph.walls?.length>0||graph.openings?.length>0||graph.features?.length>0||graph.spaces?.length>0)&&<details open={Boolean(graph.reference)&&!selection}><summary className="cursor-pointer text-xs font-bold">Structure elements ({(graph.walls?.length||0)+(graph.openings?.length||0)+(graph.features?.length||0)})</summary><div className="mt-2 space-y-2.5 text-xs">
          {graph.spaces?.length>0&&<div><p className="mb-1 text-[10px] font-bold uppercase text-venflo-text-soft">Rooms ({graph.spaces.length})</p><div className="flex flex-wrap gap-1">{graph.spaces.map(s=><button type="button" key={s.id} onClick={()=>selectEntity({kind:'space',id:s.id})} className={`rounded border px-2 py-1 text-[11px] ${selection?.kind==='space'&&selection.id===s.id?'border-venflo-blue bg-venflo-navy-tint font-semibold text-venflo-blue':'border-venflo-border bg-white text-venflo-text hover:border-venflo-blue'}`}>{s.name}</button>)}</div></div>}
          {graph.openings?.length>0&&<div><p className="mb-1 text-[10px] font-bold uppercase text-venflo-text-soft">Doors, windows &amp; passages ({graph.openings.length})</p><div className="flex flex-wrap gap-1">{graph.openings.map((o,i)=><button type="button" key={o.id} onClick={()=>selectEntity({kind:'opening',id:o.id})} className={`rounded border px-2 py-1 text-[11px] capitalize ${selection?.kind==='opening'&&selection.id===o.id?'border-venflo-blue bg-venflo-navy-tint font-semibold text-venflo-blue':'border-venflo-border bg-white text-venflo-text hover:border-venflo-blue'}`}>{o.kind==='door'?(o.type&&o.type!=='standard'?`${o.type} door`:`${o.style||'single'} door`):o.kind} #{i+1} ({Number(o.width).toFixed(1)}m)</button>)}</div></div>}
          {graph.walls?.length>0&&<div><p className="mb-1 text-[10px] font-bold uppercase text-venflo-text-soft">Walls &amp; partitions ({graph.walls.length})</p><div className="flex flex-wrap gap-1 max-h-28 overflow-y-auto">{graph.walls.map((w,i)=>{const[a,b]=wallEnds(graph,w),len=a&&b?Math.hypot(b.x-a.x,b.y-a.y).toFixed(1):'?';return <button type="button" key={w.id} onClick={()=>selectEntity({kind:'wall',id:w.id})} className={`rounded border px-2 py-1 text-[11px] ${selection?.kind==='wall'&&selection.id===w.id?'border-venflo-blue bg-venflo-navy-tint font-semibold text-venflo-blue':'border-venflo-border bg-white text-venflo-text hover:border-venflo-blue'}`}>{w.kind==='movable'?'Divider':'Wall'} #{i+1} ({len}m)</button>;})}</div></div>}
          {graph.features?.length>0&&<div><p className="mb-1 text-[10px] font-bold uppercase text-venflo-text-soft">Columns, stages &amp; features ({graph.features.length})</p><div className="flex flex-wrap gap-1">{graph.features.map(f=><button type="button" key={f.id} onClick={()=>selectEntity({kind:'feature',id:f.id})} className={`rounded border px-2 py-1 text-[11px] ${selection?.kind==='feature'&&selection.id===f.id?'border-venflo-blue bg-venflo-navy-tint font-semibold text-venflo-blue':'border-venflo-border bg-white text-venflo-text hover:border-venflo-blue'}`}>{f.name||f.kind}</button>)}</div></div>}
        </div></details>}
        <details open={!selection}><summary className="cursor-pointer text-xs font-bold">Plan settings</summary><div className="mt-3 space-y-3">
          <Field label="Floor color" type="color" value={graph?.floor_color||'#FFFFFF'} onChange={floor_color=>edit(g=>{g.floor_color=floor_color;})}/><Field label="Overall width (m)" value={draft?.width} onChange={width=>edit((g,d)=>{d.width=width;})}/><Field label="Overall height (m)" value={draft?.height} onChange={height=>edit((g,d)=>{d.height=height;})}/>
          <Toggle label="Orthogonal wall aid (Shift reverses)" value={ortho} onChange={setOrtho}/><Toggle label="Room names and areas" value={labels} onChange={setLabels}/><Toggle label="Dimensions" value={dimensions} onChange={setDimensions}/>
          {!structuralOnly&&<Field label="Auto Arrange target" value={graph?.target_space_id||''} onChange={target_space_id=>edit(g=>{g.target_space_id=target_space_id;})}><option value="">All active event spaces</option>{compiled?.floorplan.spaces.filter(s=>s.use==='event'&&s.active).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}{graph?.groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</Field>}
          <details><summary className="cursor-pointer text-xs font-semibold">Space groups</summary><div className="mt-2 space-y-3">{graph?.groups.map(group=><div key={group.id} className="space-y-2 border-t border-venflo-border pt-2"><Field label="Group name" type="text" value={group.name} onChange={name=>patch('groups',group.id,{name})}/>{compiled?.floorplan.spaces.filter(s=>s.use==='event').map(s=><Toggle key={s.id} label={s.name} value={group.members.includes(s.id)} onChange={checked=>patch('groups',group.id,{members:checked?[...group.members,s.id]:group.members.filter(id=>id!==s.id)})}/>)}<Button onClick={()=>edit(g=>{g.groups=g.groups.filter(x=>x.id!==group.id);if(g.target_space_id===group.id)delete g.target_space_id;})}>Remove group</Button></div>)}<Button onClick={()=>edit(g=>{const spaces=compiled.floorplan.spaces.filter(s=>s.use==='event');if(!spaces.length)throw Error('Create an event room first.');g.groups.push({id:uid('group'),name:'A + B',members:spaces.slice(0,2).map(s=>s.id)});})}>Add space group</Button></div></details>
          {graph?.reference&&<details><summary className="cursor-pointer text-xs font-semibold">Blueprint underlay</summary><div className="mt-2 space-y-3"><Toggle label="Show private reference image" value={underlay} onChange={setUnderlay}/><Field label="Opacity" value={opacity} onChange={setOpacity} step={.05}/>{['x','y','width','height','rotation'].map(k=><Field key={k} label={`${k} ${k==='rotation'?'(°)':'(m)'}`} value={graph.reference[k]} onChange={v=>edit(g=>g.reference[k]=v)}/>)}</div></details>}
          <details><summary className="cursor-pointer text-xs font-semibold">Move / rotate whole plan</summary><div className="mt-2 space-y-2">{['dx','dy','angle'].map(k=><Field key={k} label={`${k} ${k==='angle'?'(°)':'(m)'}`} value={planMove[k]} onChange={v=>setPlanMove(old=>({...old,[k]:v}))}/>)}<Button onClick={()=>{commit({...draft,floorplan:transformPlan(graph,{...planMove,cx:draft.width/2,cy:draft.height/2})});setPlanMove({dx:0,dy:0,angle:0});}}>Apply transform</Button><p className="text-xs text-venflo-text-soft">Moves structure and source alignment together. Furniture stays in place; enlarge overall bounds first if needed.</p></div></details>
          {graph?.dimensions.length>0&&<details><summary className="cursor-pointer text-xs font-semibold">Source measurements</summary><div className="mt-2 space-y-2">{graph.dimensions.map((d,i)=><button key={i} onClick={()=>selectEntity({kind:'dimension',id:i})} className="block text-left text-xs text-venflo-blue">{d.text} · {d.basis}</button>)}</div></details>}
        </div></details>
      </div>

  </div>;
  return {scene,panel,active,tool,chooseTool,selection,setSelection,selectEntity,focusErrorNode,click,pointerMove,placeRoom,flush,waitForSaves:()=>saveQueue.current,finish,undo,redo,canUndo:history.length>0,canRedo:future.length>0,draft,compiled,dirty,pending,error,drawing:active&&tool!=='select'};
}



