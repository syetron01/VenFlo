import { useCallback,useEffect, useMemo, useRef, useState } from 'react';
import { canvasApi } from '../../api/endpoints';
import VenueStructureScene from './VenueStructureScene';
import { sendProjectPreview } from '../../utils/projectLive';
import {Field,Toggle,Button,RoomIcon} from './VenueInspectorControls';
import { IconAlertCircle, IconInfo } from '../../components/icons/Icons';
import VenueTour from './VenueTour';
import { isTypingTarget } from './useCanvasViewport';
import { useMediaUrl } from '../planner/captureUi';
import { pointInMesh } from '../../utils/venueGeometry';
import { clone, uid, wallEnds, projectToWall, snapPoint, addWall, addArcWall, arcPoints, removeEntity, splitWall, joinWall, transformPlan, addRoomPreset, moveNodes } from './floorplanTools';
import { roomFaces, prepareRoomTransform, transformRoom, removeRoom, nudgeOpening } from './floorplanInteraction';
import { CANVAS_SCALE } from './canvasScale';
import { assertWallLocks } from './structuralSnapping';
import { getCachedVenueStructure, setCachedVenueStructure } from './editorCache';

const SCALE=CANVAS_SCALE;
const tools=[['select','Select'],['wall','Wall'],['arc','Arc'],['door','Door'],['double-door','Double door'],['window','Window'],['passage','Passage'],['column','Column'],['obstacle','Obstacle'],['stage','Stage'],['ramp','Ramp'],['dimension','Measure']];
const errorSelection=(graph,id)=>{
  if(!id||!graph)return null;
  for(const [kind,list] of Object.entries({node:'nodes',wall:'walls',opening:'openings',space:'spaces',feature:'features'})){
    if(graph[list]?.some(item=>item.id===id))return {kind,id};
  }
  return null;
};
// Section rhythm for the venue panel: a bold title in the primary text color,
// generous space above it, a light divider, and tighter spacing below.
function PanelSection({label,children,tourId}){
  return <section data-tour={tourId} className="venue-section group space-y-3 border-t border-venflo-border pt-5 first:border-t-0 first:pt-0">
    <h4 className="text-[13px] font-bold text-venflo-text transition-colors group-focus-within:text-venflo-blue">{label}</h4>
    <div className="space-y-3">{children}</div>
  </section>;
}

