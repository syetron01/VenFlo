import { useState, useRef, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { Stage, Layer, Rect, Group, Text, Circle, Line } from 'react-konva';
import { addPlacementAsync, updatePlacementAsync, removePlacementAsync, autoArrangeAsync, clearCanvasAsync, fetchPlacementsAsync, fetchProjects, updateProjectAsync, updatePlacement, setProjectVersion } from '../../store/projectSlice';
import { clearFocus, setFocus, setPickMode } from '../../store/assistantSlice';
import BlueprintVenue from './BlueprintVenue';
import DragMeasureOverlay from './DragMeasureOverlay';
import AssetPlacementChat from './AssetPlacementChat';
import SaveVersionModal from '../planner/SaveVersionModal';
import { doorOrientation, resolveVenueGeometry } from '../../utils/venueGeometry';

const SCALE = 25;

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
  const projectPlacements = placements[id] || [];
  /* No `|| venueTypes[0]` fallback. A project with no venue type would have
     borrowed the first admin template's dimensions and drawn a room nobody
     chose — while the compliance engine, the solver and the assistant all
     measured the 20 × 15 m default instead. The canvas and the engine have to
     agree about the room, or assets land where the plan does not show them. */
  const venueType = venueTypes.find((v) => String(v.VenuT_ID) === String(project?.Proj_VenueTypeID)) || null;

  const [selectedId, setSelectedId] = useState(null);
  const [zoom, setZoom] = useState(100);
  const [showGrid, setShowGrid] = useState(true);
  const [showClearModal, setShowClearModal] = useState(false);
  const [showSaveVersion, setShowSaveVersion] = useState(false);
  const [versionToast, setVersionToast] = useState('');
  const [rightTab, setRightTab] = useState('asset');
  const [assetSearch, setAssetSearch] = useState('');
  const [aiChatOpen, setAiChatOpen] = useState(false);
  const [aiChatMax, setAiChatMax] = useState(false);
  // The chat is "expanded" when open and maximised; the catalog collapses on
  // the same predicate, so derive it once here rather than in two places.
  const chatExpanded = aiChatOpen && aiChatMax;
  const [hiddenLayers, setHiddenLayers] = useState({});
  const [canvasSize, setCanvasSize] = useState({ w: 0, h: 0 });
  const canvasContainerRef = useRef(null);
  const [isPanning, setIsPanning] = useState(false);
  const [stagePos, setStagePos] = useState({ x: 0, y: 0 });
  const lastMouseRef = useRef({ x: 0, y: 0 });
  const [dragMeasure, setDragMeasure] = useState(null); // live measurement overlay while dragging an asset

  /* Leaving the Asset tab also disarms the picker — the chat goes out of
     sight, so the crosshair would have nothing explaining it. The transcript
     survives because AssetPlacementChat stays mounted while hidden. */
  useEffect(() => {
    if (rightTab !== 'asset') dispatch(setPickMode(false));
  }, [rightTab, dispatch]);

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

  const [blueprint, setBlueprint] = useState({
    width: resolvedGeometry.width,
    height: resolvedGeometry.height,
    doors: resolvedGeometry.doors,
    windows: resolvedGeometry.windows,
    columns: resolvedGeometry.columns,
    boundary: resolvedGeometry.boundary,
  });
  const [selectedElement, setSelectedElement] = useState(null); // { kind: 'door'|'window', id }
  const bpTimerRef = useRef(null);
  // A chat turn is answered by a callback captured when the planner hit send.
  // Reading these through refs means that callback sees the room and the
  // selection as they are when the reply lands, not as they were when the
  // message left — a turn takes seconds, and the planner keeps working.
  const bpRef = useRef(blueprint);
  useEffect(() => { bpRef.current = blueprint; }, [blueprint]);
  const selIdRef = useRef(selectedId);
  useEffect(() => { selIdRef.current = selectedId; }, [selectedId]);
  const stageRef = useRef(null);
  // Pan mode: while active, assets are not draggable so dragging anywhere
  // moves the canvas. The toolbar's Pan button had no handler at all.
  const [panMode, setPanMode] = useState(false);

  useEffect(() => {
    const resolved = resolveVenueGeometry(project, venueType);
    const next = {
      width: resolved.width,
      height: resolved.height,
      doors: resolved.doors,
      windows: resolved.windows,
      columns: resolved.columns,
      boundary: resolved.boundary,
    };
    setBlueprint(next);
    /* Write the default room down only when the project has neither its own
       openings nor a venue template. A template keeps supplying the room (so an
       administrator's later edit still reaches this project); the moment the
       planner edits, the write below turns the room into project geometry, and
       project geometry is what every consumer then measures. */
    const custom = project?.Proj_CustomDimensions;
    const customHasOpenings = Boolean(custom && ('doors' in custom || 'windows' in custom));
    if (project?.Proj_ID && !project?.Proj_VenueTypeID && !customHasOpenings) {
      persistBlueprint({
        width: next.width,
        height: next.height,
        doors: next.doors,
        windows: next.windows,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.Proj_ID, project?.Proj_CustomDimensions, venueType?.VenuT_ID]);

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
    bpTimerRef.current = setTimeout(() => {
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

  /* Venue dimensions: resize + keep every opening inside the new bounds */
  const handleVenueDimChange = (key, value) => {
    const num = Math.min(60, Math.max(5, parseFloat(value) || 20));
    applyBlueprint((prev) => {
      const next = { ...prev, [key]: num };
      next.doors = prev.doors.map((d) => ({ ...d, position: clampToWall(d.wall, d.position, d.width) }));
      next.windows = prev.windows.map((w) => ({ ...w, position: clampToWall(w.wall, w.position, w.width) }));
      return next;
    });
  };

  /* Element CRUD */
  const addDoor = () => {
    const newDoor = {
      id: `d${Date.now()}`, wall: 'bottom', position: blueprint.width / 2, width: 0.9,
      type: 'standard', hinge: 'left', swing: 'inward',
    };
    applyBlueprint((prev) => ({ ...prev, doors: [...prev.doors, newDoor] }));
    setSelectedElement({ kind: 'door', id: newDoor.id });
  };

  const addWindow = () => {
    const newWin = { id: `w${Date.now()}`, wall: 'left', position: blueprint.height / 2, width: 1.5 };
    applyBlueprint((prev) => ({ ...prev, windows: [...prev.windows, newWin] }));
    setSelectedElement({ kind: 'window', id: newWin.id });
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

  const handleVenueTypeChange = (vtId) => {
    dispatch(updateProjectAsync({ projectId: Number(id), updates: { Vntyp_ID: vtId ? Number(vtId) : null } }));
  };

  const selectedDoor = selectedElement?.kind === 'door' ? blueprint.doors.find((d) => d.id === selectedElement.id) : null;
  const selectedWindow = selectedElement?.kind === 'window' ? blueprint.windows.find((w) => w.id === selectedElement.id) : null;
  const editingElement = selectedDoor || selectedWindow;
  const editingKind = selectedDoor ? 'door' : selectedWindow ? 'window' : null;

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
      setCanvasSize({ w: rect.width, h: rect.height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  /* Load the project's placements from the API when the editor mounts */
  useEffect(() => {
    if (id) dispatch(fetchPlacementsAsync(Number(id)));
  }, [dispatch, id]);

  const selectedPlacement = projectPlacements.find((p) => String(p.AsstP_ID) === String(selectedId));
  const selectedAsset = selectedPlacement ? assets.find((a) => String(a.Asset_ID) === String(selectedPlacement.AsstP_AssetID)) : null;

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
    return {
      x: Math.min(Math.max(xM, padX), Math.max(padX, blueprint.width - wM - padX)),
      y: Math.min(Math.max(yM, padY), Math.max(padY, blueprint.height - hM - padY)),
    };
  };

  /** Optimistic local update + debounced server write.
   *
   *  The property panel previously dispatched a thunk on every keystroke, so
   *  dragging the rotation slider fired ~100 PUTs with no ordering guarantee.
   *  The local reducer keeps the input responsive; the network write lands
   *  once the user pauses. */
  const writeTimersRef = useRef({});
  const commitPlacement = (placementId, updates, { immediate = false, delay = 350 } = {}) => {
    dispatch(updatePlacement({ projectId: Number(id), placementId, updates }));
    const key = `${placementId}:${Object.keys(updates).sort().join(',')}`;
    if (writeTimersRef.current[key]) clearTimeout(writeTimersRef.current[key]);
    const send = () => {
      dispatch(updatePlacementAsync({ projectId: Number(id), placementId, updates }));
      delete writeTimersRef.current[key];
    };
    if (immediate) send();
    else writeTimersRef.current[key] = setTimeout(send, delay);
  };

  // Flush pending writes on unmount so a half-typed label is not lost, and so
  // no timer fires against an unmounted component.
  useEffect(() => {
    const timers = writeTimersRef.current;
    return () => {
      Object.values(timers).forEach(clearTimeout);
      if (bpTimerRef.current) clearTimeout(bpTimerRef.current);
    };
  }, []);

  /** Add an asset at a specific point in metres (from a drop), or centred. */
  const handleDropFromPalette = (asset, atX, atY) => {
    const wM = asset.Asset_Dimensions?.width || 1;
    const hM = asset.Asset_Dimensions?.height || 1;
    // Drop point is the cursor, so centre the asset under it. With no point
    // (keyboard/click add) fall back to the middle of the room — the old code
    // used Math.random(), which scattered assets unpredictably.
    const rawX = atX != null ? atX - wM / 2 : (blueprint.width - wM) / 2;
    const rawY = atY != null ? atY - hM / 2 : (blueprint.height - hM) / 2;
    const snap = (v) => Math.round(v * 2) / 2;
    const { x, y } = clampToRoom(snap(rawX), snap(rawY), wM, hM, 0);
    dispatch(addPlacementAsync({
      projectId: Number(id),
      placement: {
        AsstP_AssetID: asset.Asset_ID,
        AsstP_X: x, AsstP_Y: y, AsstP_Rotation: 0,
        AsstP_Width: wM, AsstP_Height: hM,
        AsstP_Label: asset.Asset_Name,
      },
    }));
  };

  /* ------------------------------------------------------------ undo/redo */
  // Covers position and rotation changes — the interactions a user actually
  // wants to take back. The toolbar buttons previously had no handler at all,
  // so clicking Undo did nothing and made the whole canvas feel fake. They are
  // now disabled when there is nothing to undo, which at least tells the truth.
  const [history, setHistory] = useState([]);
  const [future, setFuture] = useState([]);
  const rotateBeforeRef = useRef(null);

  const pushHistory = (entry) => {
    setHistory((h) => [...h.slice(-49), entry]);   // bounded: last 50 actions
    setFuture([]);
  };

  const undo = () => {
    const entry = history[history.length - 1];
    if (!entry) return;
    setHistory((h) => h.slice(0, -1));
    setFuture((f) => [...f, entry]);
    setSelectedId(entry.placementId);
    commitPlacement(entry.placementId, entry.before, { immediate: true });
  };

  const redo = () => {
    const entry = future[future.length - 1];
    if (!entry) return;
    setFuture((f) => f.slice(0, -1));
    setHistory((h) => [...h, entry]);
    setSelectedId(entry.placementId);
    commitPlacement(entry.placementId, entry.after, { immediate: true });
  };

  /* -------------------------------------------------------- export canvas */
  const exportSnapshot = () => {
    const stage = stageRef.current;
    if (!stage) return;
    // pixelRatio 2 so the exported plan is legible when printed or pasted
    // into a report.
    const url = stage.toDataURL({ pixelRatio: 2, mimeType: 'image/png' });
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
    const scale = zoom / 100;
    return {
      x: (evt.clientX - box.left - stagePos.x) / scale / SCALE,
      y: (evt.clientY - box.top - stagePos.y) / scale / SCALE,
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
    Object.values(writeTimersRef.current).forEach(clearTimeout);
    writeTimersRef.current = {};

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
    setDragMeasure(null);                  // measured against a layout that is gone

    // The toolbar's undo stack replays by writing a specific placement id back
    // to a stored position. After an assistant turn those entries describe a
    // layout that no longer exists: replaying one either writes to a deleted
    // row, or silently reverts the assistant's work while the transcript above
    // still says it happened. Neither is recoverable by the planner, so the
    // stack is dropped. Each assistant message carries its own Undo, which is
    // the precise way to take back an assistant change.
    setHistory([]);
    setFuture([]);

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
    if (xM < 0 || yM < 0 || xM > blueprint.width || yM > blueprint.height) {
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
  const handleAutoArrange = () => {
    if (!canAutoArrange) return;
    dispatch(autoArrangeAsync(Number(id)));
    setSelectedId(null);
  };
  const handleClearCanvas = () => { dispatch(clearCanvasAsync(Number(id))); setShowClearModal(false); setSelectedId(null); };

  const handleVersionSaved = (version) => {
    dispatch(setProjectVersion({ projectId: Number(id), version: version.ProjV_Version }));
    // The save also persists the verdict onto the project (score, violations,
    // last-checked); refresh so the list/dashboard stop showing stale values.
    dispatch(fetchProjects());
    setShowSaveVersion(false);
    setVersionToast(`Saved v${version.ProjV_Version} to the version history.`);
    setTimeout(() => setVersionToast(''), 3500);
  };

  const filteredAssets = assets.filter((a) => !assetSearch || a.Asset_Name.toLowerCase().includes(assetSearch.toLowerCase()) || a.Asset_Category.toLowerCase().includes(assetSearch.toLowerCase()));
  const standardAssets = filteredAssets.filter((a) => !isFree || !a.Asset_IsPro);

  if (!project) {
    return (
      <div className="text-center py-12">
        <p className="text-venflo-text-soft mb-4">Project not found. Create one first.</p>
        <Link to="/planner/dashboard" className="px-4 py-2 bg-venflo-blue text-white rounded-lg text-sm">Go to Dashboard</Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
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
      {versionToast && (
        <div className="mb-3 rounded-lg border border-venflo-green/25 bg-venflo-green-tint px-3.5 py-2.5 text-[12.5px] font-semibold text-venflo-green flex-shrink-0">
          {versionToast}
        </div>
      )}
      {/* ===== PAGE HEADER ===== */}
      <div className="flex items-center justify-between mb-3.5 flex-shrink-0">
        <div className="flex flex-col gap-[3px]">
          <div className="text-[11px] text-venflo-text-soft font-semibold">
            Project List / <b className="text-venflo-blue">{project.Proj_Name}</b>
          </div>
          <div className="text-[19px] font-bold text-venflo-text">Layout Editor</div>
        </div>
        <div className="flex items-center gap-2.5">
          <button onClick={() => setShowSaveVersion(true)}
            title="Freeze the current layout as the next saved version"
            className="bg-white border border-venflo-border rounded-lg px-3.5 py-2 text-xs font-semibold text-venflo-text flex items-center gap-1.5 hover:bg-[#F7F8FC]">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M12 3v12M12 15l-4-4M12 15l4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/><path d="M5 19h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>
            Save version
          </button>
          <button onClick={exportSnapshot} title="Download the floor plan as a PNG"
            className="bg-white border border-venflo-border rounded-lg px-3.5 py-2 text-xs font-semibold text-venflo-text flex items-center gap-1.5 hover:bg-[#F7F8FC]">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M6 3h9l5 5v13a1 1 0 01-1 1H6a1 1 0 01-1-1V4a1 1 0 011-1z" stroke="currentColor" strokeWidth="1.6"/></svg>
            Snapshot / Export
          </button>
          <Link to={`/planner/projects/${id}/compliance`} className="bg-venflo-blue text-white border border-venflo-blue rounded-lg px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5 hover:bg-venflo-blue-light">
            Continue to Constraint Analysis
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2 6h8M6 2l4 4-4 4" stroke="white" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
          </Link>
        </div>
      </div>

      {/* ===== TOOLBAR ===== */}
      <div className="bg-white border border-venflo-border rounded-xl px-3.5 py-2.5 flex items-center justify-between mb-3.5 flex-wrap gap-2.5 flex-shrink-0">
        <div className="flex items-center">
          <div className="flex items-center gap-1 px-2.5 border-r border-venflo-border">
            <button onClick={undo} disabled={history.length === 0}
              className="w-8 h-8 rounded-[7px] border border-transparent bg-none flex items-center justify-center text-venflo-text hover:bg-venflo-navy-tint disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
              title={history.length ? 'Undo' : 'Nothing to undo'}><IconUndo /></button>
            <button onClick={redo} disabled={future.length === 0}
              className="w-8 h-8 rounded-[7px] border border-transparent bg-none flex items-center justify-center text-venflo-text hover:bg-venflo-navy-tint disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
              title={future.length ? 'Redo' : 'Nothing to redo'}><IconRedo /></button>
          </div>
          <div className="flex items-center gap-1 px-2.5 border-r border-venflo-border">
            <button className="w-8 h-8 rounded-[7px] border border-transparent bg-none flex items-center justify-center cursor-pointer text-venflo-text hover:bg-venflo-navy-tint" title="Zoom out" onClick={() => setZoom(Math.max(50, zoom - 10))}><IconZoomOut /></button>
            <span className="text-xs font-bold text-venflo-text-soft w-11 text-center">{zoom}%</span>
            <button className="w-8 h-8 rounded-[7px] border border-transparent bg-none flex items-center justify-center cursor-pointer text-venflo-text hover:bg-venflo-navy-tint" title="Zoom in" onClick={() => setZoom(Math.min(200, zoom + 10))}><IconZoomIn /></button>
            <button onClick={() => setPanMode(!panMode)}
              className={`w-8 h-8 rounded-[7px] border flex items-center justify-center cursor-pointer ${panMode ? 'bg-venflo-navy-tint text-venflo-blue border-venflo-blue' : 'bg-none border-transparent text-venflo-text hover:bg-venflo-navy-tint'}`}
              title={panMode ? 'Pan mode on — assets are locked' : 'Pan mode'}><IconPan /></button>
            <button className={`w-8 h-8 rounded-[7px] border flex items-center justify-center cursor-pointer ${showGrid ? 'bg-venflo-navy-tint text-venflo-blue border-venflo-blue' : 'bg-none border-transparent text-venflo-text hover:bg-venflo-navy-tint'}`} title="Toggle grid" onClick={() => setShowGrid(!showGrid)}><IconGrid /></button>
          </div>
          <div className="flex items-center gap-1 px-2.5 border-r border-venflo-border last:border-r-0">
            <button
              onClick={handleAutoArrange}
              disabled={!canAutoArrange}
              title={canAutoArrange ? 'Arrange the placed assets into a compliant layout' : 'Place some assets first — Auto-Arrange works on what is on the canvas'}
              className="bg-white border border-venflo-border rounded-lg px-3.5 py-2 text-xs font-semibold text-venflo-text flex items-center gap-1.5 hover:bg-[#F7F8FC] disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white"
            ><IconThunder />Auto-Arrange</button>
            {/* The assistant lives in the Asset tab's AI chat (AssetPlacementChat).
                The floating launcher stands down on this screen so the editor
                has exactly one assistant. */}
          </div>
        </div>
        <button onClick={() => setShowClearModal(true)} className="bg-white border border-[#F3D3D3] rounded-lg px-3.5 py-2 text-xs font-semibold text-venflo-red flex items-center gap-1.5 hover:bg-venflo-red-tint">
          <IconTrash />Clear Canvas / Reset
        </button>
      </div>

      {/* ===== EDITOR BODY: layers | canvas | asset+properties ===== */}
      <div className="flex gap-3.5 items-stretch flex-1 overflow-hidden min-h-0">
        {/* LEFT: LAYERS PANEL (216px) */}
        <div className="w-[216px] min-w-[216px] bg-white border border-venflo-border rounded-xl p-3.5 flex flex-col">
          <p className="text-[11px] font-bold text-venflo-text-soft tracking-[0.08em] uppercase mb-2.5">Layers</p>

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
              <div key={name} className={`flex items-center gap-2 px-1.5 py-2 rounded-[7px] text-[12.5px] cursor-pointer hover:bg-[#F7F8FC] ${selectedPlacement && items.some((p) => p.AsstP_ID === selectedId) ? 'bg-venflo-navy-tint text-venflo-blue font-bold' : ''}`}
                onClick={() => { if (items.length > 0) { setSelectedId(items[0].AsstP_ID); setRightTab('properties'); } }}>
                <span className="text-venflo-text-soft flex-shrink-0 cursor-grab"><IconDrag /></span>
                <span className="flex-1 overflow-hidden text-ellipsis whitespace-nowrap">{name}{items.length > 1 ? ` (x${items.length})` : ''}</span>
                <span className="flex-shrink-0 cursor-pointer text-venflo-text-soft" onClick={(e) => { e.stopPropagation(); setHiddenLayers({ ...hiddenLayers, [name]: !hiddenLayers[name] }); }}><IconEye off={hiddenLayers[name]} /></span>
              </div>
            ));
          })()}

          {projectPlacements.length === 0 && (
            <p className="text-[11px] text-venflo-text-soft px-1.5 py-2">No assets placed yet. Drag from the Asset panel.</p>
          )}

          <div className="h-px bg-venflo-border my-2.5" />

          <p className="text-[11px] font-bold text-venflo-text-soft tracking-[0.08em] uppercase mb-2">Selection</p>
          {selectedPlacement && selectedAsset ? (
            <div className="text-[11.5px] text-venflo-text-soft leading-relaxed px-1.5">
              <span className="font-semibold text-venflo-text">{selectedAsset.Asset_Name}</span> selected.
              {selectedPlacement.AsstP_Rotation ? ` Rotated ${selectedPlacement.AsstP_Rotation}°.` : ''}
              <br />Use handles to move, or edit in Properties tab.
            </div>
          ) : (
            <p className="text-[11.5px] text-venflo-text-soft leading-relaxed px-1.5">Click an asset on the canvas to select it.</p>
          )}
        </div>

        {/* CENTER: CANVAS — CSS grid background + transparent Konva stage filling the container */}
        <div
          ref={canvasContainerRef}
          className="flex-1 bg-white border border-venflo-border rounded-xl relative overflow-hidden"
          /* Real drop target. The palette advertised "Drag from the Asset
             panel" but was wired to onClick, so dragging did nothing at all. */
          onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }}
          onDrop={(e) => {
            e.preventDefault();
            const assetId = e.dataTransfer.getData('application/venflo-asset');
            if (!assetId) return;
            const asset = assets.find((a) => String(a.Asset_ID) === String(assetId));
            if (!asset) return;
            const { x, y } = dropPointToMetres(e);
            handleDropFromPalette(asset, x, y);
          }}
        >
          {/* CSS grid background — synced with Konva pan position */}
          {showGrid && (
            <div className="absolute inset-0 pointer-events-none" style={{
              backgroundImage:
                'linear-gradient(rgba(27,29,41,0.16) 1px, transparent 1px), ' +
                'linear-gradient(90deg, rgba(27,29,41,0.16) 1px, transparent 1px), ' +
                'linear-gradient(rgba(27,29,41,0.28) 1px, transparent 1px), ' +
                'linear-gradient(90deg, rgba(27,29,41,0.28) 1px, transparent 1px)',
              backgroundSize: `${24 * zoom / 100}px ${24 * zoom / 100}px, ${24 * zoom / 100}px ${24 * zoom / 100}px, ${120 * zoom / 100}px ${120 * zoom / 100}px, ${120 * zoom / 100}px ${120 * zoom / 100}px`,
              backgroundPosition: `${stagePos.x}px ${stagePos.y}px`,
            }} />
          )}

          {/* North arrow compass */}
          <div className="absolute top-4 left-4 w-[34px] h-[34px] rounded-full bg-white border border-venflo-border flex items-center justify-center z-20" title="North">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M12 2l4 14-4-3-4 3 4-14z" fill="#1A2B6D"/></svg>
          </div>

          {/* Room label */}
          <div className="absolute top-[44px] left-1/2 -translate-x-1/2 text-[11px] font-bold text-venflo-text-soft tracking-[0.04em] whitespace-nowrap z-20">
            {(project?.Proj_VenueName || venueType?.VenuT_Name || 'VENUE').toUpperCase()} — MAIN HALL
          </div>

          {/* Konva stage — fills the container, transparent background, pannable.
              Panning starts ONLY from the Stage's background handler below, so
              dragging doors/windows/assets never moves the canvas. */}
          <div
            className="absolute inset-0 flex items-center justify-center z-10"
            style={{
              background: 'transparent',
              cursor: pickMode ? 'crosshair' : isPanning ? 'grabbing' : 'auto',
            }}
            onMouseMove={(e) => {
              if (!isPanning) return;
              const dx = e.clientX - lastMouseRef.current.x;
              const dy = e.clientY - lastMouseRef.current.y;
              setStagePos((prev) => ({ x: prev.x + dx, y: prev.y + dy }));
              lastMouseRef.current = { x: e.clientX, y: e.clientY };
            }}
            onMouseUp={() => setIsPanning(false)}
            onMouseLeave={() => setIsPanning(false)}
          >
            {canvasSize.w > 0 && canvasSize.h > 0 && (
              <Stage
                ref={stageRef}
                width={canvasSize.w}
                height={canvasSize.h}
                x={stagePos.x}
                y={stagePos.y}
                scaleX={zoom / 100}
                scaleY={zoom / 100}
                onClick={(e) => {
                  // Picking runs ahead of selection, and only while armed, so
                  // click-to-deselect is untouched the rest of the time.
                  if (pickMode) { handleStagePick(); return; }
                  // If clicking on empty stage background, deselect
                  if (e.target === e.target.getStage()) { setSelectedId(null); setSelectedElement(null); setIsPanning(false); }
                }}
                onTap={(e) => {
                  if (pickMode) { handleStagePick(); return; }
                  if (e.target === e.target.getStage()) { setSelectedId(null); setSelectedElement(null); }
                }}
                onMouseDown={(e) => {
                  // While armed every click reaches the stage, so without this
                  // the press that picks a point would start a pan drag first.
                  if (pickMode) { e.evt.preventDefault(); return; }
                  // If clicking on stage background (not a shape), prepare for panning
                  if (e.target === e.target.getStage()) {
                    setIsPanning(true);
                    lastMouseRef.current = { x: e.evt.clientX, y: e.evt.clientY };
                    // Prevent Konva from starting a drag on the stage itself
                    e.evt.preventDefault();
                  }
                }}
                onMouseMove={(e) => {
                  if (!isPanning) return;
                  if (e.target !== e.target.getStage()) return;
                  const dx = e.evt.clientX - lastMouseRef.current.x;
                  const dy = e.evt.clientY - lastMouseRef.current.y;
                  setStagePos((prev) => ({ x: prev.x + dx, y: prev.y + dy }));
                  lastMouseRef.current = { x: e.evt.clientX, y: e.evt.clientY };
                }}
                onMouseUp={() => setIsPanning(false)}
              >
                <Layer>
                  {/* Architectural blueprint venue shell: walls, doors, windows, dimensions */}
                  {!hiddenLayers.walls && (
                    <BlueprintVenue
                      width={blueprint.width}
                      height={blueprint.height}
                      doors={blueprint.doors}
                      windows={blueprint.windows}
                      columns={blueprint.columns}
                      boundary={blueprint.boundary}
                      scale={SCALE}
                      /* Doors and windows stop click events reaching the stage,
                         so they have to stand down while the picker is armed —
                         otherwise a point chosen over a doorway selects the
                         door instead. An irregular template's boundary is
                         view-only here: structural edits stay in Display
                         Management until polygon-aware editing exists. */
                      interactive={!pickMode && !irregularBoundary}
                      selected={selectedElement}
                      onSelect={setSelectedElement}
                      onMove={moveElement}
                    />
                  )}
                  {/* Placed assets — technical drawing style: light tint fill, dark outline, dark label */}
                  {projectPlacements.map((p) => {
                    const asset = assets.find((a) => String(a.Asset_ID) === String(p.AsstP_AssetID));
                    if (!asset) return null;
                    const layerName = asset.Asset_Name || p.AsstP_Label || 'Unknown';
                    if (hiddenLayers[layerName]) return null; // eye-toggled off in Layers panel
                    const wPx = (p.AsstP_Width || asset.Asset_Dimensions?.width || 1) * SCALE;
                    const hPx = (p.AsstP_Height || asset.Asset_Dimensions?.height || 1) * SCALE;
                    const color = asset.Asset_Color || '#888888';
                    const isSel = String(selectedId) === String(p.AsstP_ID);
                    return (
                      <Group key={p.AsstP_ID}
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
                        draggable={!panMode && !pickMode}
                        /* "Put a chair here" next to an existing table is an
                           ordinary request, so a point may be picked over an
                           asset — which means placed assets must not swallow
                           the click while the picker is armed. */
                        listening={!pickMode}
                        onClick={() => { setSelectedId(p.AsstP_ID); setRightTab('properties'); }}
                        onTap={() => { setSelectedId(p.AsstP_ID); setRightTab('properties'); }}
                        onDragStart={() => setIsPanning(false)}
                        onDragMove={(e) => {
                          // Clamp during the drag so the asset cannot leave the
                          // room at all — it used to sail through the wall and
                          // persist with negative coordinates.
                          const wM = p.AsstP_Width || asset.Asset_Dimensions?.width || 1;
                          const hM = p.AsstP_Height || asset.Asset_Dimensions?.height || 1;
                          const topLeft = clampToRoom(
                            (e.target.x() - wPx / 2) / SCALE,
                            (e.target.y() - hPx / 2) / SCALE,
                            wM, hM, p.AsstP_Rotation || 0,
                          );
                          e.target.x(topLeft.x * SCALE + wPx / 2);
                          e.target.y(topLeft.y * SCALE + hPx / 2);
                          setDragMeasure({ id: p.AsstP_ID, x: topLeft.x, y: topLeft.y,
                                           w: wM, h: hM, rotation: p.AsstP_Rotation || 0 });
                        }}
                        onDragEnd={(e) => {
                          setDragMeasure(null);
                          const wM = p.AsstP_Width || asset.Asset_Dimensions?.width || 1;
                          const hM = p.AsstP_Height || asset.Asset_Dimensions?.height || 1;
                          const snap = (v) => Math.round(v * 2) / 2; // 0.5 m grid
                          const topLeft = clampToRoom(
                            snap((e.target.x() - wPx / 2) / SCALE),
                            snap((e.target.y() - hPx / 2) / SCALE),
                            wM, hM, p.AsstP_Rotation || 0,
                          );
                          pushHistory({ type: 'move', placementId: p.AsstP_ID,
                                        before: { AsstP_X: p.AsstP_X, AsstP_Y: p.AsstP_Y },
                                        after: { AsstP_X: topLeft.x, AsstP_Y: topLeft.y } });
                          commitPlacement(p.AsstP_ID, { AsstP_X: topLeft.x, AsstP_Y: topLeft.y }, { immediate: true });
                        }}
                      >
                        <Rect width={wPx} height={hPx} fill={color + '1F'} stroke={isSel ? '#1A2B6D' : '#1B1D29'}
                          strokeWidth={isSel ? 2.5 : 1.5} cornerRadius={2} />
                        <Text text={p.AsstP_Label || asset.Asset_Name || ''} fontSize={9} fill="#1B1D29" width={wPx} height={hPx}
                          align="center" verticalAlign="middle" wrap="char" fontStyle="bold" />
                      </Group>
                    );
                  })}
                  {/* Live drag measurement overlay (hidden layers excluded) */}
                  {dragMeasure && (
                    <DragMeasureOverlay
                      asset={dragMeasure}
                      width={blueprint.width}
                      height={blueprint.height}
                      placements={projectPlacements
                        .filter((pl) => {
                          const a = assets.find((as) => String(as.Asset_ID) === String(pl.AsstP_AssetID));
                          const name = a?.Asset_Name || pl.AsstP_Label || 'Unknown';
                          return !hiddenLayers[name];
                        })
                        .map((pl) => ({
                          id: pl.AsstP_ID,
                          x: pl.AsstP_X,
                          y: pl.AsstP_Y,
                          w: pl.AsstP_Width || (assets.find((a) => String(a.Asset_ID) === String(pl.AsstP_AssetID))?.Asset_Dimensions?.width) || 1,
                          h: pl.AsstP_Height || (assets.find((a) => String(a.Asset_ID) === String(pl.AsstP_AssetID))?.Asset_Dimensions?.height) || 1,
                          rotation: pl.AsstP_Rotation || 0,
                        }))}
                      scale={SCALE}
                    />
                  )}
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

          {/* Scale bar — bottom left */}
          <div className="absolute bottom-4 left-4 flex items-center gap-2 text-[10px] text-venflo-text-soft font-semibold bg-white/80 px-2 py-1 rounded z-20">
            <div className="flex items-center">
              <span className="w-[26px] h-1 bg-venflo-text inline-block" />
              <span className="w-[26px] h-1 bg-venflo-border border border-venflo-text inline-block" />
            </div>
            0&nbsp;&nbsp;&nbsp;5m
          </div>

          {/* Floating zoom/fit controls — bottom right */}
          <div className="absolute bottom-3.5 right-3.5 bg-white border border-venflo-border rounded-lg shadow-[0_6px_18px_rgba(10,15,40,0.10)] flex items-center gap-0.5 p-1 z-20">
            <button className="w-8 h-8 rounded-[7px] border border-transparent bg-none flex items-center justify-center cursor-pointer text-venflo-text hover:bg-venflo-navy-tint" title="Zoom out" onClick={() => setZoom(Math.max(50, zoom - 10))}><IconZoomOut /></button>
            <button className="w-8 h-8 rounded-[7px] border border-transparent bg-none flex items-center justify-center cursor-pointer text-venflo-text hover:bg-venflo-navy-tint" title="Fit to screen" onClick={() => setZoom(100)}><IconFit /></button>
            <button className="w-8 h-8 rounded-[7px] border border-transparent bg-none flex items-center justify-center cursor-pointer text-venflo-text hover:bg-venflo-navy-tint" title="Zoom in" onClick={() => setZoom(Math.min(200, zoom + 10))}><IconZoomIn /></button>
          </div>
        </div>

        {/* RIGHT: EDITOR SIDEBAR (296px, tabbed: Venue | Asset | Properties) */}
        <div className="w-[296px] min-w-[296px] bg-white border border-venflo-border rounded-xl flex flex-col overflow-hidden">
          <div className="flex border-b border-venflo-border">
            <button onClick={() => setRightTab('venue')}
              className={`flex-1 text-center py-[13px] text-[12.5px] font-bold cursor-pointer border-b-2 transition-colors ${rightTab === 'venue' ? 'text-venflo-blue border-venflo-blue' : 'text-venflo-text-soft border-transparent'}`}>
              Venue
            </button>
            <button onClick={() => setRightTab('asset')}
              className={`flex-1 text-center py-[13px] text-[12.5px] font-bold cursor-pointer border-b-2 transition-colors ${rightTab === 'asset' ? 'text-venflo-blue border-venflo-blue' : 'text-venflo-text-soft border-transparent'}`}>
              Asset
            </button>
            <button onClick={() => setRightTab('properties')}
              className={`flex-1 text-center py-[13px] text-[12.5px] font-bold cursor-pointer border-b-2 transition-colors ${rightTab === 'properties' ? 'text-venflo-blue border-venflo-blue' : 'text-venflo-text-soft border-transparent'}`}>
              Properties
            </button>
          </div>

          {/* VENUE TAB */}
          {rightTab === 'venue' && (
            <div className="p-4 overflow-y-auto flex-1">
              <p className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mb-1.5">Venue Type</p>
              <select
                value={project?.Proj_VenueTypeID ?? ''}
                onChange={(e) => handleVenueTypeChange(e.target.value)}
                className="w-full border border-venflo-border rounded-lg px-2.5 py-[9px] text-[13px] text-venflo-text bg-white mb-4 outline-none focus:ring-2 focus:ring-venflo-blue">
                <option value="">Custom (no template)</option>
                {venueTypes.map((vt) => (
                  <option key={vt.VenuT_ID} value={vt.VenuT_ID}>{vt.VenuT_Name}</option>
                ))}
              </select>

              {resolvedGeometry.limitations.length > 0 && (
                <div className="mb-4 rounded-lg border border-venflo-accent/40 bg-venflo-accent-light p-2.5 text-[11px] leading-relaxed text-venflo-accent">
                  {resolvedGeometry.limitations.map((line) => (
                    <p key={line} className="mb-1 last:mb-0">{line}</p>
                  ))}
                </div>
              )}

              <p className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mb-1.5">Room Dimensions</p>
              <div className="flex gap-2 mb-4">
                <div className="flex-1">
                  <label className="block text-[10.5px] text-venflo-text-soft font-semibold mb-1">Width (m)</label>
                  <input type="number" min="5" max="60" step="0.5" value={blueprint.width}
                    disabled={irregularBoundary}
                    onChange={(e) => handleVenueDimChange('width', e.target.value)}
                    className="w-full border border-venflo-border rounded-lg px-2.5 py-[9px] text-[13px] text-venflo-text bg-white outline-none focus:ring-2 focus:ring-venflo-blue disabled:bg-[#F7F8FC] disabled:text-venflo-text-soft" />
                </div>
                <div className="flex-1">
                  <label className="block text-[10.5px] text-venflo-text-soft font-semibold mb-1">Height (m)</label>
                  <input type="number" min="5" max="60" step="0.5" value={blueprint.height}
                    disabled={irregularBoundary}
                    onChange={(e) => handleVenueDimChange('height', e.target.value)}
                    className="w-full border border-venflo-border rounded-lg px-2.5 py-[9px] text-[13px] text-venflo-text bg-white outline-none focus:ring-2 focus:ring-venflo-blue disabled:bg-[#F7F8FC] disabled:text-venflo-text-soft" />
                </div>
              </div>

              {/* ---- DOORS ---- */}
              <div className="flex items-center justify-between mb-1.5">
                <p className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase">Doors ({blueprint.doors.length})</p>
                <button onClick={addDoor} disabled={irregularBoundary}
                  className="text-[11px] font-bold text-venflo-blue hover:underline disabled:text-venflo-gray-300 disabled:no-underline">+ Add Door</button>
              </div>
              <div className="space-y-1.5 mb-4">
                {blueprint.doors.map((d) => (
                  <div key={d.id}
                    className={`flex items-center justify-between px-2.5 py-2 border rounded-lg text-[12px] cursor-pointer transition-colors ${
                      selectedElement?.kind === 'door' && selectedElement?.id === d.id
                        ? 'border-venflo-blue bg-venflo-navy-tint' : 'border-venflo-border hover:bg-[#F7F8FC]'
                    }`}
                    onClick={() => setSelectedElement({ kind: 'door', id: d.id })}>
                    <span className="font-semibold text-venflo-text capitalize">
                      {d.type === 'entrance' ? '🚪 Main Entrance' : d.type === 'exit' ? '🚨 Emergency Exit' : 'Door'}
                      <span className="font-normal text-venflo-text-soft"> · {d.wall} · {d.width}m</span>
                    </span>
                    <button onClick={(e) => { e.stopPropagation(); removeElement('door', d.id); }}
                      disabled={irregularBoundary}
                      className="text-venflo-red font-bold hover:underline text-[12px] disabled:text-venflo-gray-300 disabled:no-underline">✕</button>
                  </div>
                ))}
              </div>

              {/* ---- WINDOWS ---- */}
              <div className="flex items-center justify-between mb-1.5">
                <p className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase">Windows ({blueprint.windows.length})</p>
                <button onClick={addWindow} disabled={irregularBoundary}
                  className="text-[11px] font-bold text-venflo-blue hover:underline disabled:text-venflo-gray-300 disabled:no-underline">+ Add Window</button>
              </div>
              <div className="space-y-1.5 mb-4">
                {blueprint.windows.map((w) => (
                  <div key={w.id}
                    className={`flex items-center justify-between px-2.5 py-2 border rounded-lg text-[12px] cursor-pointer transition-colors ${
                      selectedElement?.kind === 'window' && selectedElement?.id === w.id
                        ? 'border-venflo-blue bg-venflo-navy-tint' : 'border-venflo-border hover:bg-[#F7F8FC]'
                    }`}
                    onClick={() => setSelectedElement({ kind: 'window', id: w.id })}>
                    <span className="font-semibold text-venflo-text">
                      🪟 Window
                      <span className="font-normal text-venflo-text-soft"> · {w.wall} · {w.width}m</span>
                    </span>
                    <button onClick={(e) => { e.stopPropagation(); removeElement('window', w.id); }}
                      disabled={irregularBoundary}
                      className="text-venflo-red font-bold hover:underline text-[12px] disabled:text-venflo-gray-300 disabled:no-underline">✕</button>
                  </div>
                ))}
              </div>

              {/* ---- Element edit form ---- */}
              {editingElement && !irregularBoundary && (
                <div className="border border-venflo-blue/30 bg-venflo-navy-tint/50 rounded-lg p-3 mb-4 space-y-3">
                  <p className="text-[11px] font-bold text-venflo-blue tracking-[0.05em] uppercase">
                    Edit {editingKind === 'door' ? 'Door' : 'Window'}
                  </p>
                  <div>
                    <label className="block text-[10.5px] text-venflo-text-soft font-semibold mb-1">Wall</label>
                    <select value={editingElement.wall}
                      onChange={(e) => updateElement(editingKind, editingElement.id, {
                        wall: e.target.value,
                        ...(editingKind === 'door' ? { hinge: doorOrientation({ ...editingElement, wall: e.target.value }).hinge } : {}),
                      })}
                      className="w-full border border-venflo-border rounded-lg px-2.5 py-2 text-[13px] text-venflo-text bg-white outline-none">
                      <option value="bottom">Bottom</option>
                      <option value="top">Top</option>
                      <option value="left">Left</option>
                      <option value="right">Right</option>
                    </select>
                  </div>
                  <div className="flex gap-2">
                    <div className="flex-1">
                      <label className="block text-[10.5px] text-venflo-text-soft font-semibold mb-1">Position (m)</label>
                      <input type="number" min="0" step="0.25" value={editingElement.position}
                        onChange={(e) => updateElement(editingKind, editingElement.id, { position: parseFloat(e.target.value) || 0 })}
                        className="w-full border border-venflo-border rounded-lg px-2.5 py-2 text-[13px] text-venflo-text bg-white outline-none" />
                    </div>
                    <div className="flex-1">
                      <label className="block text-[10.5px] text-venflo-text-soft font-semibold mb-1">Width (m)</label>
                      <input type="number" min="0.6" step="0.05" value={editingElement.width}
                        onChange={(e) => updateElement(editingKind, editingElement.id, { width: Math.max(0.6, parseFloat(e.target.value) || 0.9) })}
                        className="w-full border border-venflo-border rounded-lg px-2.5 py-2 text-[13px] text-venflo-text bg-white outline-none" />
                    </div>
                  </div>
                  {editingKind === 'door' && (
                    <>
                      <div>
                        <label className="block text-[10.5px] text-venflo-text-soft font-semibold mb-1">Type</label>
                        <select value={editingElement.type}
                          onChange={(e) => updateElement('door', editingElement.id, { type: e.target.value })}
                          className="w-full border border-venflo-border rounded-lg px-2.5 py-2 text-[13px] text-venflo-text bg-white outline-none">
                          <option value="entrance">Main Entrance</option>
                          <option value="exit">Emergency Exit</option>
                          <option value="standard">Standard Door</option>
                        </select>
                      </div>
                      <div className="flex gap-2">
                        <div className="flex-1">
                          <label className="block text-[10.5px] text-venflo-text-soft font-semibold mb-1">Hinge</label>
                          <select value={doorOrientation(editingElement).hinge}
                            onChange={(e) => updateElement('door', editingElement.id, { hinge: e.target.value })}
                            className="w-full border border-venflo-border rounded-lg px-2.5 py-2 text-[13px] text-venflo-text bg-white outline-none">
                            {editingElement.wall === 'left' || editingElement.wall === 'right' ? (
                              <>
                                <option value="top">Top</option>
                                <option value="bottom">Bottom</option>
                              </>
                            ) : (
                              <>
                                <option value="left">Left</option>
                                <option value="right">Right</option>
                              </>
                            )}
                          </select>
                        </div>
                        <div className="flex-1">
                          <label className="block text-[10.5px] text-venflo-text-soft font-semibold mb-1">Swing</label>
                          <select value={doorOrientation(editingElement).swing}
                            onChange={(e) => updateElement('door', editingElement.id, { swing: e.target.value })}
                            className="w-full border border-venflo-border rounded-lg px-2.5 py-2 text-[13px] text-venflo-text bg-white outline-none">
                            <option value="inward">Inward</option>
                            <option value="outward">Outward</option>
                          </select>
                        </div>
                      </div>
                    </>
                  )}
                  <button onClick={() => { removeElement(editingKind, editingElement.id); }}
                    className="w-full py-2 bg-venflo-red-tint border border-[#F3D3D3] rounded-lg text-xs font-bold text-venflo-red hover:bg-[#FADEDE]">
                    Delete {editingKind === 'door' ? 'Door' : 'Window'}
                  </button>
                </div>
              )}

              <p className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mb-1.5">Blueprint Legend</p>
              <div className="space-y-2.5 text-[12px] text-venflo-text">
                <div className="flex items-center gap-2.5">
                  <span className="inline-block w-8 h-1.5 border-y-2 border-venflo-text" />
                  <span>Exterior wall (0.25m)</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <svg width="22" height="16" viewBox="0 0 22 16"><line x1="2" y1="14" x2="2" y2="2" stroke="#1B1D29" strokeWidth="1.5"/><path d="M2 14 A12 12 0 0 1 14 2" fill="none" stroke="#6B7280" strokeWidth="1"/></svg>
                  <span>Door + swing (inward)</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="inline-block w-8 h-3 border-y border-venflo-text">
                    <span className="block mx-0.5 my-1 border-t border-venflo-text" />
                  </span>
                  <span>Window opening</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="inline-block w-8 h-px bg-venflo-text-soft relative">
                    <span className="absolute -left-1 -top-0.5 w-2 h-2 border-t border-l border-venflo-text-soft transform -rotate-45" />
                    <span className="absolute -right-1 -top-0.5 w-2 h-2 border-t border-r border-venflo-text-soft transform rotate-45" />
                  </span>
                  <span>Dimension line (m)</span>
                </div>
              </div>
              <p className="text-[11px] text-venflo-text-soft leading-relaxed mt-4 bg-venflo-navy-tint rounded-lg p-3">
                Dimensions update the blueprint live and are saved to your project automatically.
              </p>
            </div>
          )}

          {/* ASSET TAB — always mounted, hidden while the other tabs are
              active. The placement chat's transcript and per-message Undo live
              in its own state, so unmounting on a routine trip to Properties
              would silently discard them; `hidden` (display:none) removes the
              tab from layout, focus and the accessibility tree. */}
          <div className={`${rightTab === 'asset' ? 'flex' : 'hidden'} p-4 flex-1 flex flex-col min-h-0 overflow-hidden`}>
              {/* The editor's assistant. */}
              <AssetPlacementChat
                projectId={id}
                locked={isFree}
                open={aiChatOpen}
                onToggle={() => {
                  // Closing disarms the picker for the same reason the shared
                  // slice disarms on close/minimise: an armed crosshair with no
                  // visible chat to explain it is a trap.
                  if (aiChatOpen) dispatch(setPickMode(false));
                  setAiChatOpen(!aiChatOpen);
                  setAiChatMax(false);
                }}
                maximized={aiChatMax}
                onToggleMaximize={() => setAiChatMax((m) => !m)}
              />

              {/* The catalog yields the panel while the chat is maximised:
                  its row collapses so the chat's growth is animated, and
                  `inert` takes the hidden buttons out of the tab order. */}
              <div inert={chatExpanded} className={`grid min-h-0 transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${
                chatExpanded ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100 flex-1'
              }`}>
                <div className="overflow-hidden min-h-0">
                  <div className="h-full overflow-y-auto pt-4">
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
                                e.dataTransfer.setData('application/venflo-asset', String(asset.Asset_ID));
                                e.dataTransfer.effectAllowed = 'copy';
                              }}
                              /* Click still works as a keyboard-accessible fallback;
                                 it drops the asset in the centre of the room rather
                                 than at a random point. */
                              onClick={() => handleDropFromPalette(asset)}
                              title={`Drag ${asset.Asset_Name} onto the plan, or click to place it in the centre`}
                              className="border border-venflo-border rounded-lg p-2.5 flex flex-col items-center gap-1.5 cursor-grab active:cursor-grabbing text-center hover:border-venflo-blue hover:bg-venflo-navy-tint transition-colors"
                            >
                              <div className="w-[26px] h-[26px] rounded flex-shrink-0 flex items-center justify-center" style={{ backgroundColor: asset.Asset_Color + '20' }}>
                                <div className="w-3 h-3 rounded-sm" style={{ backgroundColor: asset.Asset_Color }} />
                              </div>
                              <span className="text-[10.5px] font-semibold leading-tight text-venflo-text">{asset.Asset_Name}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

          {/* PROPERTIES TAB */}
          {rightTab === 'properties' && (
            <div className="p-4 overflow-y-auto flex-1">
              {selectedPlacement && selectedAsset ? (
                <div>
                  {/* Asset header */}
                  <div className="flex items-center gap-2.5 pb-3.5 border-b border-venflo-border mb-3.5">
                    <div className="w-9 h-9 rounded-lg bg-venflo-navy-tint flex items-center justify-center flex-shrink-0">
                      <div className="w-4 h-4 rounded-sm" style={{ backgroundColor: selectedAsset.Asset_Color }} />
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
                  <div className="flex gap-2 mb-3.5">
                    <div className="flex-1">
                      <label className="block text-[10.5px] text-venflo-text-soft font-semibold mb-1">Width (m)</label>
                      <input type="number" step="0.1" value={selectedPlacement.AsstP_Width || selectedAsset.Asset_Dimensions.width}
                        onChange={(e) => commitPlacement(selectedId, { AsstP_Width: parseFloat(e.target.value) || 0 })}
                        className="w-full border border-venflo-border rounded-lg px-2.5 py-[9px] text-[13px] text-venflo-text bg-white outline-none" />
                    </div>
                    <div className="flex-1">
                      <label className="block text-[10.5px] text-venflo-text-soft font-semibold mb-1">Height (m)</label>
                      <input type="number" step="0.1" value={selectedPlacement.AsstP_Height || selectedAsset.Asset_Dimensions.height}
                        onChange={(e) => commitPlacement(selectedId, { AsstP_Height: parseFloat(e.target.value) || 0 })}
                        className="w-full border border-venflo-border rounded-lg px-2.5 py-[9px] text-[13px] text-venflo-text bg-white outline-none" />
                    </div>
                  </div>

                  <p className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mb-1.5">Position (X, Y)</p>
                  <div className="flex gap-2 mb-3.5">
                    <div className="flex-1">
                      <label className="block text-[10.5px] text-venflo-text-soft font-semibold mb-1">X (m)</label>
                      <input type="number" step="0.1" value={selectedPlacement.AsstP_X}
                        onChange={(e) => {
                        const wM = selectedPlacement.AsstP_Width || selectedAsset.Asset_Dimensions.width;
                        const hM = selectedPlacement.AsstP_Height || selectedAsset.Asset_Dimensions.height;
                        const { x } = clampToRoom(parseFloat(e.target.value) || 0, selectedPlacement.AsstP_Y, wM, hM, selectedPlacement.AsstP_Rotation || 0);
                        commitPlacement(selectedId, { AsstP_X: x });
                      }}
                        className="w-full border border-venflo-border rounded-lg px-2.5 py-[9px] text-[13px] text-venflo-text bg-white outline-none" />
                    </div>
                    <div className="flex-1">
                      <label className="block text-[10.5px] text-venflo-text-soft font-semibold mb-1">Y (m)</label>
                      <input type="number" step="0.1" value={selectedPlacement.AsstP_Y}
                        onChange={(e) => {
                        const wM = selectedPlacement.AsstP_Width || selectedAsset.Asset_Dimensions.width;
                        const hM = selectedPlacement.AsstP_Height || selectedAsset.Asset_Dimensions.height;
                        const { y } = clampToRoom(selectedPlacement.AsstP_X, parseFloat(e.target.value) || 0, wM, hM, selectedPlacement.AsstP_Rotation || 0);
                        commitPlacement(selectedId, { AsstP_Y: y });
                      }}
                        className="w-full border border-venflo-border rounded-lg px-2.5 py-[9px] text-[13px] text-venflo-text bg-white outline-none" />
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
                    onClick={() => { dispatch(removePlacementAsync({ projectId: Number(id), placementId: selectedId })); setSelectedId(null); }}
                    className="w-full py-2.5 bg-venflo-red-tint border border-[#F3D3D3] rounded-lg text-xs font-bold text-venflo-red cursor-pointer hover:bg-[#FADEDE]">
                    Remove Asset
                  </button>
                </div>
              ) : (
                <div className="flex-1 flex items-center justify-center p-8 text-center text-xs text-venflo-text-soft leading-relaxed">
                  Select an asset on the canvas to view and edit its properties.
                </div>
              )}
            </div>
          )}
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
    </div>
  );
}
