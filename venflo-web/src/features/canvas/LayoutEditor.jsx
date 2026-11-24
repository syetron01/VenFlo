import { Fragment, memo, useCallback, useMemo, useState, useRef, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { Stage, Layer, Group, Circle, Line, Rect } from 'react-konva';
import { addPlacementAsync, removePlacementAsync, autoArrangeAsync, clearCanvasAsync, fetchPlacementsAsync, fetchProjects, updateProjectAsync, updatePlacement, setProjectVersion } from '../../store/projectSlice';
import { runCheckAsync } from '../../store/complianceSlice';
import { sendPlacementPreview } from '../../utils/projectLive';
import { clearFocus, setFocus, setPickMode } from '../../store/assistantSlice';
import { reportLayoutExitAsync } from '../../store/notificationSlice';
import BlueprintVenue from './BlueprintVenue';
import CanvasInteractionOverlay from './CanvasInteractionOverlay';
import AssetPlacementChat from './AssetPlacementChat';
import layoutAiBot from '../../assets/layoutAIbot.png';
import SaveVersionModal from '../planner/SaveVersionModal';
import VersionHistoryModal from '../planner/VersionHistoryModal';
import { resolveVenueGeometry, fitsVenue, nearestValidPlacement, pointInOutline, hasAssetCollision } from '../../utils/venueGeometry';
import useVenueStructure from './useVenueStructure';
import AssetSprite from './AssetSprite';
import AssetLabel from './AssetLabel';
import AssetTransformControls from './AssetTransformControls';
import { assetLabelPosition } from './assetTransform';
import { snapAssetDrag } from './assetSnapping';
import AssetThumbnail from '../../components/AssetThumbnail';
import { preloadArtwork } from '../../utils/assetArtwork';
import useCanvasViewport, { fitViewport, isTypingTarget } from './useCanvasViewport';
import { getCanvasScale, CANVAS_SCALE } from './canvasScale';
import useEditorLoading from './useEditorLoading';
import EditorLoadingScreen from './EditorLoadingScreen';
import usePlacementAutosave from './usePlacementAutosave';
import { getCachedVenueStructure, getCachedViewport, setCachedViewport, getCachedEditorTab, setCachedEditorTab, getCachedAiConversation, setCachedAiConversation } from './editorCache';

const SCALE = CANVAS_SCALE;
const EMPTY_PLACEMENTS = [];
const MemoBlueprintVenue = memo(BlueprintVenue);

/* ---- Inline SVG icons matching HTML prototype ---- */
function IconUndo() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M9 7L4 12l5 5M4 12h11a5 5 0 010 10h-1" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>;
}
function IconRedo() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M15 7l5 5-5 5M20 12H9a5 5 0 000 10h1" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>;
}
function IconZoomOut() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none"><circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.6"/><path d="M21 21l-4.3-4.3M8 11h6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>;
}
function IconZoomIn() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none"><circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.6"/><path d="M21 21l-4.3-4.3M11 8v6M8 11h6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>;
}
function IconFit() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>;
}
function IconPan() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M12 3v18M3 12h18M6 6l-3 3 3 3M18 6l3 3-3 3M6 18l-3-3 3-3M18 18l3-3-3-3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/></svg>;
}
function IconGrid() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><rect x="3" y="3" width="18" height="18" rx="1.5" stroke="currentColor" strokeWidth="1.6"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18" stroke="currentColor" strokeWidth="1.2"/></svg>;
}
function IconMagnet() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M6 4v7a6 6 0 0012 0V4M6 4h3.5v7a2.5 2.5 0 005 0V4H18M6 8h3.5M14.5 8H18" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>;
}
function IconThunder() {
  return <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/></svg>;
}
function IconTrash() {
  return <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>;
}
function IconEye({ off = false }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" className={off ? 'opacity-35' : ''}>
      <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z" stroke="currentColor" strokeWidth="1.6"/>
      <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.6"/>
    </svg>
  );
}
function IconDrag() {
  return <svg width="12" height="12" viewBox="0 0 24 24" fill="none"><circle cx="8" cy="6" r="1.4" fill="currentColor"/><circle cx="8" cy="12" r="1.4" fill="currentColor"/><circle cx="8" cy="18" r="1.4" fill="currentColor"/><circle cx="16" cy="6" r="1.4" fill="currentColor"/><circle cx="16" cy="12" r="1.4" fill="currentColor"/><circle cx="16" cy="18" r="1.4" fill="currentColor"/></svg>;
}
function IconSearch() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none"><circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.6"/><path d="M21 21l-4.3-4.3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>;
}
export default function LayoutEditor() {
  const { id } = useParams();
  const dispatch = useDispatch();
  const { currentUser } = useSelector((state) => state.auth);
  const { projects, placements, error: canvasError } = useSelector((state) => state.projects);
  const { assets, venueTypes } = useSelector((state) => state.assets);

  const project = projects.find((p) => String(p.Proj_ID) === String(id));
  const projectPlacements = placements[id] || EMPTY_PLACEMENTS;
  const editorLoad=useEditorLoading(id,project,projectPlacements);
  /* No `|| venueTypes[0]` fallback. A project with no venue type would have
     borrowed the first admin template's dimensions and drawn a room nobody
     chose — while the compliance engine, the solver and the assistant all
     measured the 20 × 15 m default instead. The canvas and the engine have to
     agree about the room, or assets land where the plan does not show them. */
  const venueType = venueTypes.find((v) => String(v.VenuT_ID) === String(project?.Proj_VenueTypeID)) || null;

  const [selectedIds, setSelectedIds] = useState([]);
  const selectedId = selectedIds.at(-1) ?? null;
  const setSelectedId = (value) => setSelectedIds(value == null ? [] : [value]);
  const [showGrid, setShowGrid] = useState(true);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [showAssetNames, setShowAssetNames] = useState(true);
  const [showClearModal, setShowClearModal] = useState(false);
  const [showSaveVersion, setShowSaveVersion] = useState(false);
  const [showVersionHistory, setShowVersionHistory] = useState(false);
  const [versionToast, setVersionToast] = useState('');
  const cachedTab = getCachedEditorTab(id);
  const [rightTab, setRightTab] = useState(() => cachedTab?.rightTab || 'asset');
  const [assetSearch, setAssetSearch] = useState('');
  const [assetMode, setAssetMode] = useState(() => cachedTab?.assetMode || 'browse');
  const [layoutRevision, setLayoutRevision] = useState(0);
  const [aiPreview, setAiPreview] = useState(null);
  const [aiHighlightedIds, setAiHighlightedIds] = useState(() => new Set());
  const [autoArrangePreview, setAutoArrangePreview] = useState(null);
  const [autoArrangeLoading, setAutoArrangeLoading] = useState(false);
  const [autoArrangeStale, setAutoArrangeStale] = useState(false);
  const [autoArrangeHighlightIds, setAutoArrangeHighlightIds] = useState(() => new Set());
  const [autoArrangeNotice, setAutoArrangeNotice] = useState(null);
  // A failed apply is reported on the preview, not in a floating notice the
  // panel can cover, so the "after" column is never read as saved.
  const [autoArrangeError, setAutoArrangeError] = useState('');
  // True only once the server has committed this preview.
  const [autoArrangeApplied, setAutoArrangeApplied] = useState(false);
  const previewFingerprintRef = useRef(null);
  const previewRevisionRef = useRef(0);

  useEffect(() => {
    if (autoArrangePreview && previewRevisionRef.current !== layoutRevision) {
      setAutoArrangeStale(true);
    }
  }, [layoutRevision, autoArrangePreview]);
  const [hiddenLayers, setHiddenLayers] = useState({});
  const [canvasSize, setCanvasSize] = useState({ w: 0, h: 0 });
  const canvasSizeRef = useRef(canvasSize);
  canvasSizeRef.current = canvasSize;
  const canvasContainerRef = useRef(null);
  const gridRef = useRef(null);
  const zoomLabelRef = useRef(null);
  const toolbarRef = useRef(null);
  const scaleLineRef = useRef(null);
  const scaleLabelRef = useRef(null);
  const projectMenuRef = useRef(null);
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(() => cachedTab?.inspectorOpen ?? true);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [hoveredAssetId, setHoveredAssetId] = useState(null);
  const [dragInvalidId, setDragInvalidId] = useState(null);
  const [pendingDrops,setPendingDrops]=useState([]);
  const pendingDropJobs=useRef(new Set());
  const [lockedDimensionIds, setLockedDimensionIds] = useState(() => new Set());
  const [lockedPositionIds, setLockedPositionIds] = useState(() => new Set());
  const draggingPaletteAssetRef = useRef(null);
  const lastDropSnapKeyRef = useRef(null);
  const blankDragImageRef = useRef(null);
  useEffect(() => {
    if (typeof Image === 'undefined') return;
    const img = new Image();
    img.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    blankDragImageRef.current = img;
  }, []);
  const interactionOverlayRef = useRef(null);
  const marqueeRef = useRef(null);
  const assetNodesRef = useRef(new Map());
  const assetLabelNodesRef = useRef(new Map());
  const transformActiveRef = useRef(false);
  const assetSceneRef = useRef(null);
  const venueLayerRef = useRef(null);
  const dragLayerRef = useRef(null);
  const placementCountRef = useRef(projectPlacements.length);
  placementCountRef.current = projectPlacements.length;
  const placementsRef = useRef(projectPlacements);
  placementsRef.current = projectPlacements;
  const dragSessionRef = useRef(null);

  /* Leaving the Asset tab also disarms the picker — the chat goes out of
     sight, so the crosshair would have nothing explaining it. The transcript
     survives because AssetPlacementChat stays mounted while hidden. */
  useEffect(() => {
    if (rightTab !== 'asset' || !inspectorOpen) dispatch(setPickMode(false));
  }, [rightTab, inspectorOpen, dispatch]);

  const toggleInspector = (tab) => {
    if(tab==='venue')setSelectedId(null);
    setInspectorOpen((open) => rightTab === tab ? !open : true);
    setRightTab(tab);
  };

  useEffect(() => {
    if (!projectMenuOpen) return undefined;
    const outside = (event) => { if (!projectMenuRef.current?.contains(event.target)) setProjectMenuOpen(false); };
    const escape = (event) => {
      if (event.key === 'Escape') { setProjectMenuOpen(false); projectMenuRef.current?.querySelector('button')?.focus(); }
    };
    window.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', escape);
    return () => { window.removeEventListener('pointerdown', outside); window.removeEventListener('keydown', escape); };
  }, [projectMenuOpen]);

  useEffect(() => {
    const toolbar = toolbarRef.current, canvas = canvasContainerRef.current;
    if (!toolbar || !canvas) return undefined;
    const measure = () => canvas.parentElement?.style.setProperty('--editor-toolbar-height', `${toolbar.getBoundingClientRect().height}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(toolbar);
    return () => observer.disconnect();
  }, [project?.Proj_ID]);

  /* ---- Layout Assistant ----
     The panel lives in the planner shell now, so it survives navigation. What
     this screen still needs from it: the point the planner picked on the plan,
     and notice that a turn changed the layout out from under the canvas. */
  /* Selected field by field, deliberately. Subscribing to the whole slice
     would re-render this screen — Konva stage and all — on every pointer move
     while the planner drags the panel around, because its position lives in
     the same slice. */
  const focus = useSelector((s) => s.assistant.focus);
  const pickMode = useSelector((s) => s.assistant.pickMode);
  const turnSeq = useSelector((s) => s.assistant.turnSeq);
  const lastTurn = useSelector((s) => s.assistant.lastTurn);
  // Pro Asset Library and the Layout Assistant are both premium. The API
  // already filters Pro assets out for a free account; filtering again here
  // keeps the palette correct if a stale list is still in the store from a
  // session that was premium.
  const isFree = currentUser?.User_Tier === 'free';

  /* ---- Blueprint state: resolved geometry (project custom > template > default) ----
     One resolver shared with the other screens and mirrored by the backend, so
     the canvas draws exactly the room the compliance engine measures. */
  const resolvedGeometry = resolveVenueGeometry(project, venueType);
  const irregularBoundary = resolvedGeometry.boundary?.kind === 'polygon';
  const cachedVenue = getCachedVenueStructure(id);

  const [blueprint, setBlueprint] = useState(() => {
    if (cachedVenue?.compiled && !resolvedGeometry.floorplan) {
      return {
        ...resolvedGeometry,
        ...cachedVenue.compiled,
        floorplan: cachedVenue.draft?.floorplan || cachedVenue.compiled.floorplan,
      };
    }
    return {
      width: resolvedGeometry.width,
      height: resolvedGeometry.height,
      doors: resolvedGeometry.doors,
      windows: resolvedGeometry.windows,
      columns: resolvedGeometry.columns,
      boundary: resolvedGeometry.boundary,
      partitions: resolvedGeometry.partitions,
      floorplan: resolvedGeometry.floorplan,
    };
  });
  const [geometryNotice,setGeometryNotice]=useState('');
  const [selectedElement, setSelectedElement] = useState(null); // { kind: 'door'|'window', id }
  const bpTimerRef = useRef(null);
  const pendingBlueprintRef = useRef(null);
  useEffect(() => {
    setCachedEditorTab(id, { rightTab, inspectorOpen, assetMode });
  }, [id, rightTab, inspectorOpen, assetMode]);
  // A chat turn is answered by a callback captured when the planner hit send.
  // Reading these through refs means that callback sees the room and the
  // selection as they are when the reply lands, not as they were when the
  // message left — a turn takes seconds, and the planner keeps working.
  const bpRef = useRef(blueprint);
  useEffect(() => { bpRef.current = blueprint; }, [blueprint]);
  const selIdRef = useRef(selectedId);
  useEffect(() => { selIdRef.current = selectedId; }, [selectedId]);
  const stageRef = useRef(null);
  const activeProjectRef=useRef(Number(id));activeProjectRef.current=Number(id);
  const venueControllerRef=useRef(null);
  const placementSave=usePlacementAutosave(Number(id),async()=>{
    if(venueControllerRef.current?.dirty){
      try{await venueControllerRef.current.flush();}catch{/* ignore */}
    }
    await venueControllerRef.current?.waitForSaves?.().catch?.(()=>{});
  });
  const queuePlacementChange=(placementId,updates)=>{
    const original=placementsRef.current.find(p=>String(p.AsstP_ID)===String(placementId));
    if(!original||Object.keys(updates).every(key=>Object.is(original[key],updates[key])))return;
    placementSave.queue.enqueue(placementId,updates,{...original,AsstP_Rotation:original.AsstP_Rotation??0});
    dispatch(updatePlacement({projectId:Number(id),placementId,updates}));
  };
  // Pan mode: while active, assets are not draggable so dragging anywhere
  // moves the canvas. The toolbar's Pan button had no handler at all.
  const [panMode, setPanMode] = useState(false);
  const presentViewport = useCallback((next, { settled }) => {
    const scene = assetSceneRef.current;
    if (scene) {
      if (settled) {
        if (scene.isCached()) scene.clearCache();
      } else if (placementCountRef.current >= 25 && !scene.isCached()) {
        // Reuse a bounded bitmap while navigating a dense layout. Release it
        // at rest so selections, artwork updates and exports stay crisp.
        const bounds = scene.getClientRect({ skipTransform: true });
        const pixelRatio = Math.min(window.devicePixelRatio || 1, 2, 2048 / Math.max(bounds.width, bounds.height));
        if (bounds.width > 0 && bounds.height > 0 && pixelRatio >= 0.25) scene.cache({ ...bounds, pixelRatio, offset: 2 });
      }
    }
    stageRef.current?.setAttrs({ x: next.x, y: next.y, scaleX: next.zoom / 100, scaleY: next.zoom / 100 });
    const transformer = dragLayerRef.current?.findOne?.('.asset-transform-controls');
    transformer?.forceUpdate?.();
    stageRef.current?.batchDraw?.();
    const grid = gridRef.current;
    if (grid) {
      const minor = SCALE * next.zoom / 100, major = minor * 5;
      grid.style.backgroundSize = `${minor}px ${minor}px, ${minor}px ${minor}px, ${major}px ${major}px, ${major}px ${major}px`;
      grid.style.backgroundPosition = `${next.x}px ${next.y}px`;
    }
    if (zoomLabelRef.current) zoomLabelRef.current.textContent = `${Math.round(next.zoom)}%`;
    const scale = getCanvasScale(next.zoom, canvasSizeRef.current.w, SCALE);
    if (scaleLineRef.current) scaleLineRef.current.style.width = `${scale.pixels}px`;
    if (scaleLabelRef.current) scaleLabelRef.current.textContent = `${scale.metres} m`;
    if (next?.zoom) setCachedViewport(id, next);
  }, [id]);
  const cachedViewport = getCachedViewport(id);
  const { view, viewRef, setView, zoomAt, spacePressed, isPanning, onPointerDownCapture } = useCanvasViewport(canvasContainerRef, panMode, Boolean(project)&&!editorLoad.blocked, presentViewport, cachedViewport);
  useEffect(() => () => {
    if (viewRef.current) setCachedViewport(id, viewRef.current);
  }, [id, viewRef]);
  const zoom = view.zoom;
  const stagePos = { x: view.x, y: view.y };
  const handActive = panMode || spacePressed || isPanning;
  const venueEditing=rightTab==='venue'&&!showClearModal&&!showSaveVersion&&!showVersionHistory&&!projectMenuOpen&&!editorLoad.blocked;
  const relocateStrandedPlacements = (nextGeometry, skipIds = new Set()) => {
    const moved = [];
    for (const p of placementsRef.current) {
      if (skipIds.has(String(p.AsstP_ID))) continue;
      const size = placementSize(p);
      const rot = p.AsstP_Rotation || 0;
      if (!fitsVenue({ x: p.AsstP_X, y: p.AsstP_Y, w: size.w, h: size.h, rotation: rot }, nextGeometry)) {
        const nextPos = nearestValidPlacement({ x: p.AsstP_X, y: p.AsstP_Y, w: size.w, h: size.h, rotation: rot }, nextGeometry, placementsRef.current, new Set([String(p.AsstP_ID)]), placementSize);
        if (nextPos.x !== p.AsstP_X || nextPos.y !== p.AsstP_Y) {
          moved.push({ p, nextPos });
          queuePlacementChange(p.AsstP_ID,{AsstP_X:nextPos.x,AsstP_Y:nextPos.y});
        }
      }
    }
    if (moved.length > 0) {
      setGeometryNotice(`Moved ${moved.length} asset${moved.length > 1 ? 's' : ''} inside the updated room boundary.`);
    }
  };
  const handleRoomTransform = (transform, nextGeometry) => {
    if (!transform?.ring?.length) return;
    const { ring, dx = 0, dy = 0, angle = 0, pivot = [0, 0] } = transform;
    const rad = (angle * Math.PI) / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    const transformedIds = new Set();
    for (const p of placementsRef.current) {
      const size = placementSize(p);
      const cx = p.AsstP_X + size.w / 2, cy = p.AsstP_Y + size.h / 2;
      if (!pointInOutline([cx, cy], ring)) continue;
      const ncx = pivot[0] + (cx - pivot[0]) * cos - (cy - pivot[1]) * sin + dx;
      const ncy = pivot[1] + (cx - pivot[0]) * sin + (cy - pivot[1]) * cos + dy;
      const nx = Math.round((ncx - size.w / 2) * 1000) / 1000;
      const ny = Math.round((ncy - size.h / 2) * 1000) / 1000;
      const nrot = Math.round((((p.AsstP_Rotation || 0) + angle) % 360 + 360) % 360 * 10) / 10;
      const finalPos = fitsVenue({ x: nx, y: ny, w: size.w, h: size.h, rotation: nrot }, nextGeometry)
        ? { x: nx, y: ny }
        : nearestValidPlacement({ x: nx, y: ny, w: size.w, h: size.h, rotation: nrot }, nextGeometry, placementsRef.current, new Set([String(p.AsstP_ID)]), placementSize);
      transformedIds.add(String(p.AsstP_ID));
      const updates = { AsstP_X: finalPos.x, AsstP_Y: finalPos.y, AsstP_Rotation: nrot };
      queuePlacementChange(p.AsstP_ID,updates);
    }
    relocateStrandedPlacements(nextGeometry, transformedIds);
  };
  const venue=useVenueStructure({projectId:Number(id),geometry:blueprint,active:venueEditing,enabled:Boolean(project)&&!editorLoad.blocked,stageRef,viewRef,handActive:handActive||pickMode,
    onReady:next=>{
      setBlueprint(next);
      const custom=project?.Proj_CustomDimensions;
      if(project?.Proj_ID&&!project?.Proj_VenueTypeID&&!(custom&&('doors' in custom||'windows' in custom)))persistBlueprint(next);
    },
    onToolChange:()=>{setPanMode(false);if(canvasSizeRef.current.w<700)setInspectorOpen(false);},
    onSelect:entity=>{setSelectedId(null);setSelectedElement(null);setRightTab('venue');if(entity?.dblClick||entity?.kind==='opening'||canvasSizeRef.current.w>=700)setInspectorOpen(true);},
    onRoomTransform:handleRoomTransform,
    onSave:async next=>{
      if(bpTimerRef.current)clearTimeout(bpTimerRef.current);
      if(activeProjectRef.current===Number(id)){setBlueprint(next);relocateStrandedPlacements(next);}
      await dispatch(updateProjectAsync({projectId:Number(id),updates:{Proj_CustomDimensions:{...project.Proj_CustomDimensions,...next}}})).unwrap();
    }});
  venueControllerRef.current=venue;
  const flushEditor=async()=>{
    if(!await venue.flush())return false;
    try{
      if(bpTimerRef.current){
        clearTimeout(bpTimerRef.current);
        bpTimerRef.current=null;
        const pendingBp=pendingBlueprintRef.current;
        pendingBlueprintRef.current=null;
        if(pendingBp&&project?.Proj_ID){
          await dispatch(updateProjectAsync({projectId:Number(id),updates:{Proj_CustomDimensions:pendingBp}})).unwrap();
        }
      }
      const creations=await Promise.all([...pendingDropJobs.current]);
      if(creations.some(action=>action.type.endsWith('/rejected')))return false;
      await placementSave.queue.flush();
      return true;
    }catch{return false;}
  };
  useEffect(() => { assetSceneRef.current?.clearCache(); }, [projectPlacements, assets, hiddenLayers, selectedIds, showAssetNames]);

  useEffect(() => {
    if(venue.dirty)return;
    const resolved = resolveVenueGeometry(project, venueType);
    const next = {
      width: resolved.width,
      height: resolved.height,
      doors: resolved.doors,
      windows: resolved.windows,
      columns: resolved.columns,
      boundary: resolved.boundary,
      partitions: resolved.partitions,
      floorplan: resolved.floorplan,
    };
    setBlueprint(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.Proj_ID, project?.Proj_CustomDimensions, venueType?.VenuT_ID,venue.dirty]);

  const wallLength = (wall) => (wall === 'bottom' || wall === 'top' ? blueprint.width : blueprint.height);

  const clampToWall = (wall, position, width) => {
    // Template openings on an irregular boundary carry an `edge`, not a wall;
    // their position is clamped by the admin editor, not here.
    if (!wall) return position;
    const margin = 0.5;
    const len = wallLength(wall);
    const min = margin + width / 2;
    const max = len - margin - width / 2;
    return Math.min(max, Math.max(min, position));
  };

  const persistBlueprint = (next) => {
    if (bpTimerRef.current) clearTimeout(bpTimerRef.current);
    pendingBlueprintRef.current = next;
    bpTimerRef.current = setTimeout(() => {
      bpTimerRef.current = null;
      pendingBlueprintRef.current = null;
      dispatch(updateProjectAsync({ projectId: Number(id), updates: { Proj_CustomDimensions: next } }));
    }, 600);
  };

  const applyBlueprint = (updater) => {
    setBlueprint((prev) => {
      const next = updater(prev);
      persistBlueprint(next);
      return next;
    });
  };

  const removeElement = (kind, elId) => {
    applyBlueprint((prev) => ({
      ...prev,
      [kind === 'door' ? 'doors' : 'windows']: prev[kind === 'door' ? 'doors' : 'windows'].filter((e) => e.id !== elId),
    }));
    if (selectedElement?.kind === kind && selectedElement?.id === elId) setSelectedElement(null);
  };

  const updateElement = (kind, elId, changes) => {
    applyBlueprint((prev) => {
      const list = kind === 'door' ? prev.doors : prev.windows;
      return {
        ...prev,
        [kind === 'door' ? 'doors' : 'windows']: list.map((e) => {
          if (e.id !== elId) return e;
          const merged = { ...e, ...changes };
          merged.position = clampToWall(merged.wall, merged.position, merged.width);
          return merged;
        }),
      };
    });
  };

  /* BlueprintVenue calls onMove({ kind, id }, position, { final }) */
  const moveElement = ({ kind, id: elId }, newPosition) => updateElement(kind, elId, { position: newPosition });

  const handleVenueTypeChange = async(vtId) => {
    try{
      await dispatch(updateProjectAsync({projectId:Number(id),updates:{Vntyp_ID:vtId?Number(vtId):null,Proj_CustomDimensions:vtId?null:blueprint}})).unwrap();
      setSelectedId(null);setHistory([]);setFuture([]);setGeometryNotice('Venue updated. Review the placed assets against the new floor plan.');
    }catch(error){setGeometryNotice(String(error));}
  };


  /* The Konva stage is sized from a measurement, so anything that changes the
     canvas column's width has to re-measure it. A window listener alone only
     catches the window changing — opening the assistant column resizes this
     element with the window untouched, which left the stage at its old width
     and clipped the plan. Observing the element itself covers both, and is the
     same fix LayoutPreview.jsx:40-48 already uses for its own column. */
  useEffect(() => {
    const el = canvasContainerRef.current;
    if (!el) return undefined;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      setCanvasSize((prev) =>
        prev.w === rect.width && prev.h === rect.height ? prev : { w: rect.width, h: rect.height }
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [project?.Proj_ID]);

  const assetById = useMemo(() => new Map(assets.map((asset) => [String(asset.Asset_ID), asset])), [assets]);
  const selectedIdSet = useMemo(() => new Set(selectedIds.map(String)), [selectedIds]);
  const selectedPlacement = projectPlacements.find((p) => String(p.AsstP_ID) === String(selectedId));
  const selectedAsset = selectedPlacement ? assetById.get(String(selectedPlacement.AsstP_AssetID)) : null;
  const isSelected = (placementId) => selectedIdSet.has(String(placementId));
  const visiblePlacements = useMemo(() => projectPlacements.filter((p) => {
    const asset = assetById.get(String(p.AsstP_AssetID));
    return asset && !hiddenLayers[asset.Asset_Name || p.AsstP_Label || 'Unknown'];
  }), [projectPlacements, assetById, hiddenLayers]);
  const selection = useMemo(() => visiblePlacements.filter((p) => selectedIdSet.has(String(p.AsstP_ID))), [visiblePlacements, selectedIdSet]);
  const measurePlacements = useMemo(() => visiblePlacements.map((p) => {
    const asset = assetById.get(String(p.AsstP_AssetID));
    return { id: p.AsstP_ID, x: p.AsstP_X, y: p.AsstP_Y,
      w: p.AsstP_Width || asset.Asset_Dimensions?.width || 1,
      h: p.AsstP_Height || asset.Asset_Dimensions?.height || 1, rotation: p.AsstP_Rotation || 0 };
  }), [visiblePlacements, assetById]);
  useEffect(() => {
    setSelectedIds((previous) => {
      const next = previous.filter((value) => visiblePlacements.some((p) => String(p.AsstP_ID) === String(value)));
      return next.length === previous.length ? previous : next;
    });
    // Hidden or externally deleted rows cannot remain active keyboard targets.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectPlacements, assets, hiddenLayers]);
  const selectAsset = (placementId, additive = false) => {
    setSelectedElement(null);
    setSelectedIds((previous) => additive
      ? previous.some((value) => String(value) === String(placementId))
        ? previous.filter((value) => String(value) !== String(placementId)) : [...previous, placementId]
      : [placementId]);
    setRightTab('properties');
  };
  const openAssetProperties = (placementId) => {
    if (handActive || pickMode) return;
    venue.setSelection(null);
    setSelectedElement(null);
    selectAsset(placementId);
    setInspectorOpen(true);
  };
  const placementSize = (p) => {
    const asset = assetById.get(String(p.AsstP_AssetID ?? p.Asset_ID));
    return { w: p.AsstP_Width || asset?.Asset_Dimensions?.width || 1,
      h: p.AsstP_Height || asset?.Asset_Dimensions?.height || 1 };
  };
  const isDimensionLocked = (p) => Boolean(p && lockedDimensionIds.has(String(p.AsstP_ID)));
  const isPositionLocked = (p) => Boolean(p && lockedPositionIds.has(String(p.AsstP_ID)));
  const toggleDimensionLock = (p, locked) => {
    if (!p) return;
    const key = String(p.AsstP_ID);
    setLockedDimensionIds((prev) => {
      const next = new Set(prev);
      if (locked) next.add(key);
      else next.delete(key);
      return next;
    });
  };
  const togglePositionLock = (p, locked) => {
    if (!p) return;
    const key = String(p.AsstP_ID);
    setLockedPositionIds((prev) => {
      const next = new Set(prev);
      if (locked) next.add(key);
      else next.delete(key);
      return next;
    });
  };
  const placementBounds = (p) => {
    const { w, h } = placementSize(p);
    const radians = (p.AsstP_Rotation || 0) * Math.PI / 180;
    const width = (Math.abs(Math.cos(radians)) * w + Math.abs(Math.sin(radians)) * h) * SCALE;
    const height = (Math.abs(Math.sin(radians)) * w + Math.abs(Math.cos(radians)) * h) * SCALE;
    return { x: (p.AsstP_X + w / 2) * SCALE - width / 2, y: (p.AsstP_Y + h / 2) * SCALE - height / 2, width, height };
  };
  const fitRoom = () => setView(fitViewport({ x: -50, y: -50,
    width: blueprint.width * SCALE + 100, height: blueprint.height * SCALE + 100 }, canvasSize, 24));
  const fitSelection = () => {
    if (!selection.length) { fitRoom(); return; }
    const boxes = selection.map(placementBounds);
    const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y));
    setView(fitViewport({ x, y, width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
      height: Math.max(...boxes.map((b) => b.y + b.height)) - y }, canvasSize));
  };
  const fittedProjectRef = useRef(cachedViewport ? id : null);
  useEffect(() => {
    if (editorLoad.blocked || !project || !canvasSize.w || !canvasSize.h || fittedProjectRef.current === id) return;
    fittedProjectRef.current = id;
    fitRoom();
    // Fit once after measurement; subsequent edits preserve the user's view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, Boolean(project), canvasSize.w, canvasSize.h, editorLoad.blocked]);

  const categories = [...new Set(assets.map((a) => a.Asset_Category))];

  /* ---------------------------------------------------------------- helpers */

  /** Clamp an asset's top-left corner so its footprint stays inside the room.
   *  Uses the ROTATED bounding box, so a table turned 45° is still contained. */
  const clampToRoom = (xM, yM, wM, hM, rotationDeg = 0) => {
    const rad = ((rotationDeg || 0) * Math.PI) / 180;
    const bw = Math.abs(Math.cos(rad)) * wM + Math.abs(Math.sin(rad)) * hM;
    const bh = Math.abs(Math.sin(rad)) * wM + Math.abs(Math.cos(rad)) * hM;
    // Overhang of the rotated box beyond the unrotated footprint.
    const padX = (bw - wM) / 2;
    const padY = (bh - hM) / 2;
    const rx = Math.min(Math.max(xM, padX), Math.max(padX, blueprint.width - wM - padX));
    const ry = Math.min(Math.max(yM, padY), Math.max(padY, blueprint.height - hM - padY));
    if (fitsVenue({ x: rx, y: ry, w: wM, h: hM, rotation: rotationDeg || 0 }, blueprint)) {
      return { x: rx, y: ry };
    }
    return nearestValidPlacement({ x: rx, y: ry, w: wM, h: hM, rotation: rotationDeg || 0 }, blueprint);
  };

  /** Optimistic local update + debounced server write.
   *
   *  The property panel previously dispatched a thunk on every keystroke, so
   *  dragging the rotation slider fired ~100 PUTs with no ordering guarantee.
   *  The local reducer keeps the input responsive; the network write lands
   *  once the user pauses. */
  const commitPlacement = (placementId, updates) => {
    if(Object.keys(updates).some(k=>['AsstP_X','AsstP_Y','AsstP_Width','AsstP_Height','AsstP_Rotation'].includes(k))) {
      const original=projectPlacements.find(p=>String(p.AsstP_ID)===String(placementId));
      if(original){
        const next={...original,...updates};
        const size=placementSize(next);
        const candidate={x:next.AsstP_X,y:next.AsstP_Y,w:size.w,h:size.h,rotation:next.AsstP_Rotation||0,id:placementId};
        if(!fitsVenue(candidate,blueprint)) {
          setGeometryNotice('That footprint leaves the venue or overlaps fixed structure. Choose a clear position or smaller dimensions.');
          return;
        }
        if(hasAssetCollision(candidate,projectPlacements,new Set([String(placementId)]),1e-4,placementSize)) {
          setGeometryNotice('That footprint overlaps another asset. Choose a clear position or smaller dimensions.');
          return;
        }
      }
    }
    queuePlacementChange(placementId,updates);
  };

  // Flush pending writes on unmount so a half-typed label is not lost, and so
  // no timer fires against an unmounted component.
  useEffect(() => {
    return () => {
      if (bpTimerRef.current) clearTimeout(bpTimerRef.current);
    };
  }, []);

  /** Compute the exact snapped and collision-resolved footprint for a palette drop. */
  const resolveDropPlacement = (asset, atX, atY) => {
    const wM = asset.Asset_Dimensions?.width || 1;
    const hM = asset.Asset_Dimensions?.height || 1;
    // Drop point is the cursor, so centre the asset under it. With no point
    // (keyboard/click add) fall back to the middle of the room — the old code
    // used Math.random(), which scattered assets unpredictably.
    const rawX = atX != null ? atX - wM / 2 : (blueprint.width - wM) / 2;
    const rawY = atY != null ? atY - hM / 2 : (blueprint.height - hM) / 2;
    const snap = (v) => Math.round(v * 2) / 2;
    const snappedX = snap(rawX);
    const snappedY = snap(rawY);
    const { x, y } = clampToRoom(snappedX, snappedY, wM, hM, 0);
    const candidate = { x, y, w: wM, h: hM, rotation: 0 };
    const currentPlacements = placementsRef.current || projectPlacements;
    const isClear = fitsVenue(candidate, blueprint)
      && !hasAssetCollision(candidate, currentPlacements, new Set(), 1e-4, placementSize);
    if (isClear) {
      return { x, y, w: wM, h: hM, snappedX, snappedY, valid: true, shifted: false };
    }
    const nextPos = nearestValidPlacement(candidate, blueprint, currentPlacements, new Set(), placementSize);
    const testNext = { ...candidate, x: nextPos.x, y: nextPos.y };
    if (fitsVenue(testNext, blueprint) && !hasAssetCollision(testNext, currentPlacements, new Set(), 1e-4, placementSize)) {
      return {
        x: nextPos.x,
        y: nextPos.y,
        w: wM,
        h: hM,
        snappedX,
        snappedY,
        valid: true,
        shifted: atX != null && (nextPos.x !== x || nextPos.y !== y),
      };
    }
    return { x, y, w: wM, h: hM, snappedX, snappedY, valid: false, shifted: false };
  };

  const clearDropPreview = () => {
    lastDropSnapKeyRef.current = null;
    interactionOverlayRef.current?.update({ placement: null, measure: null });
  };

  /** Add an asset at a specific point in metres (from a drop), or centred. */
  const handleDropFromPalette = async (asset, atX, atY) => {
    if (historyBusyRef.current) return;
    const resolved = resolveDropPlacement(asset, atX, atY);
    if (!resolved.valid) {
      setGeometryNotice('No clear space available here. Choose a position that does not overlap other assets or venue structure.');
      return;
    }
    if (resolved.shifted) {
      setGeometryNotice('Shifted to the nearest clear spot to avoid overlapping.');
    } else {
      setGeometryNotice('');
    }
    const { x, y, w: wM, h: hM } = resolved;
    const pendingId=crypto.randomUUID();
    setPendingDrops(previous=>[...previous,{id:pendingId,asset,x,y,w:wM,h:hM}]);
    let request;
    try {
      if(!await venue.flush())return;
      request = dispatch(addPlacementAsync({
        projectId: Number(id),
        placement: {
          AsstP_AssetID: asset.Asset_ID,
          AsstP_X: x, AsstP_Y: y, AsstP_Rotation: 0,
          AsstP_Width: wM, AsstP_Height: hM,
          AsstP_Label: asset.Asset_Name,
        },
      }));
      pendingDropJobs.current.add(request);
      const action=await request;
      if (addPlacementAsync.fulfilled.match(action)) {
        pushHistory({ type: 'create', placements: [action.payload.placement] });
        setSelectedId(action.payload.placement.AsstP_ID);
      }
    } finally {if(request)pendingDropJobs.current.delete(request);setPendingDrops(previous=>previous.filter(item=>item.id!==pendingId));}
  };

  /* ------------------------------------------------------------ undo/redo */
  const [history, setHistory] = useState([]);
  const [future, setFuture] = useState([]);
  const [historyBusy, setHistoryBusy] = useState(false);
  const historyBusyRef = useRef(false);
  // Restoring deleted rows creates new server IDs. Resolve older commands
  // through this map so moving, deleting and restoring remain one history.
  const restoredIdsRef = useRef(new Map());
  const rotateBeforeRef = useRef(null);
  useEffect(() => {
    setSelectedId(null); setSelectedElement(null); setHistory([]); setFuture([]);
    restoredIdsRef.current.clear();
    // Route changes can reuse this component for a different project.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  const livePlacementId = (value) => {
    let next = value;
    while (restoredIdsRef.current.has(next)) next = restoredIdsRef.current.get(next);
    return next;
  };

  const pushHistory = (entry) => {
    setHistory((h) => [...h.slice(-49), entry]);   // bounded: last 50 actions
    setFuture([]);
    setLayoutRevision((r) => r + 1);
  };

  const setBusy = (value) => { historyBusyRef.current = value; setHistoryBusy(value); };
  const cancelPlacementWrites = (placementId) => {
    placementSave.queue.cancel(placementId);
  };
  const replayHistory = async (direction) => {
    const entry = (direction === 'undo' ? history : future).at(-1);
    if (!entry || historyBusyRef.current) return;
    setBusy(true);
    try {
      if (entry.type === 'ai') {
        if (direction === 'undo') {
          await dispatch(assistantUndoAsync({ projectId: Number(id), undo: entry.undo })).unwrap();
          const cachedConv = getCachedAiConversation(id);
          if (cachedConv && cachedConv.messages) {
            setCachedAiConversation(id, {
              ...cachedConv,
              messages: cachedConv.messages.map((m) => (m.id === entry.messageId ? { ...m, undone: true } : m)),
            });
          }
        } else {
          if (entry.afterPlacements) {
            dispatch({
              type: 'projects/assistantChatAsync/fulfilled',
              payload: { projectId: Number(id), placements: entry.afterPlacements, changed: true, preview: false },
            });
          }
          const cachedConv = getCachedAiConversation(id);
          if (cachedConv && cachedConv.messages) {
            setCachedAiConversation(id, {
              ...cachedConv,
              messages: cachedConv.messages.map((m) => (m.id === entry.messageId ? { ...m, undone: false } : m)),
            });
          }
        }
        setLayoutRevision((r) => r + 1);
      } else if (entry.type === 'create' || entry.type === 'delete') {
        const recreate = (entry.type === 'delete') === (direction === 'undo');
        const results = await Promise.all(entry.placements.map(async (p) => {
          const placementId = livePlacementId(p.AsstP_ID);
          cancelPlacementWrites(placementId);
          if (recreate) {
            const action = await dispatch(addPlacementAsync({ projectId: Number(id), placement: p }));
            if (addPlacementAsync.fulfilled.match(action)) {
              restoredIdsRef.current.set(placementId, action.payload.placement.AsstP_ID);
              return action.payload.placement.AsstP_ID;
            }
          } else {
            await placementSave.queue.wait().catch(()=>{});
            const action = await dispatch(removePlacementAsync({ projectId: Number(id), placementId }));
            if (removePlacementAsync.fulfilled.match(action)) return placementId;
          }
          return null;
        }));
        if (results.some((value) => value == null)) {
          // A partial server failure must never leave commands targeting rows
          // that only partly exist. The existing canvas error offers reload.
          setHistory([]); setFuture([]); setSelectedId(null);
          return;
        }
        setSelectedIds(recreate ? results : []);
      } else {
        const changes = entry.changes || [entry];
        changes.forEach((change) => commitPlacement(livePlacementId(change.placementId),
          change[direction === 'undo' ? 'before' : 'after']));
        setSelectedIds(changes.map((change) => livePlacementId(change.placementId)));
      }
      if (direction === 'undo') {
        setHistory((h) => h.slice(0, -1)); setFuture((f) => [...f, entry]);
      } else {
        setFuture((f) => f.slice(0, -1)); setHistory((h) => [...h, entry]);
      }
    } finally { setBusy(false); }
  };
  const undo = () => replayHistory('undo');
  const redo = () => replayHistory('redo');

  const deleteSelection = async () => {
    if (!selection.length || historyBusyRef.current) return;
    setBusy(true);
    try {
      const deleted = await Promise.all(selection.map(async (p) => {
        cancelPlacementWrites(p.AsstP_ID);
        await placementSave.queue.wait().catch(()=>{});
        const action = await dispatch(removePlacementAsync({ projectId: Number(id), placementId: p.AsstP_ID }));
        return removePlacementAsync.fulfilled.match(action) ? p : null;
      }));
      const placements = deleted.filter(Boolean);
      if (placements.length) pushHistory({ type: 'delete', placements });
      setSelectedIds((previous) => previous.filter((value) => !placements.some((p) => String(p.AsstP_ID) === String(value))));
    } finally { setBusy(false); }
  };
  const duplicateSelection = async () => {
    if (!selection.length || historyBusyRef.current) return;
    setBusy(true);
    try {
      const currentPlacements = [...(placementsRef.current || projectPlacements)];
      const duplicated = await Promise.all(selection.map(async (p) => {
        const { w, h } = placementSize(p);
        const rot = p.AsstP_Rotation || 0;
        const rad = (rot * Math.PI) / 180;
        const cos = Math.cos(rad), sin = Math.sin(rad);
        const candidates = [
          { x: p.AsstP_X + (w + 0.5) * cos, y: p.AsstP_Y + (w + 0.5) * sin },
          { x: p.AsstP_X - (h + 0.5) * sin, y: p.AsstP_Y + (h + 0.5) * cos },
          { x: p.AsstP_X - (w + 0.5) * cos, y: p.AsstP_Y - (w + 0.5) * sin },
          { x: p.AsstP_X + (h + 0.5) * sin, y: p.AsstP_Y - (h + 0.5) * cos },
        ];
        let chosen = null;
        for (const cand of candidates) {
          const test = { x: cand.x, y: cand.y, w, h, rotation: rot };
          if (fitsVenue(test, blueprint) && !hasAssetCollision(test, currentPlacements, new Set(), 1e-4, placementSize)) {
            chosen = { x: Math.round(cand.x * 2) / 2, y: Math.round(cand.y * 2) / 2 };
            break;
          }
        }
        if (!chosen) {
          const start = { x: p.AsstP_X + 0.5, y: p.AsstP_Y + 0.5, w, h, rotation: rot };
          const clearPos = nearestValidPlacement(start, blueprint, currentPlacements, new Set(), placementSize);
          const test = { x: clearPos.x, y: clearPos.y, w, h, rotation: rot };
          if (fitsVenue(test, blueprint) && !hasAssetCollision(test, currentPlacements, new Set(), 1e-4, placementSize)) {
            chosen = clearPos;
          }
        }
        if (!chosen) {
          setGeometryNotice('The duplicate does not fit clear of fixed structure or other assets. Move the original to a clearer position first.');
          return null;
        }
        const newPlacementData = { ...p, AsstP_X: chosen.x, AsstP_Y: chosen.y };
        currentPlacements.push(newPlacementData);
        const action = await dispatch(addPlacementAsync({ projectId: Number(id),
          placement: newPlacementData }));
        return addPlacementAsync.fulfilled.match(action) ? action.payload.placement : null;
      }));
      const placements = duplicated.filter(Boolean);
      if (placements.length) {
        pushHistory({ type: 'create', placements });
        setSelectedIds(placements.map((p) => p.AsstP_ID));
      }
    } finally { setBusy(false); }
  };

  // Clamp the common delta, preserving spacing when a group reaches a wall or obstacle.
  const groupDelta = (placements, dx, dy, fallback = { x: 0, y: 0 }) => {
    const movingIds = new Set(placements.map((p) => String(p.AsstP_ID)));
    const allCurrent = placementsRef.current || projectPlacements;
    const stationaryPlacements = allCurrent.filter((p) => !movingIds.has(String(p.AsstP_ID)));
    const fitsAll = (tx, ty) => placements.every((p) => {
      const size = placementSize(p);
      const testPlacement = { x: p.AsstP_X + tx, y: p.AsstP_Y + ty, w: size.w, h: size.h, rotation: p.AsstP_Rotation || 0, id: p.AsstP_ID };
      if (!fitsVenue(testPlacement, blueprint)) return false;
      if (hasAssetCollision(testPlacement, stationaryPlacements, movingIds, 1e-4, placementSize)) return false;
      return true;
    });
    let x = dx, y = dy;
    placements.forEach((p) => {
      const { w, h } = placementSize(p);
      const rad = ((p.AsstP_Rotation || 0) * Math.PI) / 180;
      const bw = Math.abs(Math.cos(rad)) * w + Math.abs(Math.sin(rad)) * h;
      const bh = Math.abs(Math.sin(rad)) * w + Math.abs(Math.cos(rad)) * h;
      const padX = (bw - w) / 2, padY = (bh - h) / 2;
      const rx = Math.min(Math.max(p.AsstP_X + x, padX), Math.max(padX, blueprint.width - w - padX));
      const ry = Math.min(Math.max(p.AsstP_Y + y, padY), Math.max(padY, blueprint.height - h - padY));
      x = rx - p.AsstP_X; y = ry - p.AsstP_Y;
    });
    if (fitsAll(x, y)) return { x, y, valid: true };
    if (fitsAll(x, fallback.y)) return { x, y: fallback.y, valid: true };
    if (fitsAll(fallback.x, y)) return { x: fallback.x, y, valid: true };
    let lo = 0, hi = 1, bestX = fallback.x, bestY = fallback.y;
    for (let step = 0; step < 6; step++) {
      const mid = (lo + hi) / 2;
      const mx = fallback.x + (x - fallback.x) * mid, my = fallback.y + (y - fallback.y) * mid;
      if (fitsAll(mx, my)) { bestX = mx; bestY = my; lo = mid; } else hi = mid;
    }
    return { x: bestX, y: bestY, valid: false };
  };
  const moveSelection = (dx, dy) => {
    const movable = selection.filter((p) => !isPositionLocked(p));
    if (!movable.length || historyBusyRef.current) return;
    const delta = groupDelta(movable, dx, dy);
    const changes = movable.map((p) => ({ placementId: p.AsstP_ID,
      before: { AsstP_X: p.AsstP_X, AsstP_Y: p.AsstP_Y },
      after: { AsstP_X: Math.round((p.AsstP_X + delta.x) * 1000) / 1000,
        AsstP_Y: Math.round((p.AsstP_Y + delta.y) * 1000) / 1000 } }));
    if (!delta.x && !delta.y) return;
    pushHistory({ type: 'update', changes });
    changes.forEach((change) => commitPlacement(change.placementId, change.after));
  };

  /* -------------------------------------------------------- export canvas */
  const exportSnapshot = async () => {
    if(!await flushEditor())return;
    const stage = stageRef.current;
    if (!stage) return;
    setView(viewRef.current);
    await preloadArtwork(assets);
    // Image hooks commit before capture; draw synchronously after that frame.
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const handles = [...stage.find('.asset-transform-controls'),...stage.find('.venue-edit-controls')];
    const handlesVisible = handles.map(node=>node.visible());
    let url;
    try {
      handles.forEach(node=>node.visible(false));
      stage.draw();
      // Keep editing handles out of the exported floor plan.
      url = stage.toDataURL({ pixelRatio: 2, mimeType: 'image/png' });
    } finally {
      handles.forEach((node,i)=>node.visible(handlesVisible[i]));stage.batchDraw();
    }
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(project?.Proj_Name || 'venflo-layout').replace(/[^\w-]+/g, '-')}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  /** Convert a browser drop event into room coordinates (metres). */
  const dropPointToMetres = (evt) => {
    const stage = stageRef.current;
    if (!stage) return {};
    const box = stage.container().getBoundingClientRect();
    const liveView = viewRef.current;
    const scale = liveView.zoom / 100;
    return {
      x: (evt.clientX - box.left - liveView.x) / scale / SCALE,
      y: (evt.clientY - box.top - liveView.y) / scale / SCALE,
    };
  };

  /* ------------------------------------------------- the assistant's turns */

  /* The room as the two sides can both describe it. Only wall/position/width
     are compared: the editor's blueprint also carries id/hinge/swing, which
     the engine's copy of the same room does not, so stringifying the objects
     would report a change on every turn. */
  const roomSignature = (venue) => (!venue ? 'none' : [
    venue.width, venue.height,
    (venue.doors || []).map((d) => `${d.wall}:${d.position}:${d.width}`).sort().join(','),
    (venue.windows || []).map((w) => `${w.wall}:${w.position}:${w.width}`).sort().join(','),
  ].join('|'));

  /* Called after a chat turn or an undo that changed something, once the store
     already holds the new layout — the slice matcher replaces this project's
     placements wholesale, so the canvas, the Layers panel and the Properties
     panel redraw on their own. What does not fix itself is this component's
     own state, which may now describe rows the assistant has deleted. */
  const handleAssistantTurn = (res) => {
    // A placement write queued moments ago would land after the assistant's
    // and reinstate a position it just moved or deleted.
    placementSave.queue.clear();

    // The selected asset may no longer exist. Only leave the Properties tab if
    // that is actually what happened.
    if (res.placements) {
      const live = new Set(res.placements.map((p) => String(p.AsstP_ID)));
      const sel = selIdRef.current;
      if (sel != null && !live.has(String(sel))) {
        setSelectedId(null);
        // Only leave Properties when the thing it was editing is what went
        // away — an unrelated turn must not yank the planner off the tab.
        setRightTab((t) => (t === 'properties' ? 'asset' : t));
      }
    }
    interactionOverlayRef.current?.clear(); // measured against a layout that is gone

    // AI changes now push to the editor's main history stack (type: 'ai')
    // so they are safely reversible via toolbar undo/redo and Ctrl+Z.

    // A set_room turn rewrote Proj_CustomDimensions. Refreshing the project
    // re-seeds the blueprint effect, which redraws the walls and openings.
    if (roomSignature(res.venue) !== roomSignature(bpRef.current)) {
      // Cancel the pending blueprint write first. A timer armed up to 600 ms
      // ago would otherwise land after the refetch and put the editor's stale
      // local room back over the one the planner just described in chat.
      if (bpTimerRef.current) { clearTimeout(bpTimerRef.current); bpTimerRef.current = null; }
      setSelectedElement(null);            // set_room regenerates door ids
      dispatch(fetchProjects());
    }

    // The assistant asked for a point rather than choosing one. Arming the
    // picker here means the planner does not have to find the control first.
    if (res.needs === 'focus') dispatch(setPickMode(true));
  };

  /* The turn arrives through the store, because the panel that produced it is
     mounted in the shell rather than on this screen.

     `seenTurn` is seeded with the CURRENT counter, not zero. Navigating away
     and back remounts this screen, and a zero seed would make the last turn
     look new — replaying its cleanup, wiping an undo stack it has nothing to
     do with and refetching projects for a change that happened elsewhere. */
  const seenTurnRef = useRef(turnSeq);
  useEffect(() => {
    if (turnSeq === seenTurnRef.current || !lastTurn) return;
    seenTurnRef.current = turnSeq;
    handleAssistantTurn(lastTurn);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turnSeq]);

  /* A click on the plan while the picker is armed, in metres.
     `getRelativePointerPosition` reads Konva's live transform, so it is right
     about pan and zoom without re-deriving either from React state. The room's
     origin is the layer's own (0, 0), so there is no offset term. */
  const handleStagePick = () => {
    const stage = stageRef.current;
    const pt = stage?.getRelativePointerPosition();
    if (!pt) return;
    const xM = pt.x / SCALE;
    const yM = pt.y / SCALE;
    if (xM < 0 || yM < 0 || xM > blueprint.width || yM > blueprint.height
      || !fitsVenue({ x: xM - 0.01, y: yM - 0.01, w: 0.02, h: 0.02 }, blueprint)) {
      // Outside the walls. Clearing beats pinning a spot the solver could
      // never legally use — same rule as the review screen's plan.
      dispatch(clearFocus());
      return;
    }
    // The reducer folds in the one-shot disarm.
    dispatch(setFocus([Math.round(xM * 10) / 10, Math.round(yM * 10) / 10]));
  };

  /* Escape-to-disarm is owned by the Asset tab's chat, which arms the shared
     pick mode in the first place. */

  /* Arranges the assets already on the canvas — it never invents any, so
     with nothing placed there is nothing for it to do and the button says so
     instead of firing a request the server would refuse. */
  const canAutoArrange = projectPlacements.length > 0;
  const handleAutoArrange = async () => {
    if (!canAutoArrange || autoArrangeLoading) return;
    if (!await flushEditor()) return;
    setAutoArrangeLoading(true);
    setGeometryNotice('');
    setAutoArrangeError('');
    setAutoArrangeApplied(false);
    try {
      const action = await dispatch(autoArrangeAsync({ projectId: Number(id), preview: true }));
      if (autoArrangeAsync.fulfilled.match(action)) {
        setAutoArrangePreview(action.payload);
        previewFingerprintRef.current = action.payload.layout_fingerprint;
        previewRevisionRef.current = layoutRevision;
        setAutoArrangeStale(false);
        setSelectedId(null);
      } else {
        const message = typeof action.payload === 'string' ? action.payload : action.payload?.message;
        setGeometryNotice(message || 'Failed to compute Auto-Arrange preview.');
      }
    } finally {
      setAutoArrangeLoading(false);
    }
  };

  const handleRegeneratePreview = async () => {
    await handleAutoArrange();
  };

  const handleCancelAutoArrange = () => {
    setAutoArrangePreview(null);
    setAutoArrangeStale(false);
    setAutoArrangeError('');
  };

  const handleApplyAutoArrange = async () => {
    if (!autoArrangePreview || autoArrangeLoading) return;
    if (autoArrangeStale) {
      await handleAutoArrange();
      return;
    }
    setAutoArrangeLoading(true);
    try {
      const action = await dispatch(autoArrangeAsync({
        projectId: Number(id),
        apply: true,
        body: {
          layout_fingerprint: autoArrangePreview.layout_fingerprint,
          placements: autoArrangePreview.placements,
          notes: autoArrangePreview.notes,
        },
      }));
      if (autoArrangeAsync.fulfilled.match(action)) {
        const moves = autoArrangePreview.diff?.moves || [];
        if (moves.length > 0) {
          const changes = moves.map((m) => ({
            placementId: m.id,
            before: { AsstP_X: m.from[0], AsstP_Y: m.from[1] },
            after: { AsstP_X: m.to[0], AsstP_Y: m.to[1] },
          }));
          pushHistory({ type: 'update', changes });
          const movedIdSet = new Set(moves.map((m) => m.id));
          setAutoArrangeHighlightIds(movedIdSet);
          setTimeout(() => setAutoArrangeHighlightIds(new Set()), 3500);
        }
        setAutoArrangeNotice({
          text: `Applied Auto-Arrange: ${autoArrangePreview.notes?.moved ?? moves.length} asset(s) adjusted with minimal movement.`,
          canUndo: moves.length > 0,
          canVerify: true,
        });
        setAutoArrangePreview(null);
        setAutoArrangeStale(false);
        setAutoArrangeError('');
        setAutoArrangeApplied(true);
      } else {
        const message = typeof action.payload === 'object' && action.payload !== null
          ? (action.payload.message || 'Failed to apply Auto-Arrange.')
          : (action.payload || 'Failed to apply Auto-Arrange.');
        const stale = (typeof action.payload === 'object' && action.payload !== null && action.payload.status === 409)
          || String(message).includes('409')
          || /has changed since/i.test(String(message));
        // Nothing was written. Say so on the preview itself: the panel would
        // otherwise keep advertising an "after" verdict for a layout the
        // server never received, and the planner would have no way to tell
        // the improvement apart from one that is actually in force.
        setAutoArrangeError(message);
        setAutoArrangeApplied(false);
        setAutoArrangeStale(stale);
      }
    } finally {
      setAutoArrangeLoading(false);
    }
  };

  /* Re-run the server's own check on what is stored, so the clearance
     verdict shown after the preview can be verified rather than assumed. */
  const handleVerifyAutoArrange = async () => {
    if (autoArrangeLoading) return;
    setAutoArrangeLoading(true);
    try {
      const action = await dispatch(runCheckAsync(Number(id)));
      if (runCheckAsync.fulfilled.match(action)) {
        const failing = (action.payload.summary?.checks || []).filter((check) => check.status === 'fail');
        const firstTitle = failing[0]?.title || failing[0]?.rule_title;
        setAutoArrangeNotice({
          text: failing.length
            ? `Verified on the saved layout: ${failing.length} check${failing.length === 1 ? '' : 's'} still failing${firstTitle ? ` — ${firstTitle}` : ''}.`
            : 'Verified on the saved layout: every clearance check passes.',
          canUndo: false,
          canVerify: false,
        });
      } else {
        setAutoArrangeError('Could not verify the saved layout. Re-run the check from Constraint Analysis.');
      }
    } finally {
      setAutoArrangeLoading(false);
    }
  };

  const handleUndoAutoArrange = async () => {
    await undo();
    setAutoArrangeNotice(null);
  };
  const handleClearCanvas = async () => {
    if(!await flushEditor())return;
    placementSave.queue.clear();
    dispatch(clearCanvasAsync(Number(id))); setShowClearModal(false); setSelectedId(null);
    setHistory([]); setFuture([]);
  };

  useEffect(() => {
    const keydown = (event) => {
      if (editorLoad.blocked || !canvasContainerRef.current?.contains(document.activeElement) || isTypingTarget(event.target)
        || showClearModal || showSaveVersion || showVersionHistory || projectMenuOpen || historyBusyRef.current || transformActiveRef.current) return;
      const key = event.key.toLowerCase();
      if(venueEditing&&!['v','h','+','=','-','?','0','1','2'].includes(key))return;
      const command = event.ctrlKey || event.metaKey;
      if (command && key === 'z') { event.preventDefault(); if (event.shiftKey) redo(); else undo(); }
      else if (command && key === 'y') { event.preventDefault(); redo(); }
      else if (command && key === 'a') {
        event.preventDefault(); setSelectedElement(null); setSelectedIds(visiblePlacements.map((p) => p.AsstP_ID));
      } else if (command && key === 'd') { event.preventDefault(); if (!event.repeat) duplicateSelection(); }
      else if (key === 'delete' || key === 'backspace') {
        event.preventDefault();
        if (selectedElement) removeElement(selectedElement.kind, selectedElement.id);
        else deleteSelection();
      } else if (key === 'escape') {
        event.preventDefault(); setSelectedId(null); setSelectedElement(null); setPanMode(false);
        interactionOverlayRef.current?.clear(); marqueeRef.current = null; setShowShortcuts(false); dispatch(setPickMode(false));
      } else if (event.shiftKey && (key === '1' || event.code === 'Digit1')) { event.preventDefault(); fitRoom(); }
      else if (event.shiftKey && (key === '2' || event.code === 'Digit2')) { event.preventDefault(); fitSelection(); }
      else if (key === '+' || key === '=') { event.preventDefault(); zoomAt(viewRef.current.zoom * 1.2); }
      else if (key === '-') { event.preventDefault(); zoomAt(viewRef.current.zoom / 1.2); }
      else if (command && key === '0') { event.preventDefault(); zoomAt(100); }
      else if (!command && !event.altKey && key === 'h') { event.preventDefault(); setPanMode(true); dispatch(setPickMode(false)); }
      else if (!command && !event.altKey && key === 'v') { event.preventDefault(); venue.chooseTool('select'); setPanMode(false); dispatch(setPickMode(false)); }
      else if (key.startsWith('arrow')) {
        event.preventDefault();
        const step = event.shiftKey ? 1 : 0.1;
        moveSelection(key === 'arrowleft' ? -step : key === 'arrowright' ? step : 0,
          key === 'arrowup' ? -step : key === 'arrowdown' ? step : 0);
      } else if (key === '?') { event.preventDefault(); setShowShortcuts((open) => !open); }
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  });

  // Window listeners finish the marquee even when the pointer leaves the plan.
  useEffect(() => {
    const point = (event) => {
      const box = canvasContainerRef.current.getBoundingClientRect();
      const v = viewRef.current;
      return { x: (event.clientX - box.left - v.x) / (v.zoom / 100),
        y: (event.clientY - box.top - v.y) / (v.zoom / 100) };
    };
    const move = (event) => {
      if (!marqueeRef.current) return;
      const end = point(event), start = marqueeRef.current.start;
      interactionOverlayRef.current?.update({ marquee: { x: Math.min(start.x, end.x), y: Math.min(start.y, end.y),
        width: Math.abs(start.x - end.x), height: Math.abs(start.y - end.y) } });
    };
    const finish = (event) => {
      const pending = marqueeRef.current;
      if (!pending) return;
      const end = point(event), start = pending.start;
      const x = Math.min(start.x, end.x), y = Math.min(start.y, end.y);
      const width = Math.abs(start.x - end.x), height = Math.abs(start.y - end.y);
      if (Math.max(width, height) * viewRef.current.zoom / 100 > 3) {
        const hits = visiblePlacements.filter((p) => {
          const b = placementBounds(p);
          return b.x <= x + width && b.x + b.width >= x && b.y <= y + height && b.y + b.height >= y;
        }).map((p) => p.AsstP_ID);
        setSelectedIds([...new Set([...pending.previous, ...hits])]);
        if (hits.length) setRightTab('properties');
      }
      marqueeRef.current = null; interactionOverlayRef.current?.clear();
    };
    const cancel = () => { marqueeRef.current = null; interactionOverlayRef.current?.clear(); };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', finish);
    window.addEventListener('blur', cancel);
    return () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', finish);
      window.removeEventListener('blur', cancel);
    };
  });

  const handleVersionSaved = (version) => {
    dispatch(setProjectVersion({ projectId: Number(id), version: version.ProjV_Version }));
    // The save also persists the verdict onto the project (score, violations,
    // last-checked); refresh so the list/dashboard stop showing stale values.
    dispatch(fetchProjects());
    setShowSaveVersion(false);
    setVersionToast(`Saved v${version.ProjV_Version} to the version history.`);
    setTimeout(() => setVersionToast(''), 3500);
  };

  const handleVersionRestored = async (restored, fromNum) => {
    placementSave.queue.clear();
    setSelectedId(null);
    setSelectedElement(null);
    dispatch(setProjectVersion({ projectId: Number(id), version: restored.ProjV_Version }));
    await Promise.all([
      dispatch(fetchProjects()),
      dispatch(fetchPlacementsAsync(Number(id))),
    ]);
    setShowVersionHistory(false);
    setVersionToast(`Restored v${fromNum} as v${restored.ProjV_Version}.`);
    setTimeout(() => setVersionToast(''), 3500);
  };

  /* Leaving the editor is when the layout the planner just built is settled.
     Autosave has kept the server current throughout, so hand over to the check
     that raises the critical notification: drain what is still queued first, or
     the check would judge a layout missing the planner's last edit.

     Page-hide included because closing the tab unmounts React without the
     effect cleanup running in the same way; `keepalive` lets the request
     outlive the document. */
  const exitReportedRef = useRef(false);
  const reportExit = () => {
    if (exitReportedRef.current) return;
    exitReportedRef.current = true;
    placementSave.queue.flush()
      .catch(() => {})            // a failed save is already surfaced in-canvas
      .then(() => dispatch(reportLayoutExitAsync(Number(id))));
  };
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') reportExit(); };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      reportExit();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const filteredAssets = assets.filter((a) => !assetSearch || a.Asset_Name.toLowerCase().includes(assetSearch.toLowerCase()) || a.Asset_Category.toLowerCase().includes(assetSearch.toLowerCase()));
  const standardAssets = filteredAssets.filter((a) => !isFree || !a.Asset_IsPro);
  const scaleBar = getCanvasScale(zoom, canvasSize.w, SCALE);

  if (!project) {
    if(editorLoad.blocked)return <div className="relative flex min-h-80 flex-1"><EditorLoadingScreen phase={editorLoad.phase} error={editorLoad.error} onRetry={editorLoad.retry}/></div>;
    return (
      <div className="text-center py-12">
        <p className="text-venflo-text-soft mb-4">Project not found. Create one first.</p>
        <Link to="/planner/dashboard" className="px-4 py-2 bg-venflo-blue text-white rounded-lg text-sm">Go to Dashboard</Link>
      </div>
    );
  }

  return (
    <div className="relative flex flex-col h-full min-h-0">
      <div className="contents" inert={editorLoad.blocked} aria-busy={editorLoad.pending}>
      {/* Canvas write failures were previously silent: the optimistic change
          stayed on screen and the user believed it had saved. */}
      {canvasError && (
        <div className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 flex-shrink-0">
          <span className="text-[12.5px] font-medium text-red-800">
            {canvasError} Your last change may not have been saved.
          </span>
          <button
            onClick={() => dispatch(fetchPlacementsAsync(Number(id)))}
            className="shrink-0 rounded-md border border-red-300 px-2.5 py-1 text-[11.5px] font-bold text-red-800 hover:bg-red-100"
          >
            Reload from server
          </button>
        </div>
      )}
      {placementSave.error&&<div role="alert" className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
        <span>Asset changes are still on this canvas but could not be saved: {placementSave.error}</span>
        <button className="shrink-0 rounded-md border border-red-300 px-2.5 py-1 font-semibold" onClick={()=>placementSave.queue.flush().catch(()=>{})}>Retry saving</button>
      </div>}
      {versionToast && (
        <div className="mb-3 rounded-lg border border-venflo-green/25 bg-venflo-green-tint px-3.5 py-2.5 text-[12.5px] font-semibold text-venflo-green flex-shrink-0">
          {versionToast}
        </div>
      )}
      {/* Full canvas workspace with floating controls. */}
      <div className="editor-body relative flex flex-1 overflow-hidden min-h-0">
        {/* CENTER: CANVAS — CSS grid background + transparent Konva stage filling the container */}
        <div
          ref={canvasContainerRef}
          role="region" aria-label="Layout canvas" aria-describedby="canvas-shortcuts-hint" tabIndex={0}
          className="flex-1 min-w-0 bg-white border border-venflo-border rounded-xl relative overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue"
          style={{ touchAction: 'none' }}
          onPointerDownCapture={onPointerDownCapture}
          onMouseDownCapture={(event) => { if (event.target.closest('[data-canvas-ui]')) return; if (handActive || event.button === 1) { event.preventDefault(); event.stopPropagation(); } }}
          onAuxClick={(event) => { if (event.button === 1) event.preventDefault(); }}
          /* Real drop target. The palette advertised "Drag from the Asset
             panel" but was wired to onClick, so dragging did nothing at all. */
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
            const draggedAsset = draggingPaletteAssetRef.current;
            if (!draggedAsset) return;
            const point = dropPointToMetres(e);
            if (point.x == null || point.y == null) return;
            const wM = draggedAsset.Asset_Dimensions?.width || 1;
            const hM = draggedAsset.Asset_Dimensions?.height || 1;
            const snapX = Math.round((point.x - wM / 2) * 2) / 2;
            const snapY = Math.round((point.y - hM / 2) * 2) / 2;
            const snapKey = `${draggedAsset.Asset_ID}:${snapX}:${snapY}`;
            if (lastDropSnapKeyRef.current === snapKey) return;
            lastDropSnapKeyRef.current = snapKey;
            const resolved = resolveDropPlacement(draggedAsset, point.x, point.y);
            interactionOverlayRef.current?.update({
              placement: { ...resolved, asset: draggedAsset },
              measure: resolved.valid ? { id: '__drop_preview__', x: resolved.x, y: resolved.y, w: resolved.w, h: resolved.h, rotation: 0 } : null,
            });
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) clearDropPreview();
          }}
          onDrop={(e) => {
            e.preventDefault();
            draggingPaletteAssetRef.current = null;
            clearDropPreview();
            const roomShape=e.dataTransfer.getData('application/venflo-room');
            if(['square','l','u','t'].includes(roomShape)){
              const point=dropPointToMetres(e);setRightTab('venue');setPanMode(false);
              venue.placeRoom(roomShape,[point.x,point.y]);return;
            }
            const assetId = e.dataTransfer.getData('application/venflo-asset');
            if (!assetId) return;
            const asset = assets.find((a) => String(a.Asset_ID) === String(assetId));
            if (!asset) return;
            const { x, y } = dropPointToMetres(e);
            handleDropFromPalette(asset, x, y);
          }}
        >
          <div ref={projectMenuRef} data-canvas-ui="" className="editor-project-menu">
            <button type="button" aria-label={project.Proj_Name + ' — Layout Editor menu'} aria-haspopup="menu"
              aria-expanded={projectMenuOpen} aria-controls="editor-project-actions"
              onClick={() => setProjectMenuOpen(!projectMenuOpen)}
              className="editor-project-trigger flex w-full items-center justify-between gap-4 rounded-xl border border-venflo-blue bg-venflo-blue px-4 py-3 text-left text-white shadow-sm hover:bg-venflo-blue-light">
              <span className="flex min-w-0 flex-col gap-[3px]">
                <span className="truncate text-[18px] font-bold leading-tight text-white">{project.Proj_Name}</span>
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-white/75">
                  <span>Layout Editor</span>
                  <span aria-hidden="true">·</span>
                  <span role="status" className={placementSave.error || (venue.dirty && venue.error) ? 'text-amber-200' : 'text-white/80'}>
                    {placementSave.error || (venue.dirty && venue.error)
                      ? 'Save failed'
                      : placementSave.pending || (venue.dirty && venue.pending)
                        ? 'Saving…'
                        : 'Auto-saved'}
                  </span>
                </span>
              </span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true" className={projectMenuOpen ? 'rotate-180 shrink-0' : 'shrink-0'}>
                <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            {projectMenuOpen && (
              <div id="editor-project-actions" role="menu" aria-label="Project actions" className="mt-2 rounded-xl border border-venflo-border bg-white p-1.5 shadow-lg">
                <button role="menuitem" onClick={async() => { setProjectMenuOpen(false);if(await flushEditor())setShowSaveVersion(true); }} className="editor-project-action">Save Version</button>
                <button role="menuitem" onClick={async() => { setProjectMenuOpen(false);if(await flushEditor())setShowVersionHistory(true); }} className="editor-project-action">Version History</button>
                <button role="menuitem" onClick={() => { setProjectMenuOpen(false); exportSnapshot(); }} className="editor-project-action">Export Image</button>
                <button role="menuitem" aria-expanded={layersOpen} aria-controls="editor-layers"
                  onClick={() => { setProjectMenuOpen(false); setLayersOpen(!layersOpen); }} className="editor-project-action">Layers</button>
              </div>
            )}
          </div>
        {/* Layers opens over the plan from the project menu. */}
        <div id="editor-layers" data-open={layersOpen} data-canvas-ui="" hidden={!layersOpen} className="editor-layers bg-white border border-venflo-border rounded-xl p-3.5 flex flex-col overflow-y-auto">
          <div className="mb-2 flex items-center justify-between"><p className="text-[11px] font-bold text-venflo-text-soft uppercase">Layers</p><button aria-label="Close layers" onClick={() => setLayersOpen(false)} className="h-7 w-7 rounded-md hover:bg-venflo-navy-tint">×</button></div>

          {/* Venue structure layer */}
          <div className="flex items-center gap-2 px-1.5 py-2 rounded-[7px] text-[12.5px] cursor-pointer hover:bg-[#F7F8FC]">
            <span className="text-venflo-text-soft flex-shrink-0 cursor-grab"><IconDrag /></span>
            <span className="flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-venflo-text">Walls &amp; Structure</span>
            <span className="flex-shrink-0 cursor-pointer text-venflo-text-soft" onClick={() => setHiddenLayers({ ...hiddenLayers, walls: !hiddenLayers.walls })}><IconEye off={hiddenLayers.walls} /></span>
          </div>

          {/* Placements as layers, grouped by asset name */}
          {(() => {
            const layerGroups = {};
            projectPlacements.forEach((p) => {
              const a = assets.find((as) => String(as.Asset_ID) === String(p.AsstP_AssetID));
              const name = a?.Asset_Name || p.AsstP_Label || 'Unknown';
              if (!layerGroups[name]) layerGroups[name] = [];
              layerGroups[name].push(p);
            });
            return Object.entries(layerGroups).map(([name, items]) => (
              <div key={name} className={`flex items-center gap-2 px-1.5 py-2 rounded-[7px] text-[12.5px] cursor-pointer hover:bg-[#F7F8FC] ${items.some((p) => isSelected(p.AsstP_ID)) ? 'bg-venflo-navy-tint text-venflo-blue font-bold' : ''}`}
                onClick={(event) => { if (items.length > 0) { selectAsset(items[0].AsstP_ID, event.shiftKey); canvasContainerRef.current?.focus(); } }}>
                <span className="text-venflo-text-soft flex-shrink-0 cursor-grab"><IconDrag /></span>
                <span className="flex-1 overflow-hidden text-ellipsis whitespace-nowrap">{name}{items.length > 1 ? ` (x${items.length})` : ''}</span>
                <span className="flex-shrink-0 cursor-pointer text-venflo-text-soft" onClick={(e) => { e.stopPropagation(); setHiddenLayers({ ...hiddenLayers, [name]: !hiddenLayers[name] }); }}><IconEye off={hiddenLayers[name]} /></span>
              </div>
            ));
          })()}

          {projectPlacements.length === 0 && (
            <p className="text-[11px] text-venflo-text-soft px-1.5 py-2">No assets placed yet. Drag from the Asset panel.</p>
          )}

        </div>

          {/* CSS grid background — synced with Konva pan position */}
          {geometryNotice&&<div role="status" data-canvas-ui="" className="absolute bottom-24 left-4 right-4 z-30 flex items-start justify-between gap-3 rounded-lg border border-venflo-border bg-white p-3 text-xs leading-relaxed text-venflo-text shadow-lg">
            <p>{geometryNotice}</p><button type="button" onClick={()=>setGeometryNotice('')} className="font-semibold text-venflo-blue">Dismiss</button>
          </div>}
          {venue.error&&rightTab==='venue'&&<div role="alert" data-canvas-ui="" className="absolute bottom-24 left-4 right-4 z-30 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-white p-3 text-xs text-red-700 shadow-lg"><span>Venue changes need attention: {venue.error}</span><button type="button" onClick={()=>setInspectorOpen(true)} className="shrink-0 font-semibold text-venflo-blue">Review Venue</button></div>}

          {/* Auto-Arrange Result Panel */}
          {autoArrangePreview && (
            <div
              data-canvas-ui=""
              role="dialog"
              aria-label="Auto-Arrange Preview"
              className="absolute top-4 right-4 z-40 w-96 max-w-[calc(100%-32px)] bg-white rounded-xl shadow-2xl border border-venflo-border p-4 flex flex-col gap-3"
            >
              {/* Header */}
              <div className="flex items-center justify-between pb-2 border-b border-venflo-border">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-md bg-venflo-navy-tint text-venflo-blue flex items-center justify-center font-bold">
                    <IconThunder />
                  </span>
                  <h3 className="text-sm font-bold text-venflo-text">Auto-Arrange Preview</h3>
                </div>
                <button
                  type="button"
                  onClick={handleCancelAutoArrange}
                  aria-label="Close preview"
                  className="w-6 h-6 rounded flex items-center justify-center text-venflo-text-soft hover:bg-venflo-navy-tint hover:text-venflo-text font-bold text-sm cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {/* Badges: Moved, Unchanged, Unresolved */}
              <div className="grid grid-cols-3 gap-2">
                <div className="flex flex-col items-center justify-center p-2 rounded-lg bg-blue-50 border border-blue-100">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700">Moved</span>
                  <span className="text-base font-extrabold text-blue-900">
                    {autoArrangePreview.stats?.moved ?? autoArrangePreview.diff?.moves?.length ?? 0}
                  </span>
                </div>
                <div className="flex flex-col items-center justify-center p-2 rounded-lg bg-slate-50 border border-slate-200">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600">Unchanged</span>
                  <span className="text-base font-extrabold text-slate-800">
                    {autoArrangePreview.stats?.unchanged ?? 0}
                  </span>
                </div>
                <div
                  className={`flex flex-col items-center justify-center p-2 rounded-lg border ${
                    (autoArrangePreview.stats?.unresolved || autoArrangePreview.notes?.unresolved?.length)
                      ? 'bg-amber-50 border-amber-200 text-amber-900'
                      : 'bg-slate-50 border-slate-200 text-slate-400'
                  }`}
                >
                  <span className="text-[10px] font-bold uppercase tracking-wider">Unresolved</span>
                  <span className="text-base font-extrabold">
                    {(autoArrangePreview.stats?.unresolved ?? autoArrangePreview.notes?.unresolved?.length) || 0}
                  </span>
                </div>
              </div>

              {/* Explanation */}
              <p className="text-xs text-venflo-text leading-relaxed">
                {autoArrangePreview.explanation || autoArrangePreview.notes?.explanation || 'Preview of optimized asset positions.'}
              </p>

              {/* Venue issues alert (unfixable structural properties) */}
              {autoArrangePreview.venue_issues?.length > 0 && (
                <div className="rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-xs text-amber-900">
                  <p className="font-bold mb-1 flex items-center gap-1.5">
                    <span>⚠️</span> Venue Property (Fixed Structure):
                  </p>
                  <ul className="list-disc pl-4 space-y-0.5 text-[11.5px] leading-snug">
                    {autoArrangePreview.venue_issues.map((issue, idx) => (
                      <li key={idx}>{issue}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Unresolved assets alert */}
              {autoArrangePreview.notes?.unresolved?.length > 0 && (
                <div className="rounded-lg bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-900">
                  <p className="font-bold mb-0.5">Could not be safely moved:</p>
                  <p className="text-[11.5px]">{autoArrangePreview.notes.unresolved.join(', ')}</p>
                </div>
              )}

              {/* Before and After Checks */}
              {(() => {
                const beforeChecks = autoArrangePreview.before_summary?.checks || [];
                const afterChecks = autoArrangePreview.after_summary?.checks || autoArrangePreview.summary?.checks || [];
                // A preview whose save failed never reached the layout, so no
                // check moved. Showing the projected "after" here would be
                // reporting an improvement that does not exist.
                const unsaved = Boolean(autoArrangeError) && !autoArrangeApplied;
                const relevant = afterChecks.filter((after) => {
                  const before = beforeChecks.find((b) => b.rule_id === after.rule_id);
                  return (before && before.status !== after.status) || after.status !== 'pass' || (before && before.status !== 'pass');
                });
                if (relevant.length === 0) return null;
                return (
                  <div className="border-t border-venflo-border pt-2">
                    <p className="text-[10.5px] font-bold text-venflo-text-soft uppercase tracking-wider mb-1.5">
                      {unsaved ? 'Checks — not applied' : 'Relevant Checks'}
                    </p>
                    <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
                      {relevant.map((check) => {
                        const before = beforeChecks.find((b) => b.rule_id === check.rule_id);
                        const statusBefore = before?.status || 'pass';
                        const statusAfter = unsaved ? statusBefore : (check.status || 'pass');
                        return (
                          <div key={check.rule_id} className="flex items-center justify-between text-xs py-1 px-2 rounded bg-[#F8FAFC] border border-slate-200/60">
                            <span className="font-medium text-venflo-text truncate pr-2">{check.title || check.rule_title}</span>
                            {unsaved ? (
                              <span className="shrink-0 text-[11px] font-semibold text-venflo-text-soft">unchanged</span>
                            ) : (
                              <span className="flex items-center gap-1.5 shrink-0 text-[11px]">
                                <span className={`capitalize ${statusBefore === 'pass' ? 'text-emerald-600' : 'text-rose-600 font-semibold'}`}>{statusBefore}</span>
                                <span className="text-slate-400">→</span>
                                <span className={`capitalize font-bold ${statusAfter === 'pass' ? 'text-emerald-600' : 'text-rose-600'}`}>{statusAfter}</span>
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* Save failed — the arrangement is still only a preview */}
              {autoArrangeError && (
                <div role="alert" className="rounded-lg bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-900">
                  <p className="font-bold">Not saved — the layout is unchanged</p>
                  <p className="text-[11.5px] mt-0.5">{autoArrangeError}</p>
                  <p className="text-[11.5px] mt-1">
                    Nothing was written, so no clearance was improved. Retry the apply, or verify what is actually saved now.
                  </p>
                  <button
                    type="button"
                    onClick={handleVerifyAutoArrange}
                    disabled={autoArrangeLoading}
                    className="mt-2 font-bold text-venflo-blue hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    {autoArrangeLoading ? 'Verifying…' : 'Verify saved layout'}
                  </button>
                </div>
              )}

              {/* Stale Warning */}
              {autoArrangeStale && (
                <div className="rounded-lg bg-amber-50 border border-amber-300 p-2.5 text-xs text-amber-900">
                  <p className="font-bold">Layout Changed</p>
                  <p className="text-[11.5px] mt-0.5">The canvas was edited after this preview was generated. Regenerate preview before applying.</p>
                </div>
              )}

              {/* Saves that succeeded can be verified against what was stored. */}
              {autoArrangeApplied && !autoArrangeError && (
                <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-2.5 text-xs text-emerald-900">
                  <p className="font-bold">Saved</p>
                  <p className="text-[11.5px] mt-0.5">The checks above describe the layout that was written.</p>
                  <button
                    type="button"
                    onClick={handleVerifyAutoArrange}
                    disabled={autoArrangeLoading}
                    className="mt-1.5 font-bold text-venflo-blue hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    {autoArrangeLoading ? 'Verifying…' : 'Verify saved layout'}
                  </button>
                </div>
              )}

              {/* Actions: Cancel / Regenerate / Dismiss / Apply */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-venflo-border">
                <button
                  type="button"
                  onClick={handleCancelAutoArrange}
                  className="px-3 py-1.5 text-xs font-semibold text-venflo-text bg-white border border-venflo-border rounded-lg hover:bg-[#F7F8FC] cursor-pointer"
                >
                  Cancel
                </button>
                {autoArrangeStale ? (
                  <button
                    type="button"
                    onClick={handleRegeneratePreview}
                    disabled={autoArrangeLoading}
                    className="px-3.5 py-1.5 text-xs font-semibold text-white bg-venflo-blue rounded-lg hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                  >
                    {autoArrangeLoading ? 'Regenerating...' : 'Regenerate Preview'}
                  </button>
                ) : autoArrangePreview.no_useful_changes ? (
                  <button
                    type="button"
                    onClick={handleCancelAutoArrange}
                    className="px-3.5 py-1.5 text-xs font-semibold text-white bg-venflo-blue rounded-lg hover:bg-blue-700 cursor-pointer"
                  >
                    Close
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleApplyAutoArrange}
                    disabled={autoArrangeLoading}
                    className="px-3.5 py-1.5 text-xs font-semibold text-white bg-venflo-blue rounded-lg hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                  >
                    {autoArrangeLoading ? 'Applying...' : autoArrangeError ? 'Retry Apply' : 'Apply Changes'}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Auto-Arrange Toast Notice with Undo & Verify */}
          {autoArrangeNotice && (
            <div role="status" data-canvas-ui="" className="absolute bottom-24 left-4 right-4 z-40 flex items-center justify-between gap-3 rounded-lg border border-venflo-blue/30 bg-white p-3 text-xs text-venflo-text shadow-xl">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                <span>{autoArrangeNotice.text}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {autoArrangeNotice.canVerify && (
                  <button
                    type="button"
                    onClick={handleVerifyAutoArrange}
                    disabled={autoArrangeLoading}
                    className="font-bold text-venflo-blue hover:underline px-2 py-1 rounded hover:bg-venflo-navy-tint disabled:opacity-50 cursor-pointer"
                  >
                    {autoArrangeLoading ? 'Verifying…' : 'Verify saved layout'}
                  </button>
                )}
                {autoArrangeNotice.canUndo && (
                  <button
                    type="button"
                    onClick={handleUndoAutoArrange}
                    className="font-bold text-venflo-blue hover:underline px-2 py-1 rounded hover:bg-venflo-navy-tint cursor-pointer"
                  >
                    Undo Auto-Arrange
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAutoArrangeNotice(null)}
                  className="text-venflo-text-soft hover:text-venflo-text px-1 cursor-pointer font-bold"
                >
                  ✕
                </button>
              </div>
            </div>
          )}
          {showGrid && (
            <div ref={gridRef} className="absolute inset-0 pointer-events-none" style={{
              backgroundImage:
                'linear-gradient(rgba(27,29,41,0.16) 1px, transparent 1px), ' +
                'linear-gradient(90deg, rgba(27,29,41,0.16) 1px, transparent 1px), ' +
                'linear-gradient(rgba(27,29,41,0.28) 1px, transparent 1px), ' +
                'linear-gradient(90deg, rgba(27,29,41,0.28) 1px, transparent 1px)',
              backgroundSize: `${SCALE * zoom / 100}px ${SCALE * zoom / 100}px, ${SCALE * zoom / 100}px ${SCALE * zoom / 100}px, ${SCALE * 5 * zoom / 100}px ${SCALE * 5 * zoom / 100}px, ${SCALE * 5 * zoom / 100}px ${SCALE * 5 * zoom / 100}px`,
              backgroundPosition: `${stagePos.x}px ${stagePos.y}px`,
            }} />
          )}

          {/* Pointer capture handles hand navigation before Konva can drag an asset. */}
          <div
            className="absolute inset-0 flex items-center justify-center z-10"
            style={{
              background: 'transparent',
              cursor: isPanning ? 'grabbing' : handActive ? 'grab' : pickMode ? 'crosshair' : 'default',
            }}
          >
            {!editorLoad.blocked && canvasSize.w > 0 && canvasSize.h > 0 && (
              <Stage
                ref={stageRef}
                width={canvasSize.w}
                height={canvasSize.h}
                x={stagePos.x}
                y={stagePos.y}
                scaleX={zoom / 100}
                scaleY={zoom / 100}
                onClick={(e) => {
                  if(venueEditing&&!handActive){venue.click(e);return;}
                  if (pickMode && !handActive && e.evt.button === 0) handleStagePick();
                }}
                onTap={(e) => {
                  if (handActive) return;
                  if(venueEditing){venue.click({...e,evt:{...e.evt,button:0}});return;}
                  if (pickMode) { handleStagePick(); return; }
                  if (e.target === e.target.getStage() || e.target.name()?.startsWith('room-')) { setSelectedId(null); setSelectedElement(null); venue.setSelection(null); }
                }}
                onMouseMove={venueEditing?venue.pointerMove:undefined}
                onMouseDown={(e) => {
                  if (pickMode || handActive || venueEditing || e.evt.button !== 0) return;
                  if (e.target === e.target.getStage() || e.target.name()?.startsWith('room-')) {
                    const start = stageRef.current.getRelativePointerPosition();
                    marqueeRef.current = { start, previous: e.evt.shiftKey ? selectedIds : [] };
                    if (!e.evt.shiftKey) setSelectedId(null);
                    setSelectedElement(null);
                    venue.setSelection(null);
                    e.evt.preventDefault();
                  }
                }}
              >
                <Layer>
                  {/* Architectural blueprint venue shell: walls, doors, windows, dimensions */}
                  {!hiddenLayers.walls && (venue.compiled?venue.scene:(
                    <MemoBlueprintVenue
                      width={blueprint.width}
                      height={blueprint.height}
                      doors={blueprint.doors}
                      windows={blueprint.windows}
                      columns={blueprint.columns}
                      partitions={blueprint.partitions}
                      boundary={blueprint.boundary}
                      scale={SCALE}
                      /* Doors and windows stop click events reaching the stage,
                         so they have to stand down while the picker is armed —
                         otherwise a point chosen over a doorway selects the
                         door instead. Structural editing is handled by the same stage
                         when the Venue inspector is open. */
                      interactive={!pickMode && !handActive && !irregularBoundary}
                      selected={selectedElement}
                      onSelect={(element) => {setSelectedId(null);setSelectedElement(null);setRightTab('venue');setInspectorOpen(true);venue.setSelection({kind:element.kind==='door'||element.kind==='window'?'opening':element.kind,id:element.id});}}
                      onMove={moveElement}
                    />
                  ))}
                </Layer>
                <Layer>
                  {/* Placed assets — technical drawing style: light tint fill, dark outline, dark label */}
                  <Group ref={assetSceneRef}>
                  {visiblePlacements.map((p) => {
                    const asset = assetById.get(String(p.AsstP_AssetID));
                    const wPx = (p.AsstP_Width || asset.Asset_Dimensions?.width || 1) * SCALE;
                    const hPx = (p.AsstP_Height || asset.Asset_Dimensions?.height || 1) * SCALE;
                    const isSel = isSelected(p.AsstP_ID);
                    return (
                      <Fragment key={p.AsstP_ID}>
                      <Group
                        ref={(node) => { if (node) assetNodesRef.current.set(p.AsstP_ID, node); else assetNodesRef.current.delete(p.AsstP_ID); }}
                        /* Rotation is applied about the asset's CENTRE, so the
                           group is positioned at the centre and offset back by
                           half its size. AsstP_X/Y stay top-left in the data.
                           Previously AsstP_Rotation was stored and edited but
                           never rendered — the slider moved and nothing turned. */
                        x={p.AsstP_X * SCALE + wPx / 2}
                        y={p.AsstP_Y * SCALE + hPx / 2}
                        offsetX={wPx / 2}
                        offsetY={hPx / 2}
                        rotation={p.AsstP_Rotation || 0}
                        draggable={!handActive && !pickMode && !venue.drawing && !historyBusy && !isPositionLocked(p)}
                        /* "Put a chair here" next to an existing table is an
                           ordinary request, so a point may be picked over an
                           asset — which means placed assets must not swallow
                           the click while the picker is armed. */
                        listening={!pickMode && !venue.drawing}
                        onClick={(e) => { if (!handActive && e.evt.button === 0){venue.setSelection(null);if(venueEditing){setRightTab('properties');}selectAsset(p.AsstP_ID, e.evt.shiftKey);} }}
                        onTap={() => { if (!handActive) selectAsset(p.AsstP_ID); }}
                        onDblClick={(e) => { if (e.evt.button === 0) openAssetProperties(p.AsstP_ID); }}
                        onDblTap={() => openAssetProperties(p.AsstP_ID)}
                        onMouseEnter={() => { if (!handActive && !pickMode && !venue.drawing) setHoveredAssetId(p.AsstP_ID); }}
                        onMouseLeave={() => setHoveredAssetId((cur) => (cur === p.AsstP_ID ? null : cur))}
                        onDragStart={() => {
                          if (isPositionLocked(p)) return;
                          const items = (isSel ? selection : [p]).filter((item) => !isPositionLocked(item));
                          if (!items.length) return;
                          assetSceneRef.current?.clearCache();
                          const nodes = items.flatMap((item) => [assetNodesRef.current.get(item.AsstP_ID), assetLabelNodesRef.current.get(item.AsstP_ID)]).map((node) => {
                            if (!node?.getParent || !dragLayerRef.current) return null;
                            return { node, parent: node.getParent(), index: node.zIndex() };
                          }).filter(Boolean);
                          nodes.forEach(({ node }) => node.moveTo(dragLayerRef.current));
                          const movingIds = new Set(items.map((item) => String(item.AsstP_ID)));
                          const toSnapBox = (item) => {
                            const size = placementSize(item);
                            return { id: item.AsstP_ID, x: item.AsstP_X, y: item.AsstP_Y, w: size.w, h: size.h, rotation: item.AsstP_Rotation || 0 };
                          };
                          const movingBoxes = items.map(toSnapBox);
                          const stationaryBoxes = projectPlacements.filter((pl) => !movingIds.has(String(pl.AsstP_ID))).map(toSnapBox);
                          dragSessionRef.current = {
                            placements: items.map((item) => ({ ...item })),
                            movingBoxes,
                            stationaryBoxes,
                            snapState: {},
                            origin: p,
                            nodes,
                            delta: { x: 0, y: 0 },
                            selectOnEnd: !isSel,
                          };
                        }}
                        onDragMove={(e) => {
                          const session = dragSessionRef.current;
                          if (!session) return;
                          const wM = p.AsstP_Width || asset.Asset_Dimensions?.width || 1;
                          const hM = p.AsstP_Height || asset.Asset_Dimensions?.height || 1;
                          let dx = (e.target.x() - wPx / 2) / SCALE - session.origin.AsstP_X;
                          let dy = (e.target.y() - hPx / 2) / SCALE - session.origin.AsstP_Y;
                          let lockAxis = null;
                          if (e.evt?.shiftKey) {
                            if (Math.abs(dx) > Math.abs(dy)) { dy = 0; lockAxis = 'x'; }
                            else { dx = 0; lockAxis = 'y'; }
                          }
                          const snapped = snapAssetDrag({
                            moving: session.movingBoxes,
                            stationary: session.stationaryBoxes,
                            room: blueprint,
                            rawDelta: { x: dx, y: dy },
                            zoom: viewRef.current.zoom,
                            scale: SCALE,
                            gridEnabled: showGrid,
                            snapEnabled,
                            free: Boolean(e.evt?.altKey),
                            lockAxis,
                            state: session.snapState,
                          });
                          session.snapState = snapped.nextState;
                          const delta = groupDelta(session.placements, snapped.dx, snapped.dy, session.delta || { x: 0, y: 0 });
                          session.delta = { x: delta.x, y: delta.y };
                          sendPlacementPreview(id, session.placements.map((item) => ({ AsstP_ID: item.AsstP_ID,
                            AsstP_X: item.AsstP_X + delta.x, AsstP_Y: item.AsstP_Y + delta.y })));
                          const nextInvalid=delta.valid===false?p.AsstP_ID:null;
                          if(session.invalid!==nextInvalid){session.invalid=nextInvalid;setDragInvalidId(nextInvalid);}
                          session.placements.forEach((item) => {
                            const size = placementSize(item);
                            assetNodesRef.current.get(item.AsstP_ID)?.position({
                              x: (item.AsstP_X + delta.x + size.w / 2) * SCALE,
                              y: (item.AsstP_Y + delta.y + size.h / 2) * SCALE,
                            });
                            assetLabelNodesRef.current.get(item.AsstP_ID)?.position(assetLabelPosition({
                              x: item.AsstP_X + delta.x, y: item.AsstP_Y + delta.y,
                              w: size.w, h: size.h, rotation: item.AsstP_Rotation || 0 }, SCALE));
                          });
                          dragLayerRef.current?.batchDraw?.();
                          interactionOverlayRef.current?.update({
                            measure: { id: p.AsstP_ID, x: session.origin.AsstP_X + delta.x, y: session.origin.AsstP_Y + delta.y,
                                       w: wM, h: hM, rotation: p.AsstP_Rotation || 0 },
                            snapGuides: delta.valid === false ? [] : snapped.guides,
                          });
                        }}
                        onDragEnd={() => {
                          const session = dragSessionRef.current;
                          interactionOverlayRef.current?.clear();
                          setDragInvalidId(null);
                          dragSessionRef.current = null;
                          if (!session) return;
                          if (session.selectOnEnd) selectAsset(p.AsstP_ID);
                          // Return nodes to their original stacking order before
                          // React commits the persisted placement coordinates.
                          session.nodes?.sort((a, b) => a.index - b.index).forEach(({ node, parent, index }) => { node.moveTo(parent); node.zIndex(index); });
                          const delta = session.delta || { x: 0, y: 0 };
                          const changes = session.placements.map((item) => ({ placementId: item.AsstP_ID,
                            before: { AsstP_X: item.AsstP_X, AsstP_Y: item.AsstP_Y },
                            after: { AsstP_X: Math.round((item.AsstP_X + delta.x) * 1000) / 1000, AsstP_Y: Math.round((item.AsstP_Y + delta.y) * 1000) / 1000 } }));
                          changes.forEach((change) => {
                            const item = session.placements.find((pl) => pl.AsstP_ID === change.placementId);
                            const size = placementSize(item);
                            assetNodesRef.current.get(change.placementId)?.position({
                              x: (change.after.AsstP_X + size.w / 2) * SCALE,
                              y: (change.after.AsstP_Y + size.h / 2) * SCALE,
                            });
                            assetLabelNodesRef.current.get(change.placementId)?.position(assetLabelPosition({
                              x: change.after.AsstP_X, y: change.after.AsstP_Y,
                              w: size.w, h: size.h, rotation: item.AsstP_Rotation || 0 }, SCALE));
                            commitPlacement(change.placementId, change.after);
                          });
                          if (delta.x || delta.y) pushHistory({ type: 'update', changes });
                        }}
                      >
                        {(aiHighlightedIds.has(p.AsstP_ID) || autoArrangeHighlightIds.has(p.AsstP_ID)) && (
                          <Rect
                            x={-wPx / 2 - 4}
                            y={-hPx / 2 - 4}
                            width={wPx + 8}
                            height={hPx + 8}
                            stroke="#2563EB"
                            strokeWidth={3}
                            dash={[6, 3]}
                            cornerRadius={6}
                            listening={false}
                          />
                        )}
                        {autoArrangePreview?.diff?.moves?.some((m) => String(m.id) === String(p.AsstP_ID)) && (
                          <Rect
                            x={-wPx / 2 - 3}
                            y={-hPx / 2 - 3}
                            width={wPx + 6}
                            height={hPx + 6}
                            stroke="#0284C7"
                            strokeWidth={2}
                            dash={[4, 2]}
                            cornerRadius={4}
                            listening={false}
                          />
                        )}
                        <AssetSprite asset={asset} width={wPx} height={hPx} selected={isSel} hovered={hoveredAssetId === p.AsstP_ID} invalid={dragInvalidId === p.AsstP_ID} showLabel={false} stretchArtwork />
                      </Group>
                      <AssetLabel ref={(node) => { if (node) assetLabelNodesRef.current.set(p.AsstP_ID, node); else assetLabelNodesRef.current.delete(p.AsstP_ID); }}
                        placement={p} size={{ w: wPx / SCALE, h: hPx / SCALE }} scale={SCALE}
                        text={p.AsstP_Label || asset.Asset_Name || ''} visible={showAssetNames} />
                      </Fragment>
                    );
                  })}
                  {pendingDrops.map(item=><Group key={item.id} name="pending-placement" x={item.x*SCALE} y={item.y*SCALE} opacity={.65} listening={false}>
                    <AssetSprite asset={item.asset} width={item.w*SCALE} height={item.h*SCALE} showLabel={false} stretchArtwork/>
                  </Group>)}
                  {/* AI Preview Overlay: additions, moves, removals */}
                  {aiPreview?.diff?.additions?.map((item, idx) => {
                    const assetDef = standardAssets.find((a) => a.Asset_ID === item.Asset_ID || a.Asset_Name === item.name) || { Asset_Name: item.name };
                    const wPx = (item.w || 1.5) * SCALE;
                    const hPx = (item.h || 1.5) * SCALE;
                    return (
                      <Group key={`ai-add-${item.id || idx}`} name="ai-preview-add" x={item.x * SCALE} y={item.y * SCALE} opacity={0.8} listening={false}>
                        <Rect width={wPx} height={hPx} stroke="#10B981" strokeWidth={2} dash={[5, 3]} cornerRadius={4} fill="rgba(16, 185, 129, 0.15)" />
                        <AssetSprite asset={assetDef} width={wPx} height={hPx} showLabel={false} stretchArtwork />
                      </Group>
                    );
                  })}
                  {aiPreview?.diff?.moves?.map((item, idx) => {
                    const assetDef = standardAssets.find((a) => a.Asset_ID === item.Asset_ID || a.Asset_Name === item.name) || { Asset_Name: item.name };
                    const wPx = (item.w || 1.5) * SCALE;
                    const hPx = (item.h || 1.5) * SCALE;
                    return (
                      <Group key={`ai-move-${item.id || idx}`} name="ai-preview-move" listening={false}>
                        <Line
                          points={[item.from[0] * SCALE + wPx / 2, item.from[1] * SCALE + hPx / 2, item.to[0] * SCALE + wPx / 2, item.to[1] * SCALE + hPx / 2]}
                          stroke="#0284C7" strokeWidth={2} dash={[4, 4]}
                        />
                        <Group x={item.to[0] * SCALE} y={item.to[1] * SCALE} opacity={0.85}>
                          <Rect width={wPx} height={hPx} stroke="#0284C7" strokeWidth={2} dash={[5, 3]} cornerRadius={4} fill="rgba(2, 132, 199, 0.15)" />
                          <AssetSprite asset={assetDef} width={wPx} height={hPx} showLabel={false} stretchArtwork />
                        </Group>
                      </Group>
                    );
                  })}
                  {aiPreview?.diff?.removals?.map((item, idx) => {
                    const existing = projectPlacements.find((p) => p.AsstP_ID === item.id);
                    const wPx = (existing ? (existing.AsstP_Width || 1.5) : 1.5) * SCALE;
                    const hPx = (existing ? (existing.AsstP_Height || 1.5) : 1.5) * SCALE;
                    const xPx = (existing ? existing.AsstP_X : item.x) * SCALE;
                    const yPx = (existing ? existing.AsstP_Y : item.y) * SCALE;
                    return (
                      <Group key={`ai-rem-${item.id || idx}`} name="ai-preview-rem" x={xPx} y={yPx} opacity={0.85} listening={false}>
                        <Rect width={wPx} height={hPx} stroke="#EF4444" strokeWidth={2} cornerRadius={4} fill="rgba(239, 68, 68, 0.25)" />
                        <Line points={[0, 0, wPx, hPx]} stroke="#EF4444" strokeWidth={2} />
                        <Line points={[0, hPx, wPx, 0]} stroke="#EF4444" strokeWidth={2} />
                      </Group>
                    );
                  })}
                  {/* Auto-Arrange Preview Overlay: moved asset vectors and ghosts */}
                  {autoArrangePreview?.diff?.moves?.map((item, idx) => {
                    const existing = projectPlacements.find((p) => String(p.AsstP_ID) === String(item.id));
                    const assetDef = assets.find((a) => String(a.Asset_ID) === String(existing?.AsstP_AssetID)) ||
                      standardAssets.find((a) => a.Asset_ID === item.Asset_ID || a.Asset_Name === item.name) ||
                      { Asset_Name: item.name || item.label };
                    const wPx = (item.w || existing?.AsstP_Width || 1.5) * SCALE;
                    const hPx = (item.h || existing?.AsstP_Height || 1.5) * SCALE;
                    return (
                      <Group key={`aa-move-${item.id || idx}`} name="auto-arrange-preview-move" listening={false}>
                        <Line
                          points={[
                            item.from[0] * SCALE + wPx / 2,
                            item.from[1] * SCALE + hPx / 2,
                            item.to[0] * SCALE + wPx / 2,
                            item.to[1] * SCALE + hPx / 2,
                          ]}
                          stroke="#0284C7"
                          strokeWidth={2}
                          dash={[4, 4]}
                        />
                        <Group x={item.to[0] * SCALE} y={item.to[1] * SCALE} opacity={0.85}>
                          <Rect
                            width={wPx}
                            height={hPx}
                            stroke="#0284C7"
                            strokeWidth={2}
                            dash={[5, 3]}
                            cornerRadius={4}
                            fill="rgba(2, 132, 199, 0.15)"
                          />
                          <AssetSprite asset={assetDef} width={wPx} height={hPx} showLabel={false} stretchArtwork />
                        </Group>
                      </Group>
                    );
                  })}
                  </Group>
                </Layer>
                <Layer ref={dragLayerRef}>
                  <AssetTransformControls placement={selection.length === 1 ? selection[0] : null}
                    size={selection.length === 1 ? placementSize(selection[0]) : null}
                    enabled={!handActive && !pickMode && !historyBusy}
                    resizeEnabled={selection.length === 1 ? (!isDimensionLocked(selection[0]) && !isPositionLocked(selection[0])) : false}
                    placements={projectPlacements}
                    nodesRef={assetNodesRef} labelNodesRef={assetLabelNodesRef} sceneRef={assetSceneRef}
                    dragLayerRef={dragLayerRef} previewRef={interactionOverlayRef} viewRef={viewRef} room={blueprint} scale={SCALE}
                    onActiveChange={(active) => { transformActiveRef.current = active; }}
                    onInvalid={()=>setGeometryNotice('The resized or rotated footprint must stay inside the venue and clear of other assets and structure.')}
                    onCommit={(placementId, before, after) => {
                      pushHistory({ type: 'transform', placementId, before, after });
                      commitPlacement(placementId, after);
                    }} />
                </Layer>
                <Layer listening={false}>
                  <CanvasInteractionOverlay ref={interactionOverlayRef} width={blueprint.width} height={blueprint.height} room={blueprint} placements={measurePlacements} scale={SCALE} />
                  {/* The spot the assistant treats as "here". Same crosshair
                      and colour the review screen's plan draws, so the pin
                      means the same thing on both. */}
                  {focus && (
                    <Group listening={false} x={focus[0] * SCALE} y={focus[1] * SCALE}>
                      <Circle radius={13} stroke="#D9932F" strokeWidth={2} dash={[4, 3]} />
                      <Circle radius={3} fill="#D9932F" />
                      <Line points={[-19, 0, -16, 0]} stroke="#D9932F" strokeWidth={2} />
                      <Line points={[16, 0, 19, 0]} stroke="#D9932F" strokeWidth={2} />
                      <Line points={[0, -19, 0, -16]} stroke="#D9932F" strokeWidth={2} />
                      <Line points={[0, 16, 0, 19]} stroke="#D9932F" strokeWidth={2} />
                    </Group>
                  )}
                </Layer>
              </Stage>
            )}
          </div>

          <div className="editor-scale-bar pointer-events-none" aria-label="Canvas scale">
            <span ref={scaleLineRef} className="editor-scale-line" style={{ width: scaleBar.pixels }} />
            <span ref={scaleLabelRef} className="whitespace-nowrap">{scaleBar.metres} m</span>
          </div>
          {/* ===== TOOLBAR ===== */}
          <div ref={toolbarRef} data-canvas-ui="" role="toolbar" aria-label="Canvas tools" className="editor-toolbar">
            <div className="editor-toolbar-tools">
              <div className="flex items-center gap-1 px-2.5 border-r border-venflo-border">
                <button onClick={venueEditing?venue.undo:undo} disabled={venueEditing?!venue.canUndo:history.length === 0 || historyBusy}
                  className="w-8 h-8 rounded-[7px] border border-transparent bg-none flex items-center justify-center text-venflo-text hover:bg-venflo-navy-tint disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                  title={(venueEditing?venue.canUndo:history.length) ? 'Undo (Ctrl/Cmd+Z)' : 'Nothing to undo'}><IconUndo /></button>
                <button onClick={venueEditing?venue.redo:redo} disabled={venueEditing?!venue.canRedo:future.length === 0 || historyBusy}
                  className="w-8 h-8 rounded-[7px] border border-transparent bg-none flex items-center justify-center text-venflo-text hover:bg-venflo-navy-tint disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                  title={(venueEditing?venue.canRedo:future.length) ? 'Redo (Ctrl/Cmd+Shift+Z)' : 'Nothing to redo'}><IconRedo /></button>
              </div>
              <div className="flex items-center gap-1 px-2.5 border-r border-venflo-border">
                <button className="w-8 h-8 rounded-[7px] border border-transparent bg-none flex items-center justify-center cursor-pointer text-venflo-text hover:bg-venflo-navy-tint" title="Zoom out" onClick={() => zoomAt(viewRef.current.zoom / 1.2)}><IconZoomOut /></button>
                <span ref={zoomLabelRef} className="text-xs font-bold text-venflo-text-soft w-11 text-center">{Math.round(zoom)}%</span>
                <button className="w-8 h-8 rounded-[7px] border border-transparent bg-none flex items-center justify-center cursor-pointer text-venflo-text hover:bg-venflo-navy-tint" title="Zoom in" onClick={() => zoomAt(viewRef.current.zoom * 1.2)}><IconZoomIn /></button>
                <button onClick={() => { venue.chooseTool('select'); setPanMode(false); dispatch(setPickMode(false)); }} aria-pressed={!panMode && !venue.drawing}
                  className={`w-8 h-8 rounded-[7px] border flex items-center justify-center ${!panMode ? 'bg-venflo-navy-tint text-venflo-blue border-venflo-blue' : 'border-transparent text-venflo-text'}`} title="Select (V)">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 3l14 10-7 1-3 7-4-18z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /></svg>
                </button>
                <button onClick={() => { setPanMode(!panMode); dispatch(setPickMode(false)); }}
                  className={`w-8 h-8 rounded-[7px] border flex items-center justify-center cursor-pointer ${panMode ? 'bg-venflo-navy-tint text-venflo-blue border-venflo-blue' : 'bg-none border-transparent text-venflo-text hover:bg-venflo-navy-tint'}`}
                  aria-pressed={panMode} title="Hand tool (H) · Hold Space or middle-drag to pan"><IconPan /></button>
                <button className={`w-8 h-8 rounded-[7px] border flex items-center justify-center cursor-pointer ${showGrid ? 'bg-venflo-navy-tint text-venflo-blue border-venflo-blue' : 'bg-none border-transparent text-venflo-text hover:bg-venflo-navy-tint'}`} title="Toggle grid" onClick={() => setShowGrid(!showGrid)}><IconGrid /></button>
                <button className={`w-8 h-8 rounded-[7px] border flex items-center justify-center cursor-pointer ${snapEnabled ? 'bg-venflo-navy-tint text-venflo-blue border-venflo-blue' : 'bg-none border-transparent text-venflo-text hover:bg-venflo-navy-tint'}`} aria-label="Toggle snapping" aria-pressed={snapEnabled} title={snapEnabled ? 'Snapping on (hold Alt to bypass)' : 'Snapping off'} onClick={() => setSnapEnabled(!snapEnabled)}><IconMagnet /></button>
                <button className="editor-tool"
                  aria-label="Asset names" aria-pressed={showAssetNames} title={showAssetNames ? 'Hide asset names' : 'Show asset names'}
                  onClick={() => setShowAssetNames(!showAssetNames)}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 5h16M12 5v14M8 19h8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
                </button>
              </div>
              <div className="flex items-center gap-1 px-2.5 border-r border-venflo-border last:border-r-0">
                <button
                  onClick={handleAutoArrange}
                  aria-label="Auto-Arrange"
                  disabled={!canAutoArrange || historyBusy || autoArrangeLoading}
                  title={canAutoArrange ? 'Optimize asset spacing and resolve placement conflicts with minimal moves' : 'Place some assets first — Auto-Arrange works on what is on the canvas'}
                  className="bg-white border border-venflo-border rounded-lg px-3.5 py-2 text-xs font-semibold text-venflo-text flex items-center gap-1.5 hover:bg-[#F7F8FC] disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white cursor-pointer"
                >
                  <IconThunder />
                  <span className="editor-tool-label">{autoArrangeLoading ? 'Analyzing...' : 'Auto-Arrange'}</span>
                </button>
                {/* The assistant lives in the Asset tab's AI chat (AssetPlacementChat).
                    The floating launcher stands down on this screen so the editor
                    has exactly one assistant. */}
              </div>
            </div>
            <button disabled={historyBusy} onClick={() => setShowClearModal(true)} className="bg-white border border-[#F3D3D3] rounded-lg px-3.5 py-2 text-xs font-semibold text-venflo-red flex items-center gap-1.5 hover:bg-venflo-red-tint disabled:opacity-30">
              <IconTrash /><span className="sr-only">Clear Canvas / Reset</span>
            </button>
            <button className="editor-tool" title="Fit to screen (Shift+1)" onClick={fitRoom}><IconFit /></button>
            <button className="editor-tool" title="Canvas shortcuts (?)" aria-expanded={showShortcuts} aria-controls="canvas-shortcuts" onClick={() => setShowShortcuts(!showShortcuts)}>?</button>
          </div>

          <span id="canvas-shortcuts-hint" className="sr-only">Space-drag or middle-drag to pan. Scroll to pan. Control or Command and scroll to zoom. Press question mark for keyboard shortcuts.</span>
          {showShortcuts && (
            <div id="canvas-shortcuts" data-canvas-ui="" className="editor-shortcuts w-[320px] max-w-[calc(100%-24px)] rounded-xl border border-venflo-border bg-white p-4 text-xs text-venflo-text shadow-lg">
              <div className="mb-3 flex items-center justify-between font-bold">Canvas shortcuts<button aria-label="Close shortcuts" onClick={() => setShowShortcuts(false)} className="rounded px-2 py-1 hover:bg-venflo-navy-tint">×</button></div>
              <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-2">
                <dt>Select / hand tool</dt><dd>V / H</dd>
                <dt>Pan</dt><dd>Space + drag / middle-drag</dd>
                <dt>Pan / horizontal pan</dt><dd>Scroll / Shift + scroll</dd>
                <dt>Zoom at pointer</dt><dd>Ctrl/Cmd + scroll</dd>
                <dt>Fit room / selection</dt><dd>Shift + 1 / 2</dd>
                <dt>Multiple selection</dt><dd>Shift-click / drag box</dd>
                <dt>Nudge 0.1m / 1m</dt><dd>Arrows / Shift + arrows</dd>
                <dt>Constrain drag / ignore snap</dt><dd>Shift / Alt</dd>
                <dt>Duplicate / select all</dt><dd>Ctrl/Cmd + D / A</dd>
                <dt>Undo / redo</dt><dd>Ctrl/Cmd + Z / Shift + Z</dd>
                <dt>Remove / deselect</dt><dd>Delete / Esc</dd>
              </dl>
            </div>
          )}
        </div>

        {/* Floating inspector: keep the three tabs visible when closed. */}
        <div id="editor-inspector" data-open={inspectorOpen} data-canvas-ui="" className="editor-inspector bg-white border border-venflo-blue rounded-xl flex flex-col overflow-hidden">
          <div className="flex items-stretch border-b border-venflo-blue bg-venflo-blue">
            <button
              type="button"
              onClick={() => setInspectorOpen((open) => !open)}
              aria-expanded={inspectorOpen}
              aria-controls="editor-inspector-content"
              aria-label={inspectorOpen ? 'Hide inspector contents' : 'Show inspector contents'}
              title={inspectorOpen ? 'Hide contents' : 'Show contents'}
              className="flex w-9 flex-none items-center justify-center border-r border-white/25 text-white/80 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
                className={`transition-transform ${inspectorOpen ? '' : 'rotate-180'}`}
              >
                <path d="M15 6l-6 6 6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button onClick={() => toggleInspector('venue')} aria-expanded={inspectorOpen && rightTab === 'venue'} aria-controls="editor-inspector-content"
              className={`flex-1 text-center py-[13px] text-[12.5px] font-bold cursor-pointer border-b-2 transition-colors ${inspectorOpen && rightTab === 'venue' ? 'text-white border-white' : 'text-white/70 border-transparent hover:text-white'}`}>
              Venue
            </button>
            <button onClick={() => toggleInspector('asset')} aria-expanded={inspectorOpen && rightTab === 'asset'} aria-controls="editor-inspector-content"
              className={`flex-1 text-center py-[13px] text-[12.5px] font-bold cursor-pointer border-b-2 transition-colors ${inspectorOpen && rightTab === 'asset' ? 'text-white border-white' : 'text-white/70 border-transparent hover:text-white'}`}>
              Asset
            </button>
            <button onClick={() => toggleInspector('properties')} aria-expanded={inspectorOpen && rightTab === 'properties'} aria-controls="editor-inspector-content"
              className={`flex-1 text-center py-[13px] text-[12.5px] font-bold cursor-pointer border-b-2 transition-colors ${inspectorOpen && rightTab === 'properties' ? 'text-white border-white' : 'text-white/70 border-transparent hover:text-white'}`}>
              Properties
            </button>
          </div>

          <div id="editor-inspector-content" hidden={!inspectorOpen} inert={!inspectorOpen} className={inspectorOpen ? "flex flex-1 flex-col min-h-0" : "hidden"}>
          {/* VENUE TAB */}
          {rightTab==='venue'&&<>
            {resolvedGeometry.limitations.length>0&&<div className="mx-4 mt-3 text-xs text-venflo-text-soft">{resolvedGeometry.limitations.map(line=><p key={line}>{line}</p>)}</div>}
            {venue.panel}
          </>}

          {/* ASSET TAB — the browse catalogue only. The Layout Assistant lives
              in its own floating panel so the two are no longer competing for
              the same inspector height. */}
          <div className={`${rightTab === 'asset' ? 'flex' : 'hidden'} p-4 flex-1 flex flex-col min-h-0 overflow-hidden`}>
            {/* Browse catalog view: full inspector height */}
            <div id="asset-browse-view" className="flex flex-1 flex-col min-h-0 h-full overflow-hidden">
              <div className="h-full overflow-y-auto">
                <p className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mb-1.5">Search Assets</p>
                <div className="relative mb-4">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-venflo-text-soft"><IconSearch /></span>
                  <input type="text" value={assetSearch} onChange={(e) => setAssetSearch(e.target.value)}
                    className="w-full border border-venflo-border rounded-lg pl-8 pr-2.5 py-[9px] text-[13px] text-venflo-text bg-white outline-none focus:ring-2 focus:ring-venflo-blue"
                    placeholder="Search furniture, structures…" />
                </div>

                {categories.map((cat) => (
                  <div key={cat} className="mb-4">
                    <p className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mt-3.5 mb-1.5">{cat}</p>
                    <div className="grid grid-cols-2 gap-2">
                      {standardAssets.filter((a) => a.Asset_Category === cat).map((asset) => (
                        <button key={asset.Asset_ID}
                          draggable
                          onDragStart={(e) => {
                            draggingPaletteAssetRef.current = asset;
                            lastDropSnapKeyRef.current = null;
                            if (blankDragImageRef.current) {
                              e.dataTransfer.setDragImage?.(blankDragImageRef.current, 0, 0);
                            }
                            e.dataTransfer.setData('application/venflo-asset', String(asset.Asset_ID));
                            e.dataTransfer.effectAllowed = 'copy';
                          }}
                          onDragEnd={() => {
                            draggingPaletteAssetRef.current = null;
                            clearDropPreview();
                          }}
                          onClick={() => handleDropFromPalette(asset)}
                          title={`Drag ${asset.Asset_Name} onto the plan, or click to place it in the centre`}
                          className="border border-venflo-border rounded-lg p-2.5 flex flex-col items-center gap-1.5 cursor-grab active:cursor-grabbing text-center hover:border-venflo-blue hover:bg-venflo-navy-tint transition-colors focus-visible:ring-2 focus-visible:ring-venflo-blue outline-none"
                        >
                          <AssetThumbnail asset={asset} className="w-[32px] h-[32px]" />
                          <span className="text-[10.5px] font-semibold leading-tight text-venflo-text">{asset.Asset_Name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* PROPERTIES TAB */}
          {rightTab === 'properties' && (
            <div className="p-4 overflow-y-auto flex-1">
              {selection.length > 1 ? (
                <div className="space-y-3 text-xs text-venflo-text-soft">
                  <p className="text-sm font-bold text-venflo-text">{selection.length} assets selected</p>
                  <p>Drag to move together. Use arrow keys for precise placement.</p>
                  <button disabled={historyBusy} onClick={duplicateSelection} className="w-full rounded-lg border border-venflo-border p-2 font-semibold text-venflo-blue disabled:opacity-30">Duplicate selection</button>
                  <button disabled={historyBusy} onClick={deleteSelection} className="w-full rounded-lg border border-[#F3D3D3] p-2 font-semibold text-venflo-red disabled:opacity-30">Remove selection</button>
                </div>
              ) : selectedPlacement && selectedAsset ? (() => {
                const dimLocked = isDimensionLocked(selectedPlacement);
                const posLocked = isPositionLocked(selectedPlacement);
                return (
                <div>
                  {/* Asset header */}
                  <div className="flex items-center gap-2.5 pb-3.5 border-b border-venflo-border mb-3.5">
                    <div className="w-9 h-9 rounded-lg bg-venflo-navy-tint flex items-center justify-center flex-shrink-0">
                      <AssetThumbnail asset={selectedAsset} className="w-8 h-8" />
                    </div>
                    <div>
                      <div className="text-[13.5px] font-bold text-venflo-text">{selectedPlacement.AsstP_Label || selectedAsset.Asset_Name}</div>
                      <div className="text-[11px] text-venflo-text-soft">{selectedAsset.Asset_Category}</div>
                    </div>
                  </div>

                  <p className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mb-1.5">Label</p>
                  <input type="text" value={selectedPlacement.AsstP_Label || ''}
                    onChange={(e) => commitPlacement(selectedId, { AsstP_Label: e.target.value })}
                    className="w-full border border-venflo-border rounded-lg px-2.5 py-[9px] text-[13px] text-venflo-text bg-white outline-none focus:ring-2 focus:ring-venflo-blue mb-4" />

                  <p className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mb-1.5">Dimensions</p>
                  <label className="flex items-center gap-2 mb-2 px-2.5 py-2 rounded-lg border border-venflo-border bg-[#F8F9FC] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={dimLocked}
                      disabled={historyBusy}
                      onChange={(e) => toggleDimensionLock(selectedPlacement, e.target.checked)}
                      className="w-3.5 h-3.5 rounded accent-venflo-blue cursor-pointer"
                    />
                    <span className="text-[12px] font-semibold text-venflo-text">Lock asset dimension</span>
                  </label>
                  <div className="flex gap-2 mb-3.5">
                    <div className="flex-1">
                      <label className="block text-[10.5px] text-venflo-text-soft font-semibold mb-1">Width (m)</label>
                      <input type="number" step="0.1" min="0.2"
                        disabled={dimLocked}
                        value={selectedPlacement.AsstP_Width || selectedAsset.Asset_Dimensions.width}
                        onChange={(e) => commitPlacement(selectedId, { AsstP_Width: parseFloat(e.target.value) || 0 })}
                        className={`w-full border border-venflo-border rounded-lg px-2.5 py-[9px] text-[13px] outline-none ${dimLocked ? 'bg-[#F3F4F8] text-venflo-text-soft cursor-not-allowed' : 'bg-white text-venflo-text'}`} />
                    </div>
                    <div className="flex-1">
                      <label className="block text-[10.5px] text-venflo-text-soft font-semibold mb-1">Height (m)</label>
                      <input type="number" step="0.1" min="0.2"
                        disabled={dimLocked}
                        value={selectedPlacement.AsstP_Height || selectedAsset.Asset_Dimensions.height}
                        onChange={(e) => commitPlacement(selectedId, { AsstP_Height: parseFloat(e.target.value) || 0 })}
                        className={`w-full border border-venflo-border rounded-lg px-2.5 py-[9px] text-[13px] outline-none ${dimLocked ? 'bg-[#F3F4F8] text-venflo-text-soft cursor-not-allowed' : 'bg-white text-venflo-text'}`} />
                    </div>
                  </div>

                  <p className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mb-1.5">Position (X, Y)</p>
                  <label className="flex items-center gap-2 mb-2 px-2.5 py-2 rounded-lg border border-venflo-border bg-[#F8F9FC] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={posLocked}
                      disabled={historyBusy}
                      onChange={(e) => togglePositionLock(selectedPlacement, e.target.checked)}
                      className="w-3.5 h-3.5 rounded accent-venflo-blue cursor-pointer"
                    />
                    <span className="text-[12px] font-semibold text-venflo-text">Lock asset coordinates</span>
                  </label>
                  <div className="flex gap-2 mb-3.5">
                    <div className="flex-1">
                      <label className="block text-[10.5px] text-venflo-text-soft font-semibold mb-1">X (m)</label>
                      <input type="number" step="0.1"
                        disabled={posLocked}
                        value={selectedPlacement.AsstP_X}
                        onChange={(e) => {
                        const wM = selectedPlacement.AsstP_Width || selectedAsset.Asset_Dimensions.width;
                        const hM = selectedPlacement.AsstP_Height || selectedAsset.Asset_Dimensions.height;
                        const { x } = clampToRoom(parseFloat(e.target.value) || 0, selectedPlacement.AsstP_Y, wM, hM, selectedPlacement.AsstP_Rotation || 0);
                        commitPlacement(selectedId, { AsstP_X: x });
                      }}
                        className={`w-full border border-venflo-border rounded-lg px-2.5 py-[9px] text-[13px] outline-none ${posLocked ? 'bg-[#F3F4F8] text-venflo-text-soft cursor-not-allowed' : 'bg-white text-venflo-text'}`} />
                    </div>
                    <div className="flex-1">
                      <label className="block text-[10.5px] text-venflo-text-soft font-semibold mb-1">Y (m)</label>
                      <input type="number" step="0.1"
                        disabled={posLocked}
                        value={selectedPlacement.AsstP_Y}
                        onChange={(e) => {
                        const wM = selectedPlacement.AsstP_Width || selectedAsset.Asset_Dimensions.width;
                        const hM = selectedPlacement.AsstP_Height || selectedAsset.Asset_Dimensions.height;
                        const { y } = clampToRoom(selectedPlacement.AsstP_X, parseFloat(e.target.value) || 0, wM, hM, selectedPlacement.AsstP_Rotation || 0);
                        commitPlacement(selectedId, { AsstP_Y: y });
                      }}
                        className={`w-full border border-venflo-border rounded-lg px-2.5 py-[9px] text-[13px] outline-none ${posLocked ? 'bg-[#F3F4F8] text-venflo-text-soft cursor-not-allowed' : 'bg-white text-venflo-text'}`} />
                    </div>
                  </div>

                  <p className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mb-1.5">Rotation</p>
                  <div className="flex items-center gap-2.5 mb-4">
                    <input type="range" min="0" max="360" value={selectedPlacement.AsstP_Rotation || 0}
                      onPointerDown={() => { rotateBeforeRef.current = selectedPlacement.AsstP_Rotation || 0; }}
                      onPointerUp={() => {
                        const beforeRot = rotateBeforeRef.current;
                        const afterRot = selectedPlacement.AsstP_Rotation || 0;
                        if (beforeRot != null && beforeRot !== afterRot) {
                          pushHistory({ type: 'rotate', placementId: selectedId,
                                        before: { AsstP_Rotation: beforeRot },
                                        after: { AsstP_Rotation: afterRot } });
                        }
                        rotateBeforeRef.current = null;
                      }}
                      onChange={(e) => commitPlacement(selectedId, { AsstP_Rotation: parseInt(e.target.value) || 0 })}
                      className="flex-1 accent-venflo-blue" />
                    <span className="text-xs font-bold w-[38px] text-right text-venflo-text">{selectedPlacement.AsstP_Rotation || 0}°</span>
                  </div>

                  <button
                    disabled={historyBusy} onClick={deleteSelection}
                    className="w-full py-2.5 bg-venflo-red-tint border border-[#F3D3D3] rounded-lg text-xs font-bold text-venflo-red cursor-pointer hover:bg-[#FADEDE]">
                    Remove Asset
                  </button>
                </div>
                );
              })() : (
                <div className="flex-1 flex items-center justify-center p-8 text-center text-xs text-venflo-text-soft leading-relaxed">
                  Select an asset on the canvas to view and edit its properties.
                </div>
              )}
            </div>
          )}
          </div>
        </div>

      </div>

      {/* Floating AI Layout Assistant: the preview buttons live in one place
          now, so the Asset tab stays a catalogue and the assistant can keep its
          transcript while the panel is closed. */}
      <div className="fixed bottom-5 right-5 z-50 max-w-[calc(100vw-2.5rem)]">
        {assetMode !== 'ai' && (
          <button
            type="button"
            onClick={() => setAssetMode('ai')}
            aria-label="Open AI Layout Assistant"
            aria-expanded={false}
            className="block rounded-[24px] transition-transform hover:-translate-y-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue motion-reduce:transition-none"
          >
            <img
              src={layoutAiBot}
              alt=""
              className="h-32 w-32 object-contain"
              style={{ filter: 'drop-shadow(0 14px 26px color-mix(in srgb, var(--color-venflo-blue) 38%, transparent))' }}
            />
          </button>
        )}
        <div
          className={assetMode === 'ai'
            ? 'w-[min(400px,calc(100vw-2.5rem))] h-[min(600px,calc(100dvh-2.5rem))] overflow-hidden rounded-2xl border border-venflo-border bg-white shadow-[0_18px_50px_rgba(24,42,84,0.22)]'
            : 'hidden'}
        >
          <AssetPlacementChat
            projectId={id}
            locked={isFree}
            onBeforeChange={flushEditor}
            currentLayoutRevision={layoutRevision}
            onAiApplied={({ messageId, undo: aiUndo, placements: aiPlacements, diff, summary, appliedRevision }) => {
              pushHistory({
                type: 'ai',
                messageId,
                undo: aiUndo,
                afterPlacements: aiPlacements,
                revision: appliedRevision,
              });
              setLayoutRevision(appliedRevision);

              const changedIds = (diff?.additions || []).map((a) => a.id).concat((diff?.moves || []).map((m) => m.id));
              if (changedIds.length > 0) {
                setAiHighlightedIds(new Set(changedIds));
                setTimeout(() => setAiHighlightedIds(new Set()), 3500);
              }
            }}
            onUndoTurn={() => {
              setLayoutRevision((r) => r + 1);
            }}
            onPreview={(previewData) => {
              setAiPreview(previewData);
            }}
            headerActions={(
              <button
                type="button"
                onClick={() => setAssetMode('browse')}
                aria-label="Close layout assistant"
                className="h-8 w-8 flex-shrink-0 rounded text-[16px] text-venflo-text-soft hover:bg-venflo-navy-tint hover:text-venflo-blue focus-visible:outline-2 focus-visible:outline-venflo-blue"
              >
                ×
              </button>
            )}
          />
        </div>
      </div>

      {/* ===== CLEAR CANVAS MODAL ===== */}
      {showClearModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(19,32,87,0.45)' }}>
          <div className="w-[360px] bg-white rounded-xl p-[22px] shadow-[0_20px_50px_rgba(10,15,40,0.25)]">
            <div className="w-10 h-10 rounded-full bg-venflo-red-tint flex items-center justify-center mb-3.5">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" stroke="#D33B3B" strokeWidth="1.8" strokeLinecap="round"/></svg>
            </div>
            <div className="text-[15px] font-bold text-venflo-text mb-1.5">Clear canvas and start over?</div>
            <div className="text-[12.5px] text-venflo-text-soft leading-relaxed mb-5">This removes every asset currently placed on this floor plan. This action cannot be undone once confirmed.</div>
            <div className="flex justify-end gap-2.5">
              <button onClick={() => setShowClearModal(false)} className="bg-white border border-venflo-border rounded-lg px-3.5 py-2 text-xs font-semibold text-venflo-text hover:bg-[#F7F8FC]">Cancel</button>
              <button onClick={handleClearCanvas} className="bg-venflo-red text-white border border-venflo-red rounded-lg px-3.5 py-2 text-xs font-semibold hover:bg-red-700">Clear Canvas</button>
            </div>
          </div>
        </div>
      )}

      {showSaveVersion && (
        <SaveVersionModal
          projectId={Number(id)}
          projectName={project?.Proj_Name || 'this project'}
          onClose={() => setShowSaveVersion(false)}
          onSaved={handleVersionSaved}
        />
      )}
      {showVersionHistory && project && (
        <VersionHistoryModal
          project={project}
          onClose={() => setShowVersionHistory(false)}
          onRestored={handleVersionRestored}
        />
      )}
      </div>
      {editorLoad.blocked&&<EditorLoadingScreen projectName={project.Proj_Name} phase={editorLoad.phase} error={editorLoad.error} onRetry={editorLoad.retry}/>}
    </div>
  );
}