// One editing controller for the existing Layout Editor canvas and Venue tab.
// Native Konva dragging and imperative previews do not compile per pointer frame.
export default function useVenueStructure({projectId,geometry,onSave,onReady,onRoomTransform,onRoomDragPreview,active,enabled=active,stageRef,viewRef,handActive,onSelect,onToolChange,previewRequest,autoSave=true,cacheEnabled=true,structuralOnly=false,initialUnderlay=false,tourEnabled=true,tourEntry='none'}) {
  const sequence=useRef(0),sourceRef=useRef(geometry),projectRef=useRef(projectId),dirtyRef=useRef(false),onSaveRef=useRef(onSave),onSelectRef=useRef(onSelect),onRoomTransformRef=useRef(onRoomTransform),onRoomDragPreviewRef=useRef(onRoomDragPreview),saveQueue=useRef(Promise.resolve()),normalized=useRef('');
  onSaveRef.current=onSave;onSelectRef.current=onSelect;onRoomTransformRef.current=onRoomTransform;onRoomDragPreviewRef.current=onRoomDragPreview;sourceRef.current=geometry;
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
  const [panelTab,setPanelTab]=useState('draw');
  const panelScrollRef=useRef(null);
  const [panelEdges,setPanelEdges]=useState({top:false,bottom:false});
  const [notices,setNotices]=useState([]);
  const noticeTimers=useRef({});
  const dismissNotice=useCallback(id=>{
    setNotices(list=>list.filter(n=>n.id!==id));
    if(noticeTimers.current[id]){clearTimeout(noticeTimers.current[id]);delete noticeTimers.current[id];}
  },[]);
  // Canvas-level notices. Errors stay until dismissed; progress notes expire.
  const pushNotice=useCallback(({id,message,variant='info',sticky=false})=>{
    if(!message)return;
    setNotices(list=>[...list.filter(n=>n.id!==id),{id,message,variant,sticky}].slice(-3));
    if(noticeTimers.current[id]){clearTimeout(noticeTimers.current[id]);delete noticeTimers.current[id];}
    if(!sticky)noticeTimers.current[id]=setTimeout(()=>dismissNotice(id),3600);
  },[dismissNotice]);
  const syncPanelEdges=useCallback(()=>{
    const el=panelScrollRef.current;if(!el)return;
    const top=el.scrollTop>0,bottom=Math.ceil(el.scrollTop+el.clientHeight)<el.scrollHeight;
    setPanelEdges(prev=>prev.top===top&&prev.bottom===bottom?prev:{top,bottom});
  },[]);
  useEffect(()=>()=>{Object.values(noticeTimers.current).forEach(clearTimeout);},[]);
  useEffect(()=>{
    if(error)pushNotice({id:'venue-error',message:error,variant:'error',sticky:true});
    else dismissNotice('venue-error');
  },[error,pushNotice,dismissNotice]);
  useEffect(()=>{
    if(pending||saving)pushNotice({id:'venue-status',message:'Validating venue…',variant:'info'});
  },[pending,saving,pushNotice]);
  useEffect(()=>{
    if(panelScrollRef.current){panelScrollRef.current.scrollTop=0;syncPanelEdges();}
  },[panelTab,syncPanelEdges]);
  /* Guided tour: overlay only. It switches the panel tab to match the step and
     restores the tab plus scroll position when it closes. */
  const TOUR_SEEN_KEY='venflo.venueTour.seen';
  const [tourOpen,setTourOpen]=useState(false);
  const [tourPrompt,setTourPrompt]=useState(false);
  const tourRestore=useRef(null);
  const markTourSeen=useCallback(()=>{try{window.localStorage.setItem(TOUR_SEEN_KEY,'1');}catch{/* storage may be disabled */}},[]);
  useEffect(()=>{
    if(!tourEnabled)return;
    try{if(window.localStorage.getItem(TOUR_SEEN_KEY)!=='1')setTourPrompt(true);}catch{/* storage may be disabled */}
  },[tourEnabled]);
  const startTour=useCallback(()=>{
    markTourSeen();setTourPrompt(false);
    tourRestore.current={tab:panelTab,scrollTop:panelScrollRef.current?.scrollTop??0};
    setTourOpen(true);
  },[markTourSeen,panelTab]);
  const dismissTourPrompt=useCallback(()=>{markTourSeen();setTourPrompt(false);},[markTourSeen]);
  const finishTour=useCallback(()=>{
    setTourOpen(false);
    const saved=tourRestore.current;
    tourRestore.current=null;
    if(!saved)return;
    setPanelTab(saved.tab);
    window.setTimeout(()=>{if(panelScrollRef.current)panelScrollRef.current.scrollTop=saved.scrollTop;},0);
  },[setPanelTab]);
  const [elementSearch,setElementSearch]=useState('');
  const [elementCollapsed,setElementCollapsed]=useState({rooms:false,walls:false,openings:false,features:false});
  const [advancedOpen,setAdvancedOpen]=useState(false);
  const [renamingElement,setRenamingElement]=useState(null);
  const [hoverElement,setHoverElement]=useState(null);
  const saveTimer=useRef(null),pendingSave=useRef(null);
  const leaving=useRef(null),released=useRef(null);leaving.current={draft,projectId,onSave};
  const [preset,setPreset]=useState({width:6,height:4});
  const areaRef=useRef(null);
  const [placement,setPlacement]=useState(null),placementFrame=useRef(null),gestureJob=useRef(null);
  const graph=draft?.floorplan;
  const elementFaces=useMemo(()=>graph?roomFaces(graph):[],[graph]);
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
    if(!draft||(!enabled&&!dirtyRef.current)||points.length>0)return;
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
  },[draft,projectId,enabled,saveResult,autoSave,points.length]);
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
  const fitDraftBounds=(baseWidth,baseHeight,next)=>{
    const xs=(next.nodes||[]).map(n=>n.x),ys=(next.nodes||[]).map(n=>n.y);
    const dx=xs.length?Math.max(0,-Math.min(0,...xs)):0,dy=ys.length?Math.max(0,-Math.min(0,...ys)):0;
    const shifted=dx>0||dy>0?transformPlan(next,{dx,dy}):next;
    const sxs=(shifted.nodes||[]).map(n=>n.x),sys=(shifted.nodes||[]).map(n=>n.y);
    return {
      width:Math.max(baseWidth+dx,...sxs),
      height:Math.max(baseHeight+dy,...sys),
      floorplan:shifted,
    };
  };
  const commitGraph=next=>commit({...draft,...fitDraftBounds(draft.width,draft.height,next)});
  // Canvas gestures are validated once on release. Invalid gestures never enter
  // history or persistence; numeric/drawing drafts can still be corrected.
  const applyGesture=async(next,roomTransform=null)=>{
    const revision=++sequence.current;setPending(true);setError('');
    const proposed={...draft,...fitDraftBounds(draft.width,draft.height,next)};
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
    const stage=stageRef.current,rel=stage?.getRelativePointerPosition?.();
    const point=rel?[rel.x/SCALE,rel.y/SCALE].map(n=>Math.max(0,Math.min(500,n))):(()=>{
      const p=stage?.getPointerPosition?.();if(!p)return[0,0];const v=viewRef.current;
      return [(p.x-v.x)/(v.zoom/100*SCALE),(p.y-v.y)/(v.zoom/100*SCALE)].map(n=>Math.max(0,Math.min(500,n)));
    })();
    return snap?snapPoint(graph,point,{tolerance:8/(viewRef.current.zoom/100*SCALE),origin:points.at(-1),orthogonal:tool==='wall'&&(event?.evt?.shiftKey?!ortho:ortho)}):point;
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
    if(tool==='arc'){
      if(points.length===0){setPoints([p]);return;}
      if(points.length===1){if(Math.hypot(p[0]-points[0][0],p[1]-points[0][1])>=.1)setPoints([points[0],p]);return;}
      const rawCurve=pointer(event,false);
      const next=addArcWall(graph,points[0],points[1],rawCurve);
      if(next!==graph)commit({...draft,floorplan:next});
      setPoints([]);cursor.current=null;return;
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
  const arcWalls=selection?.kind==='arc'?(graph?.walls.filter(w=>w.arc_id===selection.id)||[]):[];
  const selected=selection?.kind==='dimension'?graph?.dimensions[selection.id]:selection?.kind==='arc'?arcWalls[0]:graph?.[selectedList]?.find(x=>x.id===selection?.id);
  const wall=selection?.kind==='wall'?selected:null,ends=wall?wallEnds(graph,wall):null;
  const openingView=selection?.kind==='opening'?compiled?.boundary.architecture.openings.find(o=>o.id===selected?.id):null;
  const updateSelected=changes=>selection?.kind==='arc'?edit(g=>{g.walls.forEach(w=>{if(w.arc_id===selection.id)Object.assign(w,changes);});}):patch(selectedList,selected.id,changes);
  const setWallVector=(length,angle)=>{const r=angle*Math.PI/180;patch('nodes',wall.end,{x:ends[0].x+length*Math.cos(r),y:ends[0].y+length*Math.sin(r)});};
  const featureBounds=selected?.points?{x:Math.min(...selected.points.map(p=>p[0])),y:Math.min(...selected.points.map(p=>p[1])),w:Math.max(...selected.points.map(p=>p[0]))-Math.min(...selected.points.map(p=>p[0])),h:Math.max(...selected.points.map(p=>p[1]))-Math.min(...selected.points.map(p=>p[1]))}:null;
  const resizeFeature=changes=>{const b=featureBounds,n={...b,...changes};updateSelected({points:selected.points.map(([x,y])=>[n.x+(x-b.x)*n.w/b.w,n.y+(y-b.y)*n.h/b.h])});};
  const selectedRoom=selection?.kind==='space'?compiled?.boundary.architecture.spaces.find(s=>s.id===selection.id):null;
  const ring=selectedRoom?.polygon?.coordinates?.[0]||(selection?.kind==='space'&&graph?roomFaces(graph).find(f=>f.id===selection.id)?.ring:null)||[];
  const roomBounds=ring.length?{x:Math.min(...ring.map(p=>p[0])),y:Math.min(...ring.map(p=>p[1])),w:Math.max(...ring.map(p=>p[0]))-Math.min(...ring.map(p=>p[0])),h:Math.max(...ring.map(p=>p[1]))-Math.min(...ring.map(p=>p[1]))}:null;
  const resizeRoom=changes=>{
    if(!roomBounds)return;const box={...roomBounds,...changes},moves={};
    for(const n of graph.nodes)if(ring.some(p=>Math.hypot(p[0]-n.x,p[1]-n.y)<.01))moves[n.id]={x:box.x+(n.x-roomBounds.x)*box.w/roomBounds.w,y:box.y+(n.y-roomBounds.y)*box.h/roomBounds.h};
    const next=moveNodes(graph,moves);const meta=next.spaces.find(s=>s.id===selection.id);
    if(meta)meta.seed=[box.x+(meta.seed[0]-roomBounds.x)*box.w/roomBounds.w,box.y+(meta.seed[1]-roomBounds.y)*box.h/roomBounds.h];commitGraph(next);
  };
  const deleteSelected=(target=selection)=>{
    try{
      const next=target?.kind==='space'?removeRoom(graph,target.id):removeEntity(graph,target);
      if(target?.kind==='wall'){
        const w=graph.walls.find(w=>w.id===target.id),[a,b]=wallEnds(graph,w),length=Math.hypot(b.x-a.x,b.y-a.y),mid=[(a.x+b.x)/2,(a.y+b.y)/2],normal=[-(b.y-a.y)/length,(b.x-a.x)/length];
        const adjacent=[1,-1].map(sign=>compiled?.boundary.architecture.spaces.find(s=>pointInMesh([mid[0]+normal[0]*sign*.01,mid[1]+normal[1]*sign*.01],s.polygon)));
        if(adjacent[0]&&adjacent[1]&&adjacent[0].id!==adjacent[1].id){
          const[keep,drop]=adjacent,meta=next.spaces.find(s=>s.id===keep.id);
          if(meta){meta.name=`${keep.name} + ${drop.name}`;if(keep.use!==drop.use){meta.use='support';meta.active=false;}}
          next.spaces=next.spaces.filter(s=>s.id!==drop.id);next.groups=next.groups.map(g=>({...g,members:[...new Set(g.members.map(id=>id===drop.id?keep.id:id))]}));if(next.target_space_id===drop.id)next.target_space_id=keep.id;
          setSelection({kind:'space',id:keep.id});
        }else setSelection(null);
      }else setSelection(null);
      if(target?.kind==='space')commitGesture(next);else commitGraph(next);
    }catch(e){setError(e?.message||String(e));}
  };

  const pointerMove=e=>{if(tool.startsWith('room-')){const p=pointer(e);if(placementFrame.current===null)placementFrame.current=requestAnimationFrame(()=>{placementFrame.current=null;setPlacement(p);});}else if(points.length){cursor.current=pointer(e,tool!=='arc'||points.length<2);const previewPts=tool==='arc'&&points.length===2?arcPoints(points[0],points[1],cursor.current):[...points,cursor.current];cursorLine.current?.points(previewPts.flatMap(([x,y])=>[x*SCALE,y*SCALE]));cursorLine.current?.getLayer()?.batchDraw();}};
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
  const sceneCallbacksRef = useRef({});
  sceneCallbacksRef.current = {
    onSelect: selectEntity,
    onLive: autoSave ? (geometry) => sendProjectPreview(projectId, geometry) : undefined,
    onCommit: commitGesture,
    onRoomDragPreview: onRoomDragPreviewRef.current,
    onMeasure: (metric) => {
      if (areaRef.current && metric) {
        areaRef.current.textContent = `${metric.approx ? '≈ ' : ''}${metric.area.toFixed(2)} m² usable floor. Shared corners move with connected walls.`;
      }
    },
  };
  const handleSceneSelect = useCallback((...args) => sceneCallbacksRef.current.onSelect?.(...args), []);
  const handleSceneLive = useCallback((...args) => sceneCallbacksRef.current.onLive?.(...args), []);
  const handleSceneCommit = useCallback((...args) => sceneCallbacksRef.current.onCommit?.(...args), []);
  const handleSceneRoomDragPreview = useCallback((...args) => sceneCallbacksRef.current.onRoomDragPreview?.(...args), []);
  const handleSceneMeasure = useCallback((...args) => sceneCallbacksRef.current.onMeasure?.(...args), []);
  const sceneZoom = viewRef.current.zoom;
  const sceneEditable = active || Boolean(selection);
  const scene = useMemo(() => (
    <VenueStructureScene
      graph={graph}
      compiled={compiled}
      draft={draft}
      selection={selection}
      hoverSelection={hoverElement}
      onSelect={handleSceneSelect}
      onLive={autoSave ? handleSceneLive : undefined}
      onCommit={handleSceneCommit}
      onRoomDragPreview={onRoomDragPreview ? handleSceneRoomDragPreview : undefined}
      onError={setError}
      onMeasure={handleSceneMeasure}
      tool={tool}
      editable={sceneEditable}
      handActive={handActive}
      labels={labels}
      dimensions={dimensions}
      underlay={underlay}
      image={image}
      opacity={opacity}
      cursorLine={cursorLine}
      points={points}
      cursor={cursor}
      zoom={sceneZoom}
      preset={preset}
      placement={placement}
    />
  ), [
    graph, compiled, draft, selection, hoverElement, autoSave, onRoomDragPreview,
    handleSceneSelect, handleSceneLive, handleSceneCommit, handleSceneRoomDragPreview, handleSceneMeasure,
    tool, sceneEditable, handActive, labels, dimensions, underlay, image, opacity,
    cursorLine, points, cursor, sceneZoom, preset, placement,
  ]);
  const commitElementRename=(kind,id,value)=>{
    if(!value.trim()){setRenamingElement(null);return;}
    const list={space:'spaces',wall:'walls',opening:'openings',feature:'features'}[kind];
    if(list)patch(list,id,{name:value.trim()});
    setRenamingElement(null);
  };
  const deleteElementRow=(kind,id)=>{
    if(!window.confirm(`Delete this ${kind==='space'?'room':kind}?`))return;
    const target={kind,id};
    setSelection(target);
    deleteSelected(target);
  };
  const elementRowKeyDown=event=>{
    if(event.key==='ArrowDown'||event.key==='ArrowUp'){
      event.preventDefault();
      const list=event.currentTarget.closest('[data-element-list]');
      const rows=list?[...list.querySelectorAll('[data-element-row]')]:[];
      const index=rows.indexOf(event.currentTarget);
      rows[Math.max(0,Math.min(rows.length-1,index+(event.key==='ArrowDown'?1:-1)))]?.focus();
    }else if(event.key==='Enter'||event.key===' '){event.preventDefault();event.currentTarget.click();}
  };
  const elementQuery=elementSearch.trim().toLowerCase();
  const elementSpaces=(graph?.spaces||[]).filter(space=>!elementQuery||(space.name||'').toLowerCase().includes(elementQuery));
  const elementWalls=[];const seenArcs=new Set();
  (graph?.walls||[]).forEach((wall,index)=>{
    if(wall.arc_id){
      if(seenArcs.has(wall.arc_id))return;
      seenArcs.add(wall.arc_id);
      const segs=(graph?.walls||[]).filter(w=>w.arc_id===wall.arc_id);
      const total=segs.reduce((sum,w)=>{const[a,b]=wallEnds(graph,w);return sum+(a&&b?Math.hypot(b.x-a.x,b.y-a.y):0);},0);
      const name=wall.name||`Arc ${seenArcs.size}`;
      if(!elementQuery||`${name} arc curve wall`.toLowerCase().includes(elementQuery))elementWalls.push({kind:'arc',id:wall.arc_id,wall,name,length:total});
      return;
    }
    if(!elementQuery||`${wall.name||''} wall ${index+1} divider`.toLowerCase().includes(elementQuery))elementWalls.push({kind:'wall',id:wall.id,wall,name:wall.name||`${wall.kind==='movable'?'Divider':'Wall'} ${index+1}`,length:null});
  });
  const elementOpenings=(graph?.openings||[]).filter((opening,index)=>!elementQuery||`${opening.name||''} ${opening.kind} ${opening.type||''} ${index+1}`.toLowerCase().includes(elementQuery));
  const elementFeatures=(graph?.features||[]).filter(feature=>!elementQuery||`${feature.name||''} ${feature.kind}`.toLowerCase().includes(elementQuery));
  const tabIndex={draw:0,elements:1,plan:2}[panelTab]||0;
  const toolGlyph=id=>({select:<path d="M6 4l12 7-5 1.7L10.4 18z" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>,
    wall:<path d="M4 17h16M6 17V8M18 17V8M6 8h12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>,
    arc:<><path d="M5 18C5 9 19 9 19 18" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/><circle cx="5" cy="18" r="1.5" fill="currentColor"/><circle cx="19" cy="18" r="1.5" fill="currentColor"/></>,
    space:<path d="M4 5h16v14H4z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/>,
    column:<><circle cx="12" cy="9" r="2.6" stroke="currentColor" strokeWidth="1.6"/><path d="M11 12v6M9 19h6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></>,
    door:<path d="M6 20V5h11v15M9 20V9h5v11" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>,
    'double-door':<path d="M4 20V6h6v14M20 20V6h-6v14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>,
    window:<path d="M4 8h16v8H4zM12 8v8" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/>,
    passage:<path d="M4 17h16M8 17V6M16 17V6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/>,
    obstacle:<path d="M4 18h4v-4h4v-4h4V6h4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>,
    stage:<path d="M4 18h16M6 18v-7h12v7M9 11V6h6v5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>,
    ramp:<path d="M4 18h16L4 8z" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>,
    dimension:<path d="M4 12h16M4 8v8M20 8v8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/>,
    feature:<rect x="5" y="5" width="14" height="14" rx="2" stroke="currentColor" strokeWidth="1.6"/>}[id]
    ||<circle cx="12" cy="12" r="6" stroke="currentColor" strokeWidth="1.6"/>);
  const glyph=(id,size=14)=><svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">{toolGlyph(id)}</svg>;
  const actionIcons={
    rename:<path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3zM13.5 7.5l3 3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/>,
    trash:<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/>,
    locked:<><rect x="5" y="11" width="14" height="9" rx="2" stroke="currentColor" strokeWidth="1.7"/><path d="M8 11V8a4 4 0 0 1 8 0v3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/></>,
    unlocked:<><rect x="5" y="11" width="14" height="9" rx="2" stroke="currentColor" strokeWidth="1.7"/><path d="M8 11V8a4 4 0 0 1 7-2.6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/></>,
  };
  const actionButton=(icon,label,handler,extra='')=><button type="button" title={label} aria-label={label} onClick={event=>{event.stopPropagation();handler();}}
    className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors ${extra}`}>
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">{actionIcons[icon]}</svg>
  </button>;
  const rowIcon=(id,selected)=><span className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg transition-colors ${selected?'bg-white text-venflo-blue':'bg-venflo-bg text-venflo-text-soft'}`}>{glyph(id,14)}</span>;
  const emptyRow=text=><div className="mx-1 mt-1 rounded-lg border border-dashed border-venflo-border px-3 py-3 text-center text-[11.5px] text-venflo-text-soft">{text}</div>;
  const listHeader=(key,label,count,open)=><button type="button" onClick={()=>setElementCollapsed(c=>({...c,[key]:!c[key]}))} aria-expanded={open}
    className="group flex w-full items-center justify-between gap-2 rounded-lg px-1.5 py-2 text-left transition-colors hover:bg-venflo-bg">
    <span className="flex min-w-0 items-center gap-2">
      <span className={`truncate text-[13px] font-bold transition-colors ${open?'text-venflo-blue':'text-venflo-text'}`}>{label}</span>
      <span className="rounded-full bg-venflo-bg px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-venflo-text-soft">{count}</span>
    </span>
    <span className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-venflo-text-soft transition-transform duration-200 group-hover:bg-venflo-navy-tint group-hover:text-venflo-blue ${open?'rotate-180':''}`} aria-hidden="true">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
    </span>
  </button>;
  const collapseBody=(open,children)=><div className={`grid transition-[grid-template-rows] duration-200 ease-out ${open?'grid-rows-[1fr]':'grid-rows-[0fr]'}`}>
    <div className="overflow-hidden" inert={!open}>{children}</div>
  </div>;
  const toolTile=(id,label)=><button key={id} type="button" onClick={()=>chooseTool(id)} aria-pressed={tool===id} title={label}
    className={`flex min-h-20 flex-col items-center justify-start gap-1.5 rounded-xl border px-1 py-2.5 text-[10.5px] font-semibold leading-tight transition-[background-color,color,border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-sm active:translate-y-0 active:shadow-none ${tool===id?(id==='select'?'border-venflo-blue bg-venflo-blue text-white':'venue-tool-armed border-venflo-blue bg-venflo-blue text-white'):'border-venflo-border bg-white text-venflo-text hover:border-venflo-blue/40'}`}>
    <span className="flex h-5 items-center justify-center" aria-hidden="true">{glyph(id,18)}</span>
    <span className="w-full text-center">{label}</span>
  </button>;
  const Kbd=({children})=><kbd className="mx-0.5 inline-flex items-center rounded border border-amber-300/45 bg-amber-300/20 px-1.5 py-0.5 font-mono text-[11px] font-bold leading-none text-amber-200">{children}</kbd>;
  const hint=!active?null:tool.startsWith('room-')?<>Click the canvas to place the room beside an existing room, or inside the venue. <Kbd>Esc</Kbd> cancels.</>
    :tool==='arc'?(points.length===0?<>Click the start point of the curved wall. <Kbd>Esc</Kbd> cancels.</>:points.length===1?<>Click the end point of the curved wall. <Kbd>Esc</Kbd> cancels.</>:<>Move to curve the wall, then click to place. <Kbd>Esc</Kbd> cancels.</>)
    :points.length?<>Click the next point. <Kbd>Enter</Kbd> finishes · <Kbd>Esc</Kbd> cancels.</>
      :tool!=='select'?(['wall','obstacle','ramp'].includes(tool)?<>Click points on the canvas. <Kbd>Enter</Kbd> finishes · <Kbd>Esc</Kbd> cancels.</>:<>Click the canvas to place it. <Kbd>Esc</Kbd> cancels.</>)
        :selection?(['space','node','opening','feature'].includes(selection.kind)?<>Drag to edit · <Kbd>Arrows</Kbd> nudge (<Kbd>Shift</Kbd> = 1 m) · <Kbd>Delete</Kbd> removes · <Kbd>Esc</Kbd> deselects.</>
          :selection.kind==='wall'?<>Drag wall to edit · <Kbd>Delete</Kbd> removes · <Kbd>Esc</Kbd> deselects.</>
            :<><Kbd>Delete</Kbd> removes · <Kbd>Esc</Kbd> deselects.</>):null;
  const overlays=<div className="pointer-events-none absolute inset-0 z-40">
    <div className="absolute inset-x-0 top-4 flex flex-col items-center gap-2 px-4">
      {notices.map(notice=><div key={notice.id} role={notice.variant==='error'?'alert':'status'}
        className={`venue-toast pointer-events-auto flex w-full max-w-md items-start gap-2.5 rounded-xl border bg-white px-4 py-3 text-[12px] leading-relaxed shadow-lg ${notice.variant==='error'?'border-venflo-red/25 text-venflo-gray-900':'border-venflo-border text-venflo-text-soft'}`}>
        <span className={`mt-0.5 flex-shrink-0 ${notice.variant==='error'?'text-venflo-red':'text-venflo-text-soft'}`} aria-hidden="true">
          {notice.variant==='error'?<IconAlertCircle size={14}/>:<IconInfo size={14}/>}
        </span>
        <div className="min-w-0 flex-1">
          <p>{notice.message}</p>
          {notice.variant==='error'&&autoSave&&dirty&&<button type="button" onClick={save} disabled={pending||saving}
            className="mt-1.5 text-[12px] font-semibold text-venflo-blue transition-colors hover:text-venflo-blue-light disabled:opacity-50">Retry saving valid changes</button>}
        </div>
        <button type="button" onClick={()=>dismissNotice(notice.id)} aria-label="Dismiss message"
          className="-mr-1.5 -mt-1.5 flex-shrink-0 rounded-md p-1 text-venflo-text-soft transition-colors hover:bg-venflo-bg hover:text-venflo-text">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
        </button>
      </div>)}
    </div>
    {hint&&<div className="venue-overlay-hint" aria-live="polite"><p className="venue-hint pointer-events-none flex flex-wrap items-center justify-center gap-1 rounded-full border border-venflo-blue/40 bg-[#1B2B44]/95 px-4 py-2 text-center text-[12px] font-medium text-white shadow-xl backdrop-blur-sm">{hint}</p></div>}
  </div>;
  const tour={open:tourOpen,prompt:tourPrompt,start:startTour,finish:finishTour,dismissPrompt:dismissTourPrompt,
    node:tourOpen?<VenueTour activeTab={panelTab} onRequestTab={setPanelTab} onFinish={finishTour}/>:null};
  const panel=<div className="flex flex-1 min-h-0 flex-col bg-white">
    <div className="shrink-0 border-b border-venflo-border px-4 pb-3 pt-3.5">
      <div role="tablist" aria-label="Venue structure sections" className="relative rounded-lg bg-venflo-bg p-1">
        <div aria-hidden="true" className="pointer-events-none absolute inset-1 grid grid-cols-3">
          <span className="col-start-1 row-start-1 rounded-md bg-white shadow-sm transition-transform duration-200 ease-out" style={{transform:`translateX(${tabIndex*100}%)`}} />
        </div>
        <div className="relative grid grid-cols-3">
          {[['draw','Draw'],['elements','Elements'],['plan','Plan']].map(([key,label])=><button key={key} type="button" role="tab" aria-selected={panelTab===key} data-tour={`venue-tab-${key}`} onClick={()=>setPanelTab(key)}
            className={`rounded-md px-1 py-1.5 text-[11px] font-semibold transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue ${panelTab===key?'text-venflo-blue':'text-venflo-text-soft hover:text-venflo-text'}`}>{label}</button>)}
        </div>
      </div>
    </div>
    <div ref={panelScrollRef} onScroll={syncPanelEdges} className="venue-panel-scroll min-h-0 flex-auto overflow-y-auto overflow-x-hidden px-4 py-4">
      {panelEdges.top&&<div className="venue-panel-fade-top" aria-hidden="true" />}
      <div data-active={panelTab==='draw'} className="venue-tab-panel space-y-4">
        <PanelSection label="Add room" tourId="venue-add-room">
          <div className="grid grid-cols-4 gap-2">
            {['square','l','u','t'].map(shape=><button type="button" key={shape} draggable onDragStart={e=>{e.dataTransfer.setData('application/venflo-room',shape);e.dataTransfer.effectAllowed='copy';}} aria-pressed={tool===`room-${shape}`} onClick={()=>{chooseTool(`room-${shape}`);setSelection(null);}}
              className={`flex min-h-20 flex-col items-center justify-start gap-1.5 rounded-xl border px-1 py-2.5 text-[11px] font-semibold transition-[background-color,color,border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-sm active:translate-y-0 active:shadow-none ${tool===`room-${shape}`?'border-venflo-blue bg-venflo-navy-tint text-venflo-blue shadow-sm':'border-venflo-border bg-white text-venflo-text hover:border-venflo-blue/40'}`}>
              <RoomIcon shape={shape} /><span className="w-full text-center leading-tight">{shape==='square'?'Rectangle':`${shape.toUpperCase()}-shape`}</span>
            </button>)}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Room width" unit="m" value={preset.width} min={1} onChange={width=>setPreset(p=>({...p,width}))} />
            <Field label="Room length" unit="m" value={preset.height} min={1} onChange={height=>setPreset(p=>({...p,height}))} />
          </div>
          <p className="text-[11px] leading-relaxed text-venflo-text-soft">Drag a room onto the canvas, or choose a shape and click to place it.</p>
        </PanelSection>
        <PanelSection label="Structure" tourId="venue-tools-structure"><div className="grid grid-cols-4 gap-2" role="toolbar" aria-label="Structure tools">{tools.filter(([id])=>['wall','arc','column'].includes(id)).map(([id,label])=>toolTile(id,label))}</div></PanelSection>
        <PanelSection label="Openings" tourId="venue-tools-openings"><div className="grid grid-cols-4 gap-2" role="toolbar" aria-label="Openings tools">{tools.filter(([id])=>['door','double-door','window','passage'].includes(id)).map(([id,label])=>toolTile(id,label))}</div></PanelSection>
      </div>
      <div data-active={panelTab==='elements'} className="venue-tab-panel">
        <div className="space-y-4">
          {selection&&(selected||selection?.kind==='dimension')&&<div className="space-y-4 rounded-xl border border-venflo-blue/30 bg-venflo-blue-tint/50 p-3.5 shadow-sm ring-1 ring-venflo-blue/10">
          {selected&&selection?.kind==='node'&&<PanelSection label="Size & position"><Field label="X" unit="m" value={Number(selected.x.toFixed(2))} onChange={x=>updateSelected({x})} /><Field label="Y" unit="m" value={Number(selected.y.toFixed(2))} onChange={y=>updateSelected({y})} /><p className="text-[11px] leading-relaxed text-venflo-text-soft">Moving this junction moves every connected wall. Arrow keys nudge by 0.1 m; Shift by 1 m.</p></PanelSection>}
          {selected&&selection?.kind==='arc'&&<><PanelSection label="Size & position"><Field label="Thickness (m)" value={selected.thickness} onChange={thickness=>updateSelected({thickness})} step={.05} /><p className="text-[11px] leading-relaxed text-venflo-text-soft">{arcWalls.length} connected segments forming one curved wall.</p></PanelSection>
            <PanelSection label="Options"><Field label="Wall type" value={selected.kind} onChange={kind=>updateSelected({kind,state:'deployed'})}><option value="fixed">Fixed wall</option><option value="movable">Movable divider</option></Field>{selected.kind==='movable'&&<Field label="Divider state" value={selected.state} onChange={state=>updateSelected({state})}><option value="deployed">Deployed</option><option value="retracted">Retracted</option></Field>}</PanelSection></>}
          {wall&&<><PanelSection label="Size & position"><Field label="Length (m)" disabled={Boolean(wall.length_locked)} value={Number(Math.hypot(ends[1].x-ends[0].x,ends[1].y-ends[0].y).toFixed(3))} onChange={l=>setWallVector(l,Math.atan2(ends[1].y-ends[0].y,ends[1].x-ends[0].x)*180/Math.PI)} /><Field label="Angle (°)" disabled={Boolean(wall.position_locked)} value={Number((Math.atan2(ends[1].y-ends[0].y,ends[1].x-ends[0].x)*180/Math.PI).toFixed(2))} onChange={a=>setWallVector(Math.hypot(ends[1].x-ends[0].x,ends[1].y-ends[0].y),a)} /><Field label="Thickness (m)" value={wall.thickness} onChange={thickness=>updateSelected({thickness})} step={.05} /></PanelSection>
            <PanelSection label="Options"><Toggle label="Lock wall length" value={wall.length_locked} onChange={length_locked=>updateSelected({length_locked,locked_length:length_locked?Math.hypot(ends[1].x-ends[0].x,ends[1].y-ends[0].y):undefined})} /><Toggle label="Lock wall position" value={wall.position_locked} onChange={position_locked=>updateSelected({position_locked,locked_line:position_locked?ends.map(n=>[n.x,n.y]):undefined})} /><p className="text-[11px] leading-relaxed text-venflo-text-soft">Length lock keeps the span fixed. Position lock keeps the wall on its current line; corners can slide along it.</p><Field label="Wall type" value={wall.kind} onChange={kind=>updateSelected({kind,state:'deployed'})}><option value="fixed">Fixed wall</option><option value="movable">Movable divider</option></Field>{wall.kind==='movable'&&<Field label="Divider state" value={wall.state} onChange={state=>updateSelected({state})}><option value="deployed">Deployed</option><option value="retracted">Retracted</option></Field>}<p className="text-[11px] leading-relaxed text-venflo-text-soft">{wall.alignment==='outside'?'Interior face reference (converted legacy wall).':'Wall measurements reference the centreline.'}</p></PanelSection>
            <PanelSection label="Actions"><div className="flex flex-wrap gap-2"><Button onClick={()=>{try{commit({...draft,floorplan:splitWall(graph,wall.id)});}catch(e){setError(e?.message||String(e));}}}>Add corner at midpoint</Button><Button onClick={()=>{try{commit({...draft,floorplan:joinWall(graph,wall.id)});}catch(e){setError(e?.message||String(e));}}}>Join collinear</Button><Button onClick={()=>edit(g=>{const old=wallEnds(g,wall),offset=.5,newA={...old[0],id:uid('node'),y:old[0].y+offset},newB={...old[1],id:uid('node'),y:old[1].y+offset};g.nodes.push(newA,newB);g.walls.push({...wall,id:uid('wall'),start:newA.id,end:newB.id,length_locked:false,position_locked:false});})}>Duplicate</Button></div></PanelSection></>}
          {selected&&selection?.kind==='opening'&&<><PanelSection label="Size & position"><div className="grid grid-cols-2 gap-2"><Field label="Width" unit="m" value={Number(Number(selected.width).toFixed(2))} onChange={width=>updateSelected({width})} /><Field label="Position on wall" unit="m" value={Number(Number(selected.position).toFixed(2))} onChange={position=>updateSelected({position})} /></div><p className="text-[11px] leading-relaxed text-venflo-text-soft">Position is measured from the wall’s start to the center.</p></PanelSection>
            <PanelSection label="Behavior"><Field label="Opening" value={selected.kind} onChange={kind=>updateSelected({kind})}>{['door','window','passage'].map(x=><option key={x}>{x}</option>)}</Field><Field label="Operating role" value={selected.type} onChange={type=>updateSelected({type})}>{['standard','entrance','exit'].map(x=><option key={x}>{x}</option>)}</Field>{selected.kind==='door'&&<><Field label="Door style" value={selected.style} onChange={style=>updateSelected({style})}>{['single','double','sliding'].map(x=><option key={x}>{x}</option>)}</Field><Field label="Hinge" value={selected.hinge} onChange={hinge=>updateSelected({hinge})}>{['left','right'].map(x=><option key={x}>{x}</option>)}</Field><Field label="Swing" value={selected.swing} onChange={swing=>updateSelected({swing})}>{['inward','outward'].map(x=><option key={x}>{x}</option>)}</Field></>}</PanelSection>
            <PanelSection label="Options"><Toggle label="Available during event" value={selected.usable} onChange={usable=>updateSelected({usable})} /><p className="text-[11px] leading-relaxed text-venflo-text-soft">{openingView?.external?'Exterior discharge opening.':'Internal connection; this never counts as a final exit.'}</p></PanelSection></>}
          {selected&&selection?.kind==='space'&&<><PanelSection label="Size & position">{roomBounds&&<div className="grid grid-cols-2 gap-2"><Field label="Room width (m)" value={Number(roomBounds.w.toFixed(3))} onChange={w=>resizeRoom({w})} /><Field label="Room depth (m)" value={Number(roomBounds.h.toFixed(3))} onChange={h=>resizeRoom({h})} /></div>}<p ref={areaRef} className="text-[11px] leading-relaxed text-venflo-text-soft">{selectedRoom?.area!=null?`${selectedRoom.area.toFixed(2)} m² usable floor.`:'Calculating usable floor…'} Shared corners move with connected walls.</p></PanelSection>
            <PanelSection label="Behavior"><Field label="Original room name" type="text" value={selected.name} onChange={name=>updateSelected({name})} /><Field label="Use" value={selected.use} onChange={use=>updateSelected({use,active:!['support','outdoor'].includes(use)})}>{['event','foyer','corridor','support','outdoor'].map(x=><option key={x}>{x}</option>)}</Field></PanelSection>
            <PanelSection label="Options"><Toggle label="Include in event floor" value={selected.active} onChange={active=>updateSelected({active})} /><p className="text-[11px] leading-relaxed text-venflo-text-soft">Outdoor spaces remain drawing context. Support rooms are excluded by default.</p></PanelSection></>}
          {selected&&selection?.kind==='feature'&&<><PanelSection label="Size & position"><Field label="Name" type="text" value={selected.name} onChange={name=>updateSelected({name})} /><Field label="Type" value={selected.kind} onChange={kind=>updateSelected({kind,walkable:kind==='ramp'?selected.walkable:false})}>{[['column','Column'],['pier','Wall pier'],['obstacle','Obstacle / stairs'],['stage','Stage'],['ramp','Ramp']].map(([val,lbl])=><option key={val} value={val}>{lbl}</option>)}</Field><div className="grid grid-cols-2 gap-2"><Field label="Width" unit="m" value={Number(featureBounds.w.toFixed(2))} onChange={w=>resizeFeature({w})} /><Field label="Length" unit="m" value={Number(featureBounds.h.toFixed(2))} onChange={h=>resizeFeature({h})} /></div><div className="grid grid-cols-2 gap-2"><Field label="X" unit="m" value={Number(featureBounds.x.toFixed(2))} onChange={x=>resizeFeature({x})} /><Field label="Y" unit="m" value={Number(featureBounds.y.toFixed(2))} onChange={y=>resizeFeature({y})} /></div></PanelSection>
            <PanelSection label="Options">{['stage','ramp'].includes(selected.kind)&&<><Toggle label="Verified usable at this level" value={selected.walkable} onChange={walkable=>updateSelected({walkable})} /><p className="text-[11px] leading-relaxed text-venflo-text-soft">Enable only for verified 2D access. Ramp symbols do not certify accessibility.</p></>}</PanelSection>
            <PanelSection label="Actions"><Button onClick={()=>edit(g=>g.features.push({...clone(selected),id:uid('feature'),points:selected.points.map(([x,y])=>[x+1,y])}))}>Duplicate</Button></PanelSection></>}
          {selected&&selection?.kind==='dimension'&&<PanelSection label="Source"><Field label="Source dimension text / units" type="text" value={selected.text} onChange={text=>edit(g=>g.dimensions[selection.id].text=text)} /><Field label="Basis" value={selected.basis} onChange={basis=>edit(g=>g.dimensions[selection.id].basis=basis)}>{['drawing','estimated','edited'].map(x=><option key={x}>{x}</option>)}</Field></PanelSection>}
          <div className="flex items-center gap-2 border-t border-venflo-blue/15 pt-3">
            <button type="button" onClick={()=>deleteSelected()} className="flex-1 rounded-lg border border-venflo-red/30 bg-white px-2.5 py-2 text-xs font-semibold text-venflo-red transition-colors hover:bg-venflo-red-tint">Delete {selection.kind==='space'?'room':selection.kind}</button>
            <button type="button" onClick={()=>setSelection(null)} className="rounded-lg border border-venflo-border bg-white px-3 py-2 text-xs font-semibold text-venflo-text-soft transition-colors hover:bg-venflo-bg hover:text-venflo-text">Deselect</button>
          </div>
          </div>}
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-venflo-text-soft" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none"><circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.6"/><path d="M21 21l-4.3-4.3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>
            </span>
            <input value={elementSearch} onChange={e=>setElementSearch(e.target.value)} placeholder="Search elements..." className="h-10 w-full rounded-lg border border-venflo-border bg-white pl-9 pr-3 text-[12.5px] text-venflo-text outline-none transition-[border-color,box-shadow] duration-150 hover:border-venflo-blue/40 focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/20" />
          </div>
          <p className="text-[11px] leading-relaxed text-venflo-text-soft">Click an element to select it. Drag on the canvas to edit.</p>
          <div data-element-list className="space-y-3">
            <section className="venue-section">
              {listHeader('rooms','Rooms',elementSpaces.length,!elementCollapsed.rooms)}
              {collapseBody(!elementCollapsed.rooms,<div className="mt-1 space-y-0.5">
                {elementSpaces.map(space=>{const selected=selection?.kind==='space'&&selection.id===space.id;const area=elementFaces.find(face=>face.id===space.id)?.area;return <div key={space.id} role="button" tabIndex={0} data-element-row onClick={()=>selectEntity({kind:'space',id:space.id})} onDoubleClick={()=>setRenamingElement({kind:'space',id:space.id,value:space.name||''})} onKeyDown={elementRowKeyDown} onMouseEnter={()=>setHoverElement({kind:'space',id:space.id})} onMouseLeave={()=>setHoverElement(null)} className={`group flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-venflo-blue ${selected?'bg-venflo-blue-tint':'hover:bg-venflo-bg'}`}>
                  {rowIcon('space',selected)}
                  <span className={`min-w-0 flex-1 truncate text-[12px] text-venflo-text ${selected?'font-semibold':'font-medium'}`}>{renamingElement?.kind==='space'&&renamingElement.id===space.id?<input autoFocus value={renamingElement.value} onClick={e=>e.stopPropagation()} onChange={e=>setRenamingElement(r=>({...r,value:e.target.value}))} onBlur={e=>commitElementRename('space',space.id,e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}if(e.key==='Escape')setRenamingElement(null);}} className="w-full rounded border border-venflo-blue px-1 py-0.5 text-[12px]" />:space.name||'Untitled room'}</span>
                  <span className="w-14 shrink-0 text-right text-[11px] tabular-nums text-venflo-text-soft">{area!=null?`${area.toFixed(1)} m²`:'—'}</span>
                  <span className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                    {actionButton('rename','Rename room',()=>setRenamingElement({kind:'space',id:space.id,value:space.name||''}),'text-venflo-text-soft hover:bg-venflo-navy-tint hover:text-venflo-blue')}
                    {actionButton('trash','Delete room',()=>deleteElementRow('space',space.id),'text-venflo-text-soft hover:bg-venflo-red-tint hover:text-venflo-red')}
                  </span>
                </div>;})}
                {elementSpaces.length===0&&emptyRow('No rooms match.')}
              </div>)}
            </section>
            <section className="venue-section">
              {listHeader('walls','Walls & partitions',elementWalls.length,!elementCollapsed.walls)}
              {collapseBody(!elementCollapsed.walls,<div className="mt-1 space-y-0.5">
                {elementWalls.map(item=>{const wall=item.wall;const selected=selection?.kind===item.kind&&selection.id===item.id;const[a,b]=wallEnds(graph,wall);const length=item.length??(a&&b?Math.hypot(b.x-a.x,b.y-a.y):null);const wallName=item.name;return <div key={`${item.kind}-${item.id}`} role="button" tabIndex={0} data-element-row onClick={()=>selectEntity({kind:item.kind,id:item.id})} onDoubleClick={()=>item.kind==='wall'&&setRenamingElement({kind:'wall',id:wall.id,value:wallName})} onKeyDown={elementRowKeyDown} onMouseEnter={()=>setHoverElement({kind:item.kind,id:item.id})} onMouseLeave={()=>setHoverElement(null)} className={`group flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-venflo-blue ${selected?'bg-venflo-blue-tint':'hover:bg-venflo-bg'}`}>
                  {rowIcon(item.kind,selected)}
                  <span className={`min-w-0 flex-1 truncate text-[12px] text-venflo-text ${selected?'font-semibold':'font-medium'}`}>{item.kind==='wall'&&renamingElement?.kind==='wall'&&renamingElement.id===wall.id?<input autoFocus value={renamingElement.value} onClick={e=>e.stopPropagation()} onChange={e=>setRenamingElement(r=>({...r,value:e.target.value}))} onBlur={e=>commitElementRename('wall',wall.id,e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}if(e.key==='Escape')setRenamingElement(null);}} className="w-full rounded border border-venflo-blue px-1 py-0.5 text-[12px]" />:wallName}</span>
                  <span className="w-14 shrink-0 text-right text-[11px] tabular-nums text-venflo-text-soft">{length!=null?`${length.toFixed(1)} m`:'—'}</span>
                  <span className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                    {item.kind==='wall'&&actionButton(wall.length_locked?'locked':'unlocked',wall.length_locked?`Unlock ${wallName}`:`Lock ${wallName}`,()=>patch('walls',wall.id,{length_locked:!wall.length_locked,locked_length:!wall.length_locked?(length??undefined):undefined}),wall.length_locked?'bg-venflo-blue-tint text-venflo-blue hover:bg-venflo-navy-tint':'text-venflo-text-soft hover:bg-venflo-navy-tint hover:text-venflo-blue')}
                    {item.kind==='wall'&&actionButton('rename','Rename '+wallName,()=>setRenamingElement({kind:'wall',id:wall.id,value:wallName}),'text-venflo-text-soft hover:bg-venflo-navy-tint hover:text-venflo-blue')}
                    {actionButton('trash','Delete '+wallName,()=>deleteElementRow(item.kind,item.id),'text-venflo-text-soft hover:bg-venflo-red-tint hover:text-venflo-red')}
                  </span>
                </div>;})}
                {elementWalls.length===0&&emptyRow('No walls or partitions match.')}
              </div>)}
            </section>
            <section className="venue-section">
              {listHeader('openings','Openings',elementOpenings.length,!elementCollapsed.openings)}
              {collapseBody(!elementCollapsed.openings,<div className="mt-1 space-y-0.5">
                {elementOpenings.map((opening,index)=>{const selected=selection?.kind==='opening'&&selection.id===opening.id;const name=`${opening.kind==='door'&&opening.type&&opening.type!=='standard'?`${opening.type} door`:`${opening.style||'single'} ${opening.kind}`} #${index+1}`;return <div key={opening.id} role="button" tabIndex={0} data-element-row onClick={()=>selectEntity({kind:'opening',id:opening.id})} onKeyDown={elementRowKeyDown} onMouseEnter={()=>setHoverElement({kind:'opening',id:opening.id})} onMouseLeave={()=>setHoverElement(null)} className={`group flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-venflo-blue ${selected?'bg-venflo-blue-tint':'hover:bg-venflo-bg'}`}>
                  {rowIcon('door',selected)}
                  <span className={`min-w-0 flex-1 truncate text-[12px] capitalize text-venflo-text ${selected?'font-semibold':'font-medium'}`}>{name}</span>
                  <span className="w-14 shrink-0 text-right text-[11px] tabular-nums text-venflo-text-soft">{Number(opening.width).toFixed(1)} m</span>
                  <span className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                    {actionButton('trash','Delete '+name,()=>deleteElementRow('opening',opening.id),'text-venflo-text-soft hover:bg-venflo-red-tint hover:text-venflo-red')}
                  </span>
                </div>;})}
                {elementOpenings.length===0&&emptyRow('No openings match.')}
              </div>)}
            </section>
            <section className="venue-section">
              {listHeader('features','Columns & fixtures',elementFeatures.length,!elementCollapsed.features)}
              {collapseBody(!elementCollapsed.features,<div className="mt-1 space-y-0.5">
                {elementFeatures.map(feature=>{const selected=selection?.kind==='feature'&&selection.id===feature.id;return <div key={feature.id} role="button" tabIndex={0} data-element-row onClick={()=>selectEntity({kind:'feature',id:feature.id})} onKeyDown={elementRowKeyDown} onMouseEnter={()=>setHoverElement({kind:'feature',id:feature.id})} onMouseLeave={()=>setHoverElement(null)} className={`group flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-venflo-blue ${selected?'bg-venflo-blue-tint':'hover:bg-venflo-bg'}`}>
                  {rowIcon('feature',selected)}
                  <span className={`min-w-0 flex-1 truncate text-[12px] text-venflo-text ${selected?'font-semibold':'font-medium'}`}>{feature.name||feature.kind}</span>
                  <span className="w-14 shrink-0 text-right text-[11px] tabular-nums text-venflo-text-soft">{feature.kind}</span>
                  <span className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                    {actionButton('trash','Delete '+(feature.name||feature.kind),()=>deleteElementRow('feature',feature.id),'text-venflo-text-soft hover:bg-venflo-red-tint hover:text-venflo-red')}
                  </span>
                </div>;})}
                {elementFeatures.length===0&&emptyRow('No columns or fixtures match.')}
              </div>)}
            </section>
          </div>
        </div>
      </div>
      <div data-active={panelTab==='plan'} className="venue-tab-panel space-y-4">
        <PanelSection label="Plan settings">
          <div className="space-y-2">
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-end gap-2">
              <label className="block">
                <span className="mb-1 block text-[11.5px] font-medium text-venflo-text-soft">Floor color</span>
                <input type="color" aria-label="Floor color" value={graph?.floor_color||'#FFFFFF'} onChange={event=>edit(g=>{g.floor_color=event.target.value;})}
                  className="h-9 w-9 cursor-pointer overflow-hidden rounded-lg border border-venflo-border bg-white p-0.5 transition-[border-color,box-shadow] duration-150 hover:border-venflo-blue/40 focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/20" />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11.5px] font-medium text-venflo-text-soft">Hex</span>
                <input type="text" aria-label="Hex" value={graph?.floor_color||'#FFFFFF'} onChange={event=>edit(g=>{g.floor_color=event.target.value;})}
                  className="h-9 w-full rounded-lg border border-venflo-border bg-white px-2.5 font-mono text-[12px] uppercase text-venflo-text outline-none transition-[border-color,box-shadow] duration-150 hover:border-venflo-blue/40 focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/20" />
              </label>
            </div>
            <div className="flex items-center gap-1.5" role="group" aria-label="Floor color presets">
              {[['#FFFFFF','White'],['#F5F2EB','Warm stone'],['#EDF1F5','Soft gray'],['#E8DDD0','Light wood'],['#D8E0EA','Slate']].map(([hex,name])=>{
                const activeColor=(graph?.floor_color||'#FFFFFF').toUpperCase()===hex;
                return <button key={hex} type="button" title={name} aria-label={`Floor color ${name}`} aria-pressed={activeColor} onClick={()=>edit(g=>{g.floor_color=hex;})}
                  className={`h-6 w-6 rounded-md border transition-transform hover:scale-105 ${activeColor?'border-venflo-blue ring-2 ring-venflo-blue/25':'border-venflo-border'}`} style={{backgroundColor:hex}} />;
              })}
            </div>
          </div>
          <div className="divide-y divide-venflo-border">
            <Toggle label="Auto-straighten walls" title="Hold Shift to draw at any angle" value={ortho} onChange={setOrtho} />
            <Toggle label="Show room labels" value={labels} onChange={setLabels} />
            <Toggle label="Show dimensions" value={dimensions} onChange={setDimensions} />
          </div>
          {!structuralOnly&&<Field label="Auto-Arrange area" ariaLabel="Auto Arrange target" value={graph?.target_space_id||''} onChange={target_space_id=>edit(g=>{g.target_space_id=target_space_id;})}><option value="">All active event spaces</option>{compiled?.floorplan.spaces.filter(s=>s.use==='event'&&s.active).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}{graph?.groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</Field>}
        </PanelSection>
        {graph?.reference&&<PanelSection label="Blueprint underlay">
          <div className="divide-y divide-venflo-border"><Toggle label="Show private reference image" value={underlay} onChange={setUnderlay} /></div>
          <Field label="Opacity" value={opacity} onChange={setOpacity} step={.05} />
          <div className="grid grid-cols-2 gap-2">{['x','y','width','height','rotation'].map(k=><Field key={k} label={`${k} ${k==='rotation'?'(°)':'(m)'}`} value={graph.reference[k]} onChange={v=>edit(g=>g.reference[k]=v)} />)}</div>
        </PanelSection>}
        <section className="venue-section space-y-2 border-t border-venflo-border pt-4">
          <button type="button" onClick={()=>setAdvancedOpen(v=>!v)} aria-expanded={advancedOpen}
            className="group flex w-full items-center justify-between gap-2 rounded-lg py-1 text-left transition-colors hover:text-venflo-blue">
            <span className="text-[13px] font-bold text-venflo-text group-hover:text-venflo-blue">Move / rotate whole plan</span>
            <span className={`flex h-6 w-6 items-center justify-center rounded-full text-venflo-text-soft transition-transform duration-200 ${advancedOpen?'rotate-180':''}`} aria-hidden="true">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
            </span>
          </button>
          {advancedOpen&&<div className="space-y-3 pt-1">
            <p className="text-[11px] leading-relaxed text-venflo-text-soft">Moves structure and source alignment together. Furniture stays in place; enlarge overall bounds first if needed.</p>
            <div className="space-y-3 rounded-xl bg-venflo-blue-tint/60 p-3">
              <div className="grid grid-cols-3 gap-2">{['dx','dy','angle'].map(k=><Field key={k} label={{dx:'Move X',dy:'Move Y',angle:'Rotate'}[k]} unit={k==='angle'?'°':'m'} step={k==='angle'?5:.1} value={planMove[k]} onChange={v=>{
                if(!Number.isFinite(v))return;
                const delta=v-planMove[k];
                if(!delta)return;
                try{
                  const next=transformPlan(graph,{dx:k==='dx'?delta:0,dy:k==='dy'?delta:0,angle:k==='angle'?delta:0,cx:draft.width/2,cy:draft.height/2});
                  commit({...draft,floorplan:next});
                  setPlanMove(old=>({...old,[k]:v}));
                }catch(e){setError(e?.message||String(e));}
              }} />)}</div>
            </div>
          </div>}
        </section>
        {Boolean(graph?.dimensions?.length)&&<PanelSection label="Source measurements">
          <div className="space-y-0.5">{graph.dimensions.map((d,i)=><button key={i} onClick={()=>selectEntity({kind:'dimension',id:i})}
            className="group flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-venflo-bg">
            {rowIcon('dimension')}
            <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-venflo-text">{d.text}</span>
            <span className="shrink-0 text-right text-[11px] tabular-nums text-venflo-text-soft">{d.basis}</span>
          </button>)}</div>
        </PanelSection>}
      </div>
      {panelEdges.bottom&&<div className="venue-panel-fade-bottom" aria-hidden="true" />}
    </div>
  </div>;
  return {scene,panel,overlays,tour,active,tool,chooseTool,selection,setSelection,selectEntity,focusErrorNode,click,pointerMove,placeRoom,flush,waitForSaves:()=>saveQueue.current,finish,undo,redo,canUndo:history.length>0,canRedo:future.length>0,draft,compiled,dirty,pending,error,drawing:active&&tool!=='select'};
}



