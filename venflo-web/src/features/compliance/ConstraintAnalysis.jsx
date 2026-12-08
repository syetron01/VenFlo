import { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { Stage, Layer, Group, Rect, Text, Line, Circle } from 'react-konva';
import BlueprintVenue from '../canvas/BlueprintVenue';
import AssetFootprint from '../canvas/AssetFootprint';
import AssetThumbnail from '../../components/AssetThumbnail';
import DraggableFloatingWidget from '../../components/DraggableFloatingWidget';
import DragMeasureOverlay from '../canvas/DragMeasureOverlay';
import VenueStructureScene from '../canvas/VenueStructureScene';
import { Measurements } from '../canvas/venueDimensionDrawing';
import { roomFaces } from '../canvas/floorplanInteraction';
import { CANVAS_SCALE } from '../canvas/canvasScale';
import { formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import { fetchRules, fetchViolations, fetchArticles, runCheckAsync, resolveViolationAsync, setCheckedLayout, setCheckSummary } from '../../store/complianceSlice';
import { updatePreferencesAsync } from '../../store/authSlice';
import { citationHref } from '../kb/citationTarget';
import { TourButton } from '../../components/GuidedTour';
import { VIOLATION_TOUR_STEPS } from '../planner/screenTours';
import { fetchPlacementsAsync, updatePlacementAsync, updateProjectAsync, setProjectVersion, fetchProjects } from '../../store/projectSlice';
import { canvasApi, complianceApi, reportsApi } from '../../api/endpoints';
import { isOfflineError, OFFLINE_MESSAGE } from '../../api/client';
import AutoResolveModal from './AutoResolveModal';
import SaveVersionModal from '../planner/SaveVersionModal';
import ComplianceChat from './ComplianceChat';
import { clearanceRuleIds, summarizeClearanceResult, describeEgressResult } from './complianceReview';
import { fitsVenue, hasAssetCollision, placementsOverlap, resolveVenueGeometry } from '../../utils/venueGeometry';
import { toast } from '../../utils/toast';

/* Only the two assembly classifications VenFlo enforces, shown in plain
   language. The engine still keys on A-1 / A-2. */
const OCCUPANCY_OPTION_LABELS = {
  'A-1': 'Concentrated assembly, no fixed seats',
  'A-2': 'Less concentrated assembly',
};

export function computeVenueBounds({ floorplan, boundary, bpWidth, bpHeight, placedAssets = [], assets = [] }) {
  const pts = [];
  if (floorplan?.nodes?.length) {
    for (const n of floorplan.nodes) {
      if (Number.isFinite(n?.x) && Number.isFinite(n?.y)) pts.push([n.x, n.y]);
    }
  } else if (boundary?.walkable?.coordinates) {
    const coords = boundary.walkable.type === 'MultiPolygon'
      ? boundary.walkable.coordinates.flat(2)
      : boundary.walkable.coordinates.flat(1);
    for (const pt of coords) {
      if (Array.isArray(pt) && Number.isFinite(pt[0]) && Number.isFinite(pt[1])) pts.push([pt[0], pt[1]]);
    }
  } else if (boundary?.kind === 'polygon' && boundary?.points?.length) {
    for (const pt of boundary.points) {
      if (Array.isArray(pt) && Number.isFinite(pt[0]) && Number.isFinite(pt[1])) pts.push([pt[0], pt[1]]);
    }
  }

  if (pts.length < 2) {
    return { minX: 0, minY: 0, width: bpWidth, height: bpHeight };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }

  for (const p of placedAssets) {
    if (!Number.isFinite(p?.AsstP_X) || !Number.isFinite(p?.AsstP_Y)) continue;
    const asset = assets.find((a) => String(a.Asset_ID) === String(p.AsstP_AssetID));
    const w = p.AsstP_Width || asset?.Asset_Dimensions?.width || 1;
    const h = p.AsstP_Height || asset?.Asset_Dimensions?.height || 1;
    minX = Math.min(minX, p.AsstP_X);
    minY = Math.min(minY, p.AsstP_Y);
    maxX = Math.max(maxX, p.AsstP_X + w);
    maxY = Math.max(maxY, p.AsstP_Y + h);
  }

  if (!Number.isFinite(minX) || maxX <= minX || maxY <= minY) {
    return { minX: 0, minY: 0, width: bpWidth, height: bpHeight };
  }

  return {
    minX,
    minY,
    width: Math.max(maxX - minX, 1),
    height: Math.max(maxY - minY, 1),
  };
}

export default function ConstraintAnalysis() {
  const { id } = useParams();
  const dispatch = useDispatch();
  const { projects, placements } = useSelector((state) => state.projects);
  const { violations, fireCodeRules, checkSummary, checkedLayout, kbArticles = [] } = useSelector((state) => state.compliance);
  const { currentUser } = useSelector((state) => state.auth);
  const { venueTypes, assets } = useSelector((state) => state.assets);
  const dtPrefs = useDateTimePrefs();

  const project = projects.find((p) => String(p.Proj_ID) === String(id));
  const projectViolations = (violations[id] || []).slice().sort((a, b) =>
    new Date(b.CmpV_DetectedAt) - new Date(a.CmpV_DetectedAt));
  const summary = checkSummary[id] || null;
  const layoutKey = useMemo(() => JSON.stringify({
    id, geometry: project?.Proj_CustomDimensions, occupancy: project?.Proj_Occupancy,
    occupancyClass: project?.Proj_OccupancyClass, placements: placements[id],
    rules: fireCodeRules.map((rule) => [rule.Frcode_ID, rule.Frcode_Value, rule.Frcode_Version]),
  }), [id, project?.Proj_CustomDimensions, project?.Proj_Occupancy, project?.Proj_OccupancyClass, placements, fireCodeRules]);
  const layoutKeyRef = useRef(layoutKey);
  layoutKeyRef.current = layoutKey;

  const [openPin, setOpenPin] = useState(null);
  useEffect(() => {
    if (openPin == null) return undefined;
    const closeOnOutsideClick = (event) => {
      if (event.target instanceof Element && event.target.closest('[data-violation-pin], [data-violation-trigger]')) return;
      setOpenPin(null);
    };
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setOpenPin(null);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [openPin]);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMax, setChatMax] = useState(false);
  const [realtimeAuditor, setRealtimeAuditor] = useState(() => currentUser?.User_Preferences?.realTimeAuditor !== false);
  const [sidebarTab, setSidebarTab] = useState('findings');
  useEffect(() => {
    if (currentUser?.User_Preferences?.realTimeAuditor !== undefined) {
      setRealtimeAuditor(currentUser.User_Preferences.realTimeAuditor !== false);
    }
  }, [currentUser?.User_Preferences?.realTimeAuditor]);
  useEffect(() => {
    if (kbArticles.length === 0) dispatch(fetchArticles());
  }, [kbArticles.length, dispatch]);
  const [checking, setChecking] = useState(false);
  const [selectedAssetId, setSelectedAssetId] = useState(null);
  const [dragMeasure, setDragMeasure] = useState(null);
  const [egressTrace, setEgressTrace] = useState(null);   // travel-distance trace overlay
  const [focusMode, setFocusMode] = useState(null);       // 'clearance' highlights clearance pins
  const [clearanceReview, setClearanceReview] = useState(null);
  const [traceReview, setTraceReview] = useState(null);
  const [toolsHelpOpen, setToolsHelpOpen] = useState(false);
  const [occupantHelpOpen, setOccupantHelpOpen] = useState(false);
  const [analysisStale, setAnalysisStale] = useState(false);
  const lastCheckedKey = checkedLayout?.[id]?.key ?? null;
  const lastCheckedAt = checkedLayout?.[id]?.at ?? null;
  const checkStale = !checking && lastCheckedKey !== null && lastCheckedKey !== layoutKey;
  const realtimeTimerRef = useRef(null);
  useEffect(() => () => {
    if (realtimeTimerRef.current) clearTimeout(realtimeTimerRef.current);
  }, []);
  const previousLayoutKey = useRef(layoutKey);
  const previousProjectId = useRef(id);
  useEffect(() => {
    if (previousLayoutKey.current === layoutKey) return;
    previousLayoutKey.current = layoutKey;
    if (previousProjectId.current !== id) {
      setAnalysisStale(false);
      previousProjectId.current = id;
    } else if (clearanceReview || traceReview) setAnalysisStale(true);
    setClearanceReview(null);
    setTraceReview(null);
    setEgressTrace(null);
    setFocusMode(null);
    // A change to geometry, placements, occupancy, or rules invalidates an overlay.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutKey]);
  const invalidateReview = () => {
    if (clearanceReview || traceReview) setAnalysisStale(true);
    setClearanceReview(null);
    setTraceReview(null);
    setEgressTrace(null);
    setFocusMode(null);
    dispatch(setCheckedLayout({ projId: Number(id), key: null, at: null }));
  };
  // Occupancy classifications come from the API with their live load factors,
  // so the picker can only ever offer one the rule engine can check against.
  const [occClasses, setOccClasses] = useState([]);
  const occClass = project?.Proj_OccupancyClass || '';
  // Expected occupancy was set once at project creation and never editable
  // again, so an occupant-load violation named a number the planner had no way
  // to change. Edited here, where the violation surfaces.
  const [showAutoResolve, setShowAutoResolve] = useState(false);
  const [showSaveVersion, setShowSaveVersion] = useState(false);
  // AI Auto-Fix and the preliminary RA 9514 report export are Premium in the KB feature matrix.
  const isFree = currentUser?.User_Tier === 'free';
  // Inverse of the last applied plan, kept only for this visit. Auto-resolve
  // can move a dozen items at once; putting that back by hand is not something
  // a planner should have to do to change their mind.
  const [lastUndo, setLastUndo] = useState(null);
  const [undoing, setUndoing] = useState(false);
  const [occupancyDraft, setOccupancyDraft] = useState('');
  useEffect(() => {
    setOccupancyDraft(project?.Proj_Occupancy != null ? String(project.Proj_Occupancy) : '');
  }, [project?.Proj_Occupancy]);

  useEffect(() => {
    complianceApi.listOccupancyClasses()
      .then(setOccClasses)
      .catch(() => setOccClasses([]));   // picker falls back to read-only
  }, []);

  /* Occupancy classification decides the occupant load factor, so changing it
     changes the compliance verdict — persist it, then re-run the engine. */
  const changeOccupancyClass = async (code) => {
    if (code === occClass) return;
    try {
      await dispatch(updateProjectAsync({
        projectId: Number(id),
        updates: {
          Proj_OccupancyClass: code,
          Proj_OccupancyClassConfirmed: true,
          ...(project?.Proj_Status === 'draft' && code ? { Proj_Status: 'active' } : {}),
        },
      })).unwrap();
      const picked = occClasses.find((c) => c.code === code);
      toast.success(picked
        ? `Occupancy classification set to ${picked.label} — ${picked.load_factor} ${picked.unit}. Re-checking.`
        : 'Occupancy classification updated. Re-checking.');
      await runCheck();
    } catch {
      toast.error('Could not change the occupancy classification.');
    }
  };

  const confirmOccupancyClass = async () => {
    if (!occClass) {
      toast.warning('Select an occupancy classification first.');
      return;
    }
    try {
      await dispatch(updateProjectAsync({
        projectId: Number(id),
        updates: {
          Proj_OccupancyClassConfirmed: true,
          ...(project?.Proj_Status === 'draft' && occClass ? { Proj_Status: 'active' } : {}),
        },
      })).unwrap();
      toast.success('Occupancy classification confirmed. Re-checking.');
      await runCheck();
    } catch {
      toast.error('Could not confirm the occupancy classification.');
    }
  };

  /* Auto-resolve applied: server already re-ran the engine and returned `summary`,
     so refresh placements + violations without triggering a duplicate check. */
  const handleAutoResolveApplied = async (res) => {
    setShowAutoResolve(false);
    setLastUndo(res.undo?.length ? res.undo : null);
    if (res.summary) {
      dispatch(setCheckSummary({ projId: Number(id), summary: res.summary }));
    }
    await Promise.all([
      dispatch(fetchPlacementsAsync(Number(id))),
      dispatch(fetchViolations(Number(id))),
    ]);
    dispatch(setCheckedLayout({ projId: Number(id), key: layoutKeyRef.current, at: new Date().toISOString() }));
    const nextScore = res.summary?.score;
    const scoreText = nextScore != null ? ` — score ${nextScore}%` : '';
    toast.success(`Auto-resolve applied ${res.applied} change${res.applied === 1 ? '' : 's'}${scoreText}.`, { duration: 4000 });
  };

  const handleUndoAutoResolve = async () => {
    if (!lastUndo) return;
    setUndoing(true);
    try {
      const res = await complianceApi.undoAutoResolve(Number(id), lastUndo);
      setLastUndo(null);
      if (res?.summary) {
        dispatch(setCheckSummary({ projId: Number(id), summary: res.summary }));
      }
      await Promise.all([
        dispatch(fetchPlacementsAsync(Number(id))),
        dispatch(fetchViolations(Number(id))),
      ]);
      dispatch(setCheckedLayout({ projId: Number(id), key: layoutKeyRef.current, at: new Date().toISOString() }));
      toast.info('Auto-resolve reverted — the layout is back where it was.');
    } catch {
      toast.error('Could not undo the auto-resolve.');
    } finally {
      setUndoing(false);
    }
  };

  /* Commit the expected occupancy on blur/Enter rather than per keystroke —
     each change writes to the project and re-runs the whole rule engine. */
  const commitOccupancy = async () => {
    const next = parseInt(occupancyDraft, 10);
    if (!Number.isFinite(next) || next < 1) {
      setOccupancyDraft(project?.Proj_Occupancy != null ? String(project.Proj_Occupancy) : '');
      return;
    }
    if (next === project?.Proj_Occupancy) return;
    try {
      await dispatch(updateProjectAsync({
        projectId: Number(id),
        updates: { Proj_Occupancy: next },
      })).unwrap();
      await runCheck();
    } catch {
      toast.error('Could not update the expected occupancy.');
    }
  };

  /* ---- Blueprint geometry from project (doors/windows editable by mouse) ----
     Resolved the same way as the engine: project custom geometry first, the
     venue template second, the default room last. */
  const venueType = project?.Proj_VenueTypeID
    ? venueTypes.find((vt) => String(vt.VenuT_ID) === String(project.Proj_VenueTypeID))
    : null;
  const resolvedGeometry = resolveVenueGeometry(project, venueType);
  const bpWidth = resolvedGeometry.width;
  const bpHeight = resolvedGeometry.height;
  const [reviewStructure, setReviewStructure] = useState(null);
  useEffect(() => {
    if (!project) return undefined;
    let current = true;
    setReviewStructure(null);
    canvasApi.previewStructure(Number(id), resolvedGeometry)
      .then((compiled) => { if (current) setReviewStructure(compiled); })
      .catch(() => { if (current) setReviewStructure(null); });
    return () => { current = false; };
    // The source geometry changes with the project override or venue template.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, project?.Proj_CustomDimensions, venueType?.VenuT_StructuralData, bpWidth, bpHeight]);
  const reviewFaces = useMemo(() => reviewStructure?.floorplan ? roomFaces(reviewStructure.floorplan) : [], [reviewStructure]);
  const irregularBoundary = resolvedGeometry.boundary?.kind === 'polygon';
  const [bpDoors, setBpDoors] = useState(resolvedGeometry.doors);
  const [bpWindows, setBpWindows] = useState(resolvedGeometry.windows);
  const [selectedElement, setSelectedElement] = useState(null); // { kind: 'door'|'window', id }

  useEffect(() => {
    const resolved = resolveVenueGeometry(project, venueType);
    setBpDoors(resolved.doors);
    setBpWindows(resolved.windows);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.Proj_ID, project?.Proj_CustomDimensions, venueType?.VenuT_ID]);

  /* Move a door/window by mouse: live state updates while dragging,
     persist + re-validate only when the drag ends ({ final: true }).
     BlueprintVenue calls onMove({ kind, id }, position, { final }). */
  const moveBlueprintElement = async ({ kind, id: elId }, newPosition, opts = {}) => {
    const list = kind === 'door' ? bpDoors : bpWindows;
    const next = list.map((e) => (e.id === elId ? { ...e, position: newPosition } : e));
    if (kind === 'door') setBpDoors(next); else setBpWindows(next);
    if (!opts.final) return; // mid-drag: keep it snappy, state only
    invalidateReview();
    try {
      await dispatch(updateProjectAsync({
        projectId: Number(id),
        updates: {
          // Preserve template boundary and structure when a door is moved.
          Proj_CustomDimensions: {
            ...(project?.Proj_CustomDimensions || {}),
            width: bpWidth, height: bpHeight,
            doors: kind === 'door' ? next : bpDoors,
            windows: kind === 'window' ? next : bpWindows,
          },
        },
      })).unwrap();
      if (realtimeAuditor) scheduleRealtimeCheck();
    } catch {
      toast.error('Could not save the opening position.');
    }
  };

  const assetsById = useMemo(
    () => new Map(assets.map((item) => [String(item.Asset_ID), item])),
    [assets]
  );
  const placedAssets = placements[id] || [];
  const placementSize = (placement) => {
    const asset = assetsById.get(String(placement.AsstP_AssetID));
    return { w: placement.AsstP_Width || asset?.Asset_Dimensions?.width || 1,
      h: placement.AsstP_Height || asset?.Asset_Dimensions?.height || 1 };
  };

  /* Move a placed asset by mouse: reject wall/boundary or asset collisions, update, re-validate */
  const movePlacement = async (placementId, x, y) => {
    const original = placedAssets.find((placement) => String(placement.AsstP_ID) === String(placementId));
    if (!original) return false;
    const size = placementSize(original);
    const rot = original.AsstP_Rotation || 0;
    const activeGeometry = reviewStructure || resolvedGeometry;
    if (!fitsVenue({ x, y, w: size.w, h: size.h, rotation: rot }, activeGeometry)) {
      toast.warning('The asset overlaps a wall, fixed feature, or sits outside usable indoor space.');
      return false;
    }
    const candidate = { ...original, AsstP_X: x, AsstP_Y: y };
    if (hasAssetCollision(candidate, placedAssets, new Set([String(placementId)]), 1e-4, placementSize)) {
      toast.warning('That footprint overlaps another asset. Choose a clear position.');
      return false;
    }
    try {
      await dispatch(updatePlacementAsync({ projectId: Number(id), placementId, updates: { AsstP_X: x, AsstP_Y: y } })).unwrap();
      if (realtimeAuditor) scheduleRealtimeCheck();
      return true;
    } catch (err) {
      toast.error(err?.message || 'Could not move the asset. Check that it stays inside usable venue space.');
      return false;
    }
  };

  /* ---- Canvas fit (measure container, fit blueprint + dimension margins) ---- */
  const canvasContainerRef = useRef(null);
  const [canvasSize, setCanvasSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const measure = () => {
      if (canvasContainerRef.current) {
        const w = canvasContainerRef.current.clientWidth;
        const h = canvasContainerRef.current.clientHeight;
        setCanvasSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
      }
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    if (canvasContainerRef.current) observer?.observe(canvasContainerRef.current);
    window.addEventListener('resize', measure);
    return () => { observer?.disconnect(); window.removeEventListener('resize', measure); };
  }, []);

  const venueBounds = useMemo(
    () =>
      computeVenueBounds({
        floorplan: reviewStructure?.floorplan || resolvedGeometry.floorplan,
        boundary: resolvedGeometry.boundary,
        bpWidth,
        bpHeight,
        placedAssets,
        assets,
      }),
    [reviewStructure?.floorplan, resolvedGeometry.floorplan, resolvedGeometry.boundary, bpWidth, bpHeight, placedAssets, assets]
  );

  const totalW = venueBounds.width + 2.8;   // left + right dimension margins
  const totalH = venueBounds.height + 4.0;  // top swing + dimension margins + bottom dimension margins
  const availH = Math.max(canvasSize.h - 40, 1);
  const scale = Math.min(
    Math.max((canvasSize.w - 40) / totalW, 1),
    Math.max(availH / totalH, 1)
  );
  const offsetX = (canvasSize.w - totalW * scale) / 2 + (1.4 - venueBounds.minX) * scale;
  const offsetY = 20 + (availH - totalH * scale) / 2 + (2.0 - venueBounds.minY) * scale;

  /* ---- Load violations + placements on mount; skip re-checking when Redux
     already holds a verdict for this exact layoutKey (e.g. switching tabs). ---- */
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    const hydrateAndCheck = async () => {
      if (placements[id] === undefined) {
        try {
          await dispatch(fetchPlacementsAsync(Number(id))).unwrap();
        } catch {
          // Continue to check/fetch violations even if placement preload fails.
        }
        if (cancelled) return;
      }
      const hasFreshCheck =
        violations[id] !== undefined &&
        checkSummary[id] !== undefined &&
        checkedLayout?.[id]?.key === layoutKeyRef.current;
      if (hasFreshCheck) return;
      if (realtimeAuditor) runCheck();
      else if (violations[id] === undefined) dispatch(fetchViolations(Number(id)));
    };
    hydrateAndCheck();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  /* A check is a full engine run over the layout — seconds of server work plus
     a delete-and-reinsert of the stored verdict. Overlapping runs on one
     project are never useful: they double the wait and the second one races
     the first's writes. StrictMode's double effect invocation makes that the
     normal case on mount, so coalesce instead of trusting callers. */
  const checkInFlight = useRef(null);
  const runCheck = async () => {
    if (realtimeTimerRef.current) {
      clearTimeout(realtimeTimerRef.current);
      realtimeTimerRef.current = null;
    }
    if (checkInFlight.current) return checkInFlight.current;
    const requestedKey = layoutKeyRef.current;
    setChecking(true);
    try {
      const run = dispatch(runCheckAsync(Number(id))).unwrap();
      checkInFlight.current = run;
      const result = await run;
      if (layoutKeyRef.current === requestedKey) {
        dispatch(setCheckedLayout({ projId: Number(id), key: requestedKey, at: new Date().toISOString() }));
      }
      return result;
    } catch (err) {
      toast.error(isOfflineError(err) || err === OFFLINE_MESSAGE ? OFFLINE_MESSAGE : 'Compliance check failed — is the backend running?');
    } finally {
      checkInFlight.current = null;
      setChecking(false);
    }
  };

  /** Coalesce rapid layout drags into a single background audit run. */
  const scheduleRealtimeCheck = () => {
    if (realtimeTimerRef.current) clearTimeout(realtimeTimerRef.current);
    realtimeTimerRef.current = setTimeout(() => {
      realtimeTimerRef.current = null;
      runCheck();
    }, 650);
  };

  /* Validate Path Clearances — runs the clearance checks (exit width, aisle
     width, exit clearance zones) and highlights only those violations.
     A cached verdict is reused only when it was computed for this exact
     layout AND nothing has tried to change the layout since. Reusing it after
     a failed save would present pre-arrange clearances as the current ones. */
  const runClearanceValidation = async () => {
    if (focusMode === 'clearance') {
      setClearanceReview(null);
      setFocusMode(null);
      return;
    }
    setAnalysisStale(false);
    setEgressTrace(null);
    setTraceReview(null);
    const fresh = !analysisStale && lastCheckedKey === layoutKey && summary;
    try {
      if (!fresh) setChecking(true);
      const res = fresh
        ? { summary, violations: projectViolations }
        : await dispatch(runCheckAsync(Number(id))).unwrap();
      if (layoutKeyRef.current !== layoutKey) { setAnalysisStale(true); return; }
      const checkedAt = fresh ? lastCheckedAt : new Date().toISOString();
      if (!fresh && layoutKeyRef.current === layoutKey) {
        dispatch(setCheckedLayout({ projId: Number(id), key: layoutKey, at: checkedAt }));
      }
      setClearanceReview({ ...summarizeClearanceResult(res.violations, res.summary, fireCodeRules), checkedAt });
      setFocusMode('clearance');
    } catch (err) {
      // Leaving the button looking untouched hides that the last validation
      // produced nothing; say so until the next attempt.
      setAnalysisStale(true);
      toast.error(isOfflineError(err) || err === OFFLINE_MESSAGE ? OFFLINE_MESSAGE : 'Validation failed — is the backend running?');
    } finally {
      setChecking(false);
    }
  };

  /* Trace Egress Travel Distance — draws the path from the farthest point to
     its nearest exit, with the measured distance (fr5). */
  const runEgressTrace = async () => {
    if (traceReview) { setEgressTrace(null); setTraceReview(null); return; }
    setAnalysisStale(false);
    setFocusMode(null);
    setClearanceReview(null);
    try {
      const fresh = lastCheckedKey === layoutKey && summary;
      if (!fresh) setChecking(true);
      const res = fresh
        ? { summary }
        : await dispatch(runCheckAsync(Number(id))).unwrap();
      if (layoutKeyRef.current !== layoutKey) { setAnalysisStale(true); return; }
      const checkedAt = fresh ? lastCheckedAt : new Date().toISOString();
      if (!fresh && layoutKeyRef.current === layoutKey) {
        dispatch(setCheckedLayout({ projId: Number(id), key: layoutKey, at: checkedAt }));
      }
      const review = describeEgressResult(res.summary);
      setTraceReview({ ...review, checkedAt });
      setEgressTrace(review.trace);
    } catch (err) {
      toast.error(isOfflineError(err) || err === OFFLINE_MESSAGE ? OFFLINE_MESSAGE : 'Trace failed — is the backend running?');
    } finally {
      setChecking(false);
    }
  };

  const handleResolve = async (violationId) => {
    try {
      await dispatch(resolveViolationAsync(violationId)).unwrap();
      setOpenPin(null);
      invalidateReview();
    } catch (err) {
      toast.error(isOfflineError(err) || err === OFFLINE_MESSAGE ? OFFLINE_MESSAGE : 'Could not resolve violation.');
    }
  };

  const [exporting, setExporting] = useState(false);
  const handleExportAudit = async () => {
    setExporting(true);
    try {
      // Generates a frozen Compliance Audit snapshot (the server re-runs the
      // engine, so it describes the layout as it stands right now), records it
      // in the project's generated-reports history, and downloads it. Later
      // edits never change the stored snapshot.
      const report = await reportsApi.generate(Number(id), {
        Rprt_Type: 'Compliance Audit',
        Rprt_Format: 'PDF',
      });
      await reportsApi.download(report.Rprt_ID, `Preliminary-RA9514-Report-${id}.pdf`);
      toast.success('Preliminary RA 9514 report downloaded.');
    } catch (err) {
      toast.error(isOfflineError(err) || err === OFFLINE_MESSAGE ? OFFLINE_MESSAGE : (err?.message || 'Could not generate the audit.'));
    } finally {
      setExporting(false);
    }
  };

  if (!project) return <div className="text-center py-12"><p className="text-venflo-text-soft">Project not found.</p></div>;

  /* ---- Derived metrics ---- */
  const selectedPlacement = placedAssets.find((p) => String(p.AsstP_ID) === String(selectedAssetId));
  const selectedAsset = selectedPlacement ? assets.find((a) => String(a.Asset_ID) === String(selectedPlacement.AsstP_AssetID)) : null;
  const stackedAssets = selectedPlacement
    ? placedAssets.filter((placement) => placement === selectedPlacement || placementsOverlap(selectedPlacement, placement, 1e-4, placementSize))
    : [];
  const drawingOrder = [...placedAssets].sort((a, b) => Number(String(a.AsstP_ID) === String(selectedAssetId)) - Number(String(b.AsstP_ID) === String(selectedAssetId)));

  const incomplete = !summary || summary.assessment_complete === false;
  const score = incomplete ? 0 : summary?.score ?? 100;
  const occupantLoad = summary?.occupant_load ?? project.Proj_Occupancy ?? 0;
  const activeViolations = projectViolations.filter((v) => !v.CmpV_Resolved);
  const criticalCount = activeViolations.filter((v) => v.CmpV_Severity === 'critical').length;
  const warningCount = activeViolations.filter((v) => v.CmpV_Severity === 'warning').length;
  const hasSummaryChecks = Array.isArray(summary?.checks);
  const passedChecks = hasSummaryChecks
    ? summary.checks.filter((c) => c.status === 'pass').length
    : summary?.passed ?? null;
  const totalChecks = hasSummaryChecks ? summary.checks.length : summary?.total ?? null;
  const summaryTotal = criticalCount + warningCount + (passedChecks ?? 0);
  const clearanceIds = clearanceRuleIds(fireCodeRules);
  const traceColor = traceReview?.check?.status === 'fail' ? '#D33B3B'
    : traceReview?.check?.status === 'warn' ? '#9A6B00' : '#1E8E5A';

  const radius = 22, circumference = 2 * Math.PI * radius;
  const offset = circumference - (score / 100) * circumference;

  const ruleFor = (v) => fireCodeRules.find((r) => String(r.Frcode_ID) === String(v.CmpV_FrcodeID));

  return (
    <div>
      {/* ===== PAGE HEADER ===== */}
      <div className="mb-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-[3px]">
            <div className="text-[11px] text-venflo-text-soft font-semibold">
              Project List / <b className="text-venflo-blue">{project.Proj_Name}</b>
            </div>
            <h1 className="text-[24px] font-bold tracking-tight text-venflo-text">Violation Check</h1>
            <p className="text-[12px] text-venflo-text-soft">Review the plan, configure occupancy inputs, and run compliance checks.</p>
          </div>
          <TourButton steps={VIOLATION_TOUR_STEPS} />
        </div>
      </div>

      {/* ===== DISABLED BUILT-IN RULES DISCLOSURE ===== */}
      {summary?.disabled_rules?.length > 0 && (
        <div
          role="status"
          className="mb-3.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-[12px] leading-relaxed text-amber-950"
        >
          <b>Partial ruleset notice:</b> {summary.disabled_rules.length} built-in RA 9514{' '}
          {summary.disabled_rules.length === 1 ? 'rule is' : 'rules are'} currently archived by an administrator and not
          evaluated ({summary.disabled_rules.map((r) => r.title || r.metric).join(', ')}).
        </div>
      )}

      {/* ===== SETTINGS & ACTIONS BAR ===== */}
      <div className="mb-3.5 rounded-xl border border-venflo-border bg-white p-4 space-y-3.5" data-tour="compliance-inputs">
        {/* Top row: Occupancy parameters + Safety Compliance Score */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex flex-wrap items-start gap-4 sm:gap-5 min-w-0 flex-1">
            <div className="flex flex-col gap-1.5 min-w-[230px] flex-1 sm:flex-initial" data-tour="compliance-class">
              <label className="text-[10.5px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase">Occupancy Classification</label>
              <div className="flex items-center gap-2">
                <select
                  value={occClass}
                  disabled={!occClasses.length || checking}
                  onChange={(e) => changeOccupancyClass(e.target.value)}
                  title={
                    project && !occClass
                      ? 'Occupancy classification is not set — select an occupancy classification to complete the safety compliance assessment.'
                      : project?.Proj_OccupancyClassConfirmed === false && Boolean(occClass)
                        ? 'Inherited default requires confirmation — select or confirm the occupancy classification.'
                        : undefined
                  }
                  className={`border rounded-lg px-3 py-2 text-[12.5px] w-full sm:min-w-[250px] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-venflo-blue transition-colors ${
                    project && (!occClass || project?.Proj_OccupancyClassConfirmed === false)
                      ? 'border-amber-400 bg-amber-50 text-amber-950 font-semibold ring-2 ring-amber-300/60'
                      : 'border-venflo-border text-venflo-text bg-white'
                  }`}
                >
                  {(!occClass || occClass === '') && (
                    <option value="" disabled>
                      Not assessed—select an occupancy classification
                    </option>
                  )}
                  {occClasses.length
                    ? occClasses
                      .filter((c) => OCCUPANCY_OPTION_LABELS[c.code])
                      .map((c) => <option key={c.code} value={c.code}>{OCCUPANCY_OPTION_LABELS[c.code]}</option>)
                    : <option value={occClass}>Loading classifications…</option>}
                </select>
                {occClass && summary?.load_factor != null && (
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      onClick={() => setOccupantHelpOpen((open) => !open)}
                      aria-expanded={occupantHelpOpen}
                      aria-label="How occupant load is calculated"
                      title="How occupant load is calculated"
                      className={`h-7 w-7 rounded-full border text-xs font-bold flex items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-venflo-blue ${
                        occupantHelpOpen
                          ? 'border-venflo-blue bg-venflo-navy-tint text-venflo-blue'
                          : 'border-venflo-border bg-white text-venflo-text-soft hover:bg-[#F7F8FC] hover:text-venflo-text'
                      }`}
                    >
                      ?
                    </button>
                    {occupantHelpOpen && (
                      <div
                        role="note"
                        aria-label="How occupant load is calculated"
                        className="absolute left-0 sm:left-auto sm:right-0 top-full mt-2 z-40 w-[min(340px,85vw)] rounded-xl border border-venflo-border bg-white p-3 text-[11.5px] leading-relaxed text-venflo-text shadow-[0_14px_36px_rgba(24,42,84,0.14)] space-y-1"
                      >
                        <div>{summary.load_factor} sqm/person{summary.max_occupant_load != null && <> · max {summary.max_occupant_load} persons</>}</div>
                        <div className="font-semibold text-venflo-text">Net usable area ÷ selected m²/person = calculated occupant load</div>
                        <div>{summary.floor_area ?? '—'} m² ÷ {summary.load_factor} m²/person{summary.max_occupant_load != null ? ` = max ${summary.max_occupant_load} persons` : ''}</div>
                        <div className="text-venflo-text-soft">This is an area-based calculation under RA 9514, not the number of physical seats provided by tables and chairs.</div>
                      </div>
                    )}
                  </div>
                )}
              </div>
              {project?.Proj_OccupancyClassConfirmed === false && Boolean(occClass) && (
                <div className="flex items-center gap-2 text-[10.5px] font-semibold text-amber-800">
                  <span>Inherited default requires confirmation.</span>
                  <button
                    type="button"
                    onClick={confirmOccupancyClass}
                    disabled={checking}
                    className="underline hover:text-amber-950 disabled:opacity-60"
                  >
                    Confirm Occupancy Classification
                  </button>
                </div>
              )}
              {project && !occClass && (
                <div className="text-[10.5px] font-semibold text-amber-800">
                  Select an occupancy classification to complete the assessment.
                </div>
              )}
            </div>

            <div className="flex flex-col gap-1.5" data-tour="compliance-occupancy">
              <label className="text-[10.5px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase">Expected Occupancy</label>
              <input
                type="number" min="1" step="10"
                value={occupancyDraft}
                disabled={checking}
                onChange={(e) => setOccupancyDraft(e.target.value)}
                onBlur={commitOccupancy}
                onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                placeholder="—"
                className={`border rounded-lg px-3 py-2 text-[12.5px] bg-white w-[130px] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-venflo-blue ${
                  summary?.max_occupant_load != null && occupantLoad > summary.max_occupant_load
                    ? 'border-venflo-red text-venflo-red font-bold'
                    : 'border-venflo-border text-venflo-text'
                }`}
              />
              {summary?.max_occupant_load != null && occupantLoad > summary.max_occupant_load && (
                <div className="text-[10.5px] font-semibold text-venflo-red">
                  {occupantLoad - summary.max_occupant_load} over the code maximum
                </div>
              )}
            </div>
          </div>

          {/* 3-section table-style bar: Save Version | Export PDF | Safety Compliance Score */}
          <div className="flex items-stretch rounded-xl border border-venflo-border bg-venflo-bg/60 overflow-hidden divide-x divide-venflo-border lg:shrink-0" data-tour="compliance-actions">
            <button
              type="button"
              onClick={() => setShowSaveVersion(true)}
              aria-label="Save Version"
              data-tour="compliance-save"
              title="Save version to history"
              className="px-3.5 flex items-center justify-center bg-white/60 text-venflo-text hover:bg-white transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-venflo-blue"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M19 21l-7-5-7 5V5a2 2 0 012-2h10a2 2 0 012 2v16z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </button>

            <button
              type="button"
              onClick={handleExportAudit}
              disabled={exporting || isFree}
              data-tour="compliance-export"
              aria-label="Export preliminary RA 9514 report (PDF)"
              title={isFree ? 'Premium feature — upgrade in Account Settings' : exporting ? 'Generating…' : 'Export preliminary RA 9514 report (PDF)'}
              className="px-3.5 flex items-center justify-center bg-white/60 text-venflo-text hover:bg-white transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-venflo-blue"
            >
              {exporting ? (
                <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
                  <path className="opacity-90" fill="currentColor" d="M4 12a8 8 0 018-8v3a5 5 0 00-5 5H4z" />
                </svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              )}
            </button>

            <div className="flex items-center gap-3 px-3.5 py-2.5" aria-busy={checking}>
              <div className="relative w-[48px] h-[48px] shrink-0">
                {checking ? (
                  <svg width="48" height="48" viewBox="0 0 52 52" className="animate-spin" aria-hidden="true">
                    <circle cx="26" cy="26" r="22" stroke="#E2E5EE" strokeWidth="5" fill="none" />
                    <circle cx="26" cy="26" r="22" stroke="#1A2B6D" strokeWidth="5" fill="none" strokeLinecap="round"
                      strokeDasharray={`${circumference * 0.35} ${circumference}`} />
                  </svg>
                ) : (
                  <svg width="48" height="48" viewBox="0 0 52 52" className="-rotate-90">
                    <circle cx="26" cy="26" r="22" stroke="#E2E5EE" strokeWidth="5" fill="none" />
                    <circle cx="26" cy="26" r="22" stroke={score >= 70 ? '#1E8E5A' : score >= 40 ? '#E0A82E' : '#D33B3B'}
                      strokeWidth="5" fill="none" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={offset} />
                  </svg>
                )}
                <div className="absolute inset-0 flex items-center justify-center text-[11.5px] font-bold text-venflo-blue">
                  {incomplete ? '—' : `${score}%`}
                </div>
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase">Safety Compliance Score</span>
                  {checking && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-venflo-navy-tint px-1.5 py-0.5 text-[9.5px] font-semibold text-venflo-blue">
                      <span className="h-1.5 w-1.5 rounded-full bg-venflo-blue animate-pulse" aria-hidden="true" />
                      Updating…
                    </span>
                  )}
                </div>
                <div className="text-[12.5px] font-bold text-venflo-text">
                  {incomplete ? 'Assessment incomplete' : `${score}% — Overall layout & space compliance`}
                </div>
                {summary?.space_syntax && (
                  <div className="mt-1 flex flex-wrap items-center gap-1.5" data-testid="space-syntax-pills">
                    <span
                      title="Space Syntax Isovist: percentage of walkable floor space with an unobstructed line of sight to an exit door."
                      className="inline-flex items-center gap-1 rounded-full bg-[#F4F6FB] border border-venflo-border px-2 py-0.5 text-[10px] font-semibold text-venflo-text-soft"
                    >
                      Exit sightline <strong className="text-venflo-text">{summary.space_syntax.exit_visibility_pct}%</strong>
                    </span>
                    <span
                      title="Space Syntax Integration: topological connectivity of walkable space relative to exits (higher = fewer hidden dead-end pockets)."
                      className="inline-flex items-center gap-1 rounded-full bg-[#F4F6FB] border border-venflo-border px-2 py-0.5 text-[10px] font-semibold text-venflo-text-soft"
                    >
                      Integration <strong className="text-venflo-text">{Math.round((summary.space_syntax.mean_integration ?? 0) * 100)}%</strong>
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Bottom action bar: Inspection tools + Auditor toggle + Primary check/actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-venflo-border pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={runClearanceValidation} disabled={checking} data-tour="compliance-clearances"
              title="Highlights tight aisles, blocked doorways, and exit clearances on the plan."
              className={`bg-white border rounded-lg px-3 py-2 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60 transition-colors focus-visible:outline-2 focus-visible:outline-venflo-blue ${
                focusMode === 'clearance'
                  ? 'border-venflo-blue text-venflo-blue bg-venflo-navy-tint'
                  : 'border-venflo-border text-venflo-text hover:bg-[#F7F8FC]'
              }`}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M4 12h6l2-4 4 8 2-4h4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
              {checking ? 'Checking…' : 'Validate Path Clearances'}
            </button>
            <button onClick={runEgressTrace} disabled={checking} data-tour="compliance-egress"
              title="Draws the walking path from the farthest spot in the room to the nearest exit."
              className={`bg-white border rounded-lg px-3 py-2 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60 transition-colors focus-visible:outline-2 focus-visible:outline-venflo-blue ${
                traceReview
                  ? 'border-venflo-red text-venflo-red bg-venflo-red-tint'
                  : 'border-venflo-border text-venflo-text hover:bg-[#F7F8FC]'
              }`}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M4 20L14 4M14 4h6v6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
              {traceReview ? 'Hide Egress Trace' : 'Trace Egress Travel Distance'}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setToolsHelpOpen((open) => !open)}
                aria-expanded={toolsHelpOpen}
                aria-label="What do these inspection tools do?"
                title="What do these inspection tools do?"
                className={`h-7 w-7 rounded-full border text-xs font-bold flex items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-venflo-blue ${
                  toolsHelpOpen
                    ? 'border-venflo-blue bg-venflo-navy-tint text-venflo-blue'
                    : 'border-venflo-border bg-white text-venflo-text-soft hover:bg-[#F7F8FC] hover:text-venflo-text'
                }`}
              >
                ?
              </button>
              {toolsHelpOpen && (
                <div
                  role="note"
                  aria-label="Inspection tools guide"
                  className="absolute left-0 top-full mt-2 z-40 w-[min(320px,85vw)] rounded-xl border border-venflo-border bg-white p-3 text-[11.5px] leading-relaxed text-venflo-text shadow-[0_14px_36px_rgba(24,42,84,0.14)] space-y-2"
                >
                  <div>
                    <div className="font-bold text-venflo-text">Validate Path Clearances</div>
                    <div className="text-venflo-text-soft">Highlights walkways or doorways that are too narrow or blocked.</div>
                  </div>
                  <div>
                    <div className="font-bold text-venflo-text">Trace Egress Travel Distance</div>
                    <div className="text-venflo-text-soft">Shows the walking path from the farthest spot in the room to the nearest exit.</div>
                  </div>
                </div>
              )}
            </div>

            <div className="hidden sm:block h-5 w-px bg-venflo-border mx-1" aria-hidden="true" />

            <label className="flex items-center gap-2 rounded-lg border border-venflo-border bg-venflo-bg/50 px-2.5 py-1.5 cursor-pointer select-none" data-tour="compliance-auditor">
              <span className="relative w-[34px] h-[19px] flex-shrink-0">
                <input
                  type="checkbox"
                  checked={realtimeAuditor}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setRealtimeAuditor(next);
                    dispatch(updatePreferencesAsync({ realTimeAuditor: next }));
                    if (next && checkStale) runCheck();
                    if (!next && realtimeTimerRef.current) {
                      clearTimeout(realtimeTimerRef.current);
                      realtimeTimerRef.current = null;
                    }
                  }}
                  className="sr-only"
                />
                <span className={`absolute inset-0 rounded-[20px] transition-colors ${realtimeAuditor ? 'bg-venflo-green' : 'bg-[#CBD0DE]'}`}>
                  <span className={`absolute w-[13px] h-[13px] bg-white rounded-full top-[3px] transition-transform ${realtimeAuditor ? 'left-[18px]' : 'left-[3px]'}`} />
                </span>
              </span>
              <span className="text-[11.5px] font-semibold text-venflo-text" title="Live feedback while editing the layout">Real-Time Auditor</span>
              {realtimeAuditor && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    checking ? 'bg-venflo-navy-tint text-venflo-blue' : 'bg-venflo-green-tint text-venflo-green'
                  }`}
                  title={lastCheckedAt ? `Last checked ${formatDateTime(lastCheckedAt, dtPrefs)}` : undefined}
                >
                  {checking ? 'Checking…' : 'Live'}
                </span>
              )}
            </label>

            {lastUndo ? (
              <button
                type="button"
                onClick={handleUndoAutoResolve}
                disabled={undoing}
                className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60 transition-colors focus-visible:outline-2 focus-visible:outline-venflo-blue"
              >
                {undoing ? 'Reverting…' : 'Undo Auto-Resolve'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowAutoResolve(true)}
                disabled={checking || isFree}
                data-tour="compliance-autoresolve"
                title={isFree ? 'Premium feature — upgrade in Account Settings' : 'Automatically resolve layout violations'}
                className="rounded-lg border border-venflo-border bg-white px-3 py-2 text-xs font-semibold text-venflo-text hover:bg-[#F7F8FC] disabled:opacity-60 transition-colors focus-visible:outline-2 focus-visible:outline-venflo-blue"
              >
                {isFree ? '🔒 ' : ''}Auto-Resolve
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button type="button" onClick={runCheck} disabled={checking} data-tour="compliance-run"
              className={`rounded-lg px-4 py-2 text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue ${
                realtimeAuditor
                  ? 'border border-venflo-border bg-white text-venflo-text hover:bg-venflo-bg'
                  : 'bg-venflo-blue text-white hover:bg-venflo-blue-light'
              }`}>
              {checking && (
                <svg className="h-3.5 w-3.5 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
                  <path className="opacity-90" fill="currentColor" d="M4 12a8 8 0 018-8v3a5 5 0 00-5 5H4z" />
                </svg>
              )}
              <span>{checking ? 'Checking…' : realtimeAuditor ? 'Re-run check' : 'Run check'}</span>
              {!realtimeAuditor && checkStale && (
                <span className="rounded-full bg-amber-300 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-950">Outdated</span>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* The plan and current findings are the primary review surface. */}
      <div className="flex flex-col xl:flex-row gap-4 items-stretch">
        {/* Plan — the main review surface. */}
        <div className="w-full min-w-0 flex-1 flex flex-col gap-2.5">
          {(clearanceReview || traceReview) && (() => {
            const isClear = clearanceReview
              ? clearanceReview.status === 'clear'
              : Boolean(traceReview?.trace && traceReview.check?.status !== 'fail' && !traceReview.unreachableArea && traceReview.check?.status !== 'warn');
            const isCritical = clearanceReview
              ? clearanceReview.critical > 0
              : Boolean(!traceReview?.trace || traceReview.check?.status === 'fail' || traceReview.unreachableArea > 0);
            const toneClass = isClear
              ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
              : isCritical
                ? 'border-red-300 bg-red-50 text-red-950'
                : 'border-amber-300 bg-amber-50 text-amber-950';
            const dotClass = isClear ? 'bg-venflo-green' : isCritical ? 'bg-venflo-red' : 'bg-amber-500';

            const issueCount = clearanceReview ? clearanceReview.critical + clearanceReview.warnings : 0;
            const summaryText = clearanceReview
              ? (clearanceReview.status === 'clear'
                  ? 'Path clearances: All walkways & doorways are clear'
                  : issueCount > 0
                    ? `Path clearances: ${issueCount} narrow or blocked ${issueCount === 1 ? 'spot' : 'spots'} highlighted — click a pin on the plan`
                    : `Path clearances: ${clearanceReview.needsVerification} ${clearanceReview.needsVerification === 1 ? 'check needs' : 'checks need'} review`)
              : (traceReview.trace
                  ? (traceReview.check?.status === 'fail'
                      ? `Exit walk: ~${traceReview.trace.distance} m (over ${traceReview.trace.max_allowed} m limit)`
                      : `Exit walk: ~${traceReview.trace.distance} m (within ${traceReview.trace.max_allowed} m limit) · Farthest spot → Nearest exit`)
                    + `${traceReview.unreachableArea > 0 ? ` · ${traceReview.unreachableArea} m² blocked` : ''}`
                  : traceReview.reason === 'no_exits'
                    ? 'Exit walk: No exit doors marked on plan'
                    : traceReview.reason === 'unreachable'
                      ? 'Exit walk: Blocked — no clear path to an exit'
                      : 'Exit walk: Could not trace a route');

            return (
              <div
                key={clearanceReview ? `clr-${clearanceReview.checkedAt}` : `trc-${traceReview.checkedAt}`}
                role="status"
                aria-label={clearanceReview ? 'Path clearance review' : 'Egress travel review'}
                style={{ animation: 'venfloHudDrop 260ms cubic-bezier(0.16, 1, 0.3, 1)' }}
                className={`flex items-center justify-between gap-2.5 rounded-xl border px-4 py-2 text-[12px] font-bold shadow-xs ${toneClass}`}
              >
                <style>{`@keyframes venfloHudDrop { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: translateY(0); } }`}</style>
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
                    <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${dotClass}`} />
                    <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${dotClass}`} />
                  </span>
                  <span className="truncate">{summaryText}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (clearanceReview) { setClearanceReview(null); setFocusMode(null); }
                    else { setTraceReview(null); setEgressTrace(null); }
                  }}
                  aria-label={clearanceReview ? 'Close path clearance review' : 'Close egress travel review'}
                  className="shrink-0 rounded-full px-1.5 py-0.5 text-[12px] font-bold opacity-70 hover:opacity-100 hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-venflo-blue"
                >
                  ×
                </button>
              </div>
            );
          })()}
        <div
          ref={canvasContainerRef}
          aria-busy={checking}
          data-tour="compliance-canvas"
          className={`w-full min-w-0 flex-1 border rounded-xl relative overflow-hidden transition-colors ${
            checking ? 'border-venflo-blue/60 bg-venflo-navy-tint/30' : 'border-venflo-border bg-white'
          }`}
          style={{ minHeight: 'min(620px, 68vh)' }}
        >
          {checking && (
            <div
              data-testid="floorplan-checking-overlay"
              className="absolute inset-0 z-30 pointer-events-none flex items-center justify-center bg-venflo-blue/10 backdrop-blur-[1px]"
            >
              <style>{`@keyframes venfloScan { 0% { transform: translateY(-100%); } 100% { transform: translateY(200%); } }`}</style>
              <div
                aria-hidden="true"
                style={{ animation: 'venfloScan 1.6s ease-in-out infinite' }}
                className="absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-transparent via-venflo-blue/15 to-transparent"
              />
              <div className="relative flex items-center gap-2.5 rounded-full border border-venflo-blue/30 bg-white/95 px-4 py-2 text-xs font-bold text-venflo-blue shadow-[0_8px_24px_rgba(26,43,109,0.16)]">
                <svg className="h-4 w-4 animate-spin text-venflo-blue" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
                  <path className="opacity-90" fill="currentColor" d="M4 12a8 8 0 018-8v3a5 5 0 00-5 5H4z" />
                </svg>
                <span>Analyzing floor plan…</span>
              </div>
            </div>
          )}

          {canvasSize.w > 0 && (
            <Stage width={canvasSize.w} height={canvasSize.h}
              onClick={(e) => { if (e.target === e.target.getStage()) { setSelectedAssetId(null); setSelectedElement(null); } }}
              onTap={(e) => { if (e.target === e.target.getStage()) { setSelectedAssetId(null); setSelectedElement(null); } }}>
              <Layer>
                <Group x={offsetX} y={offsetY}>
                  {reviewStructure?.floorplan && resolvedGeometry.floorplan ? (
                    <Group scaleX={scale / CANVAS_SCALE} scaleY={scale / CANVAS_SCALE}>
                      <VenueStructureScene graph={reviewStructure.floorplan} compiled={reviewStructure}
                        draft={{ width: reviewStructure.width, height: reviewStructure.height, floorplan: reviewStructure.floorplan }}
                        tool="select" editable={false} handActive labels dimensions zoom={100} />
                    </Group>
                  ) : <>
                  <BlueprintVenue
                    width={bpWidth} height={bpHeight}
                    doors={bpDoors} windows={bpWindows}
                    columns={resolvedGeometry.columns}
                    partitions={resolvedGeometry.partitions}
                    boundary={resolvedGeometry.boundary}
                    scale={scale}
                    dimensions={!reviewStructure}
                    interactive={!irregularBoundary}
                    selected={selectedElement}
                    onSelect={setSelectedElement}
                    onMove={moveBlueprintElement}
                  />
                  {reviewStructure?.floorplan && <Group scaleX={scale / CANVAS_SCALE} scaleY={scale / CANVAS_SCALE}>
                    <Measurements graph={reviewStructure.floorplan} faces={reviewFaces} selection={null} zoom={100} />
                  </Group>}
                  </>}
                  {/* Placed assets — draggable by mouse, clickable for properties */}
                  {drawingOrder.map((p) => {
                    const asset = assets.find((a) => String(a.Asset_ID) === String(p.AsstP_AssetID));
                    if (!asset) return null;
                    const w = (p.AsstP_Width || asset.Asset_Dimensions?.width || 1) * scale;
                    const h = (p.AsstP_Height || asset.Asset_Dimensions?.height || 1) * scale;
                    const isSel = String(selectedAssetId) === String(p.AsstP_ID);
                    return (
                      <Group key={p.AsstP_ID} name={`review-placement-${p.AsstP_ID}`} x={p.AsstP_X * scale} y={p.AsstP_Y * scale} draggable
                        onDragStart={invalidateReview}
                        onClick={(e) => { e.cancelBubble = true; setSelectedAssetId(p.AsstP_ID); }}
                        onTap={(e) => { e.cancelBubble = true; setSelectedAssetId(p.AsstP_ID); }}
                        onDragMove={(e) => {
                          setDragMeasure({
                            id: p.AsstP_ID,
                            x: e.target.x() / scale,
                            y: e.target.y() / scale,
                            w: (p.AsstP_Width || asset.Asset_Dimensions?.width || 1),
                            h: (p.AsstP_Height || asset.Asset_Dimensions?.height || 1),
                            rotation: p.AsstP_Rotation || 0,
                          });
                        }}
                        onDragEnd={(e) => {
                          setDragMeasure(null);
                          const snap = (v) => Math.round(v / scale * 2) / 2; // 0.5m grid
                          const node = e.target;
                          setSelectedAssetId(p.AsstP_ID);
                          movePlacement(p.AsstP_ID, snap(node.x()), snap(node.y())).then((saved) => {
                            if (!saved) node.position({ x: p.AsstP_X * scale, y: p.AsstP_Y * scale });
                          });
                        }}>
                        {/* Rotation turns the asset about its own centre — the
                            same shape the rule engine now measures. */}
                        <AssetFootprint asset={asset} width={w} height={h} config={p.AsstP_Config ?? null} selected={isSel}
                          rotation={p.AsstP_Rotation || 0} showLabel={false} />
                      </Group>
                    );
                  })}
                  {/* Live drag measurement overlay */}
                  {dragMeasure && (
                    <DragMeasureOverlay
                      asset={dragMeasure}
                      width={bpWidth}
                      height={bpHeight}
                      placements={(placements[id] || []).map((pl) => ({
                        id: pl.AsstP_ID,
                        x: pl.AsstP_X,
                        y: pl.AsstP_Y,
                        w: pl.AsstP_Width || (assets.find((a) => String(a.Asset_ID) === String(pl.AsstP_AssetID))?.Asset_Dimensions?.width) || 1,
                        h: pl.AsstP_Height || (assets.find((a) => String(a.Asset_ID) === String(pl.AsstP_AssetID))?.Asset_Dimensions?.height) || 1,
                        rotation: pl.AsstP_Rotation || 0,
                      }))}
                      scale={scale}
                    />
                  )}
                  {/* Egress travel-distance trace overlay */}
                  {egressTrace && (
                    <Group listening={false}>
                      {/* The engine returns the walkable route around placed
                          assets, so draw every vertex of it. `path` is absent
                          only for a run from an older backend. */}
                      <Line
                        points={(egressTrace.path?.length
                          ? egressTrace.path
                          : [egressTrace.from, egressTrace.to]
                        ).flatMap(([px, py]) => [px * scale, py * scale])}
                        stroke={traceColor} strokeWidth={2} dash={[6, 4]}
                        lineJoin="round" lineCap="round"
                      />
                      <Circle x={egressTrace.from[0] * scale} y={egressTrace.from[1] * scale} radius={5} fill="white" stroke={traceColor} strokeWidth={2} />
                      <Rect x={egressTrace.to[0] * scale - 5} y={egressTrace.to[1] * scale - 5} width={10} height={10} fill={traceColor} stroke="white" strokeWidth={1.5} />
                      {/* Label rides the middle of the actual route, not the
                          midpoint of a straight line that isn't drawn. */}
                      <Group x={(egressTrace.path?.length
                        ? egressTrace.path[Math.floor(egressTrace.path.length / 2)][0]
                        : (egressTrace.from[0] + egressTrace.to[0]) / 2) * scale - 30}
                        y={(egressTrace.path?.length
                          ? egressTrace.path[Math.floor(egressTrace.path.length / 2)][1]
                          : (egressTrace.from[1] + egressTrace.to[1]) / 2) * scale - 8}>
                        <Rect width={60} height={16} fill="white" opacity={0.9} cornerRadius={3} />
                        <Text width={60} height={16} align="center" verticalAlign="middle"
                          text={`${egressTrace.distance}m`} fontSize={9} fill={traceColor} fontStyle="bold" />
                      </Group>
                      {egressTrace.route_width?.narrowest_at && egressTrace.route_width.width_status === 'review' && (
                        <Group x={egressTrace.route_width.narrowest_at[0] * scale} y={egressTrace.route_width.narrowest_at[1] * scale}>
                          <Circle radius={6} fill="#E0A82E" stroke="white" strokeWidth={2} />
                          <Text x={9} y={-9} text={`${egressTrace.route_width.min_width_m}m pinch`} fontSize={10} fill="#9A6B00" fontStyle="bold" />
                        </Group>
                      )}
                    </Group>
                  )}
                  {traceReview?.unreachableAt && (
                    <Group listening={false} x={traceReview.unreachableAt[0] * scale} y={traceReview.unreachableAt[1] * scale}>
                      <Circle radius={8} fill="#D33B3B" opacity={0.35} />
                      <Circle radius={3} fill="#D33B3B" />
                      <Text x={10} y={-8} text="Unreachable area" fontSize={10} fill="#D33B3B" fontStyle="bold" />
                    </Group>
                  )}
                </Group>
              </Layer>
            </Stage>
          )}

          {/* Violation pins (HTML overlay, meter coords → px) */}
          {activeViolations.map((v) => {
            const isClearanceRule = clearanceIds.has(String(v.CmpV_FrcodeID));
            const dimmed = focusMode === 'clearance' && !isClearanceRule;
            const pinX = offsetX + v.CmpV_X * scale;
            const pinY = offsetY + v.CmpV_Y * scale;
            const popLeft = canvasSize.w > 0
              ? Math.max(12 - pinX, Math.min(-100, canvasSize.w - 248 - pinX))
              : -100;
            const placeAbove = canvasSize.h > 0 && pinY > canvasSize.h * 0.55;
            return v.CmpV_X != null && v.CmpV_Y != null && (
              <div key={v.CmpV_ID} data-violation-pin className={`absolute transition-opacity ${openPin === v.CmpV_ID ? 'z-40' : 'z-30'} ${dimmed ? 'opacity-25' : ''}`} style={{ left: pinX, top: pinY }}>
                <button type="button" className="block w-[26px] h-[26px] -ml-[13px] -mt-[26px] cursor-pointer"
                  aria-label={openPin === v.CmpV_ID ? 'Hide violation details' : 'Show violation details'}
                  aria-expanded={openPin === v.CmpV_ID}
                  onClick={() => setOpenPin((current) => current === v.CmpV_ID ? null : v.CmpV_ID)}>
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
                    <path d="M12 2C8 2 5 5.2 5 9.2 5 14.5 12 22 12 22s7-7.5 7-12.8C19 5.2 16 2 12 2z" fill={v.CmpV_Severity === 'critical' ? '#D33B3B' : '#E0A82E'} />
                    <path d="M9.3 9.3l5.4 5.4M14.7 9.3l-5.4 5.4" stroke="white" strokeWidth="1.6" strokeLinecap="round" />
                  </svg>
                </button>
                {openPin === v.CmpV_ID && (
                  <div
                    role="region"
                    aria-label="Violation details"
                    className="absolute w-[236px] bg-white border border-venflo-border rounded-lg shadow-[0_12px_28px_rgba(10,15,40,0.18)] p-3 z-10"
                    style={{ left: popLeft, ...(placeAbove ? { bottom: 32 } : { top: 8 }) }}
                  >
                    <div className="mb-[5px] flex items-start justify-between gap-2">
                      <div className={`text-xs font-bold flex items-center gap-1.5 ${v.CmpV_Severity === 'critical' ? 'text-venflo-red' : 'text-[#9A6B00]'}`}>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M12 3l9 16H3l9-16z" stroke={v.CmpV_Severity === 'critical' ? '#D33B3B' : '#9A6B00'} strokeWidth="1.8" strokeLinejoin="round" /><path d="M12 10v4" stroke={v.CmpV_Severity === 'critical' ? '#D33B3B' : '#9A6B00'} strokeWidth="1.8" strokeLinecap="round" /><circle cx="12" cy="17" r="0.9" fill={v.CmpV_Severity === 'critical' ? '#D33B3B' : '#9A6B00'} /></svg>
                        {v.CmpV_Severity === 'critical' ? 'Critical' : 'Warning'} Violation
                      </div>
                      <button type="button" aria-label="Close violation details" onClick={() => setOpenPin(null)} className="-mr-1 -mt-1 rounded p-1 text-venflo-text-soft hover:bg-venflo-bg hover:text-venflo-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-venflo-blue">✕</button>
                    </div>
                    <div className="text-[11.5px] text-venflo-text-soft leading-relaxed mb-2">{v.CmpV_Message}</div>
                    {ruleFor(v) && (
                      <Link
                        to={citationHref({
                          rule_id: v.CmpV_FrcodeID,
                          section: ruleFor(v).Frcode_Section,
                          title: ruleFor(v).Frcode_Title,
                          metric: ruleFor(v).Frcode_Metric,
                        }, kbArticles)}
                        className="text-[11.5px] font-bold text-venflo-blue block mb-2 hover:underline"
                      >
                        See Rule ({ruleFor(v).Frcode_Section}) →
                      </Link>
                    )}
                    <button onClick={() => handleResolve(v.CmpV_ID)}
                      className="w-full py-1.5 bg-venflo-green-tint border border-venflo-green/30 rounded-md text-[11.5px] font-bold text-venflo-green hover:bg-[#D8EEE2]">
                      Mark as Resolved
                    </button>
                  </div>
                )}
              </div>
            );
          })}

          {/* Legend */}
          <div className="absolute bottom-3.5 left-3.5 bg-white border border-venflo-border rounded-lg px-3 py-2 flex gap-3.5 text-[10.5px] text-venflo-text-soft z-20">
            <div className="flex items-center gap-[5px]"><span className="w-2 h-2 rounded-full bg-venflo-red" />Critical violation</div>
            <div className="flex items-center gap-[5px]"><span className="w-2 h-2 rounded-full bg-venflo-accent" />Warning</div>
          </div>

          {/* Selected asset properties card */}
          {selectedPlacement && selectedAsset && (
            <div className="absolute top-12 right-3.5 w-[220px] bg-white border border-venflo-border rounded-xl shadow-[0_12px_28px_rgba(10,15,40,0.15)] p-3.5 z-30">
              <div className="flex items-center justify-between mb-2.5">
                <div className="flex items-center gap-2">
                  <AssetThumbnail asset={selectedAsset} className="w-8 h-8" />
                  <span className="text-[12.5px] font-bold text-venflo-text truncate">{selectedPlacement.AsstP_Label || selectedAsset.Asset_Name}</span>
                </div>
                <button onClick={() => setSelectedAssetId(null)} className="text-venflo-text-soft hover:text-venflo-text text-sm leading-none">✕</button>
              </div>
              <div className="space-y-1.5 text-[11.5px]">
                <div className="flex justify-between"><span className="text-venflo-text-soft">Category</span><span className="font-semibold text-venflo-text">{selectedAsset.Asset_Category}</span></div>
                <div className="flex justify-between"><span className="text-venflo-text-soft">Dimensions</span><span className="font-semibold text-venflo-text">
                  {(selectedPlacement.AsstP_Width || selectedAsset.Asset_Dimensions?.width || 1).toFixed(1)}m × {(selectedPlacement.AsstP_Height || selectedAsset.Asset_Dimensions?.height || 1).toFixed(1)}m
                </span></div>
                <div className="flex justify-between"><span className="text-venflo-text-soft">Position</span><span className="font-semibold text-venflo-text font-mono">({selectedPlacement.AsstP_X}m, {selectedPlacement.AsstP_Y}m)</span></div>
                <div className="flex justify-between"><span className="text-venflo-text-soft">Rotation</span><span className="font-semibold text-venflo-text">{selectedPlacement.AsstP_Rotation || 0}°</span></div>

              </div>
              {stackedAssets.length > 1 && <div className="mt-3 border-t border-venflo-border pt-2.5">
                <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.05em] text-venflo-text-soft">Overlapping assets</p>
                <div className="flex max-h-28 flex-col gap-1 overflow-y-auto">
                  {stackedAssets.map((placement) => {
                    const asset = assets.find((item) => String(item.Asset_ID) === String(placement.AsstP_AssetID));
                    return <button key={placement.AsstP_ID} type="button" onClick={() => setSelectedAssetId(placement.AsstP_ID)}
                      aria-pressed={String(selectedAssetId) === String(placement.AsstP_ID)}
                      className={`rounded-md px-2 py-1.5 text-left text-[11px] ${String(selectedAssetId) === String(placement.AsstP_ID) ? 'bg-venflo-navy-tint font-bold text-venflo-blue' : 'hover:bg-venflo-bg'}`}>
                      {placement.AsstP_Label || asset?.Asset_Name || `Asset ${placement.AsstP_ID}`}
                    </button>;
                  })}
                </div>
                <p className="mt-1.5 text-[10px] text-venflo-text-soft">Select an asset to move it to a clear position.</p>
              </div>}
              <p className="text-[10px] text-venflo-text-soft mt-2.5 bg-venflo-bg rounded-md p-2 leading-relaxed">
                Tip: edit this asset's properties in the Layout Editor.
              </p>
            </div>
          )}
          </div>
        </div>

        <aside className="w-full xl:w-[320px] xl:min-w-[320px] flex flex-col gap-3.5" aria-label="Current findings" data-tour="compliance-findings">
          <div className="bg-white border border-venflo-border rounded-xl p-4" data-testid="compliance-summary-card">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-[14px] font-bold text-venflo-text">Compliance summary</h2>
                <p className="mt-0.5 text-[11px] text-venflo-text-soft">
                  {lastCheckedAt ? `Last checked ${formatDateTime(lastCheckedAt, dtPrefs)}` : 'Never checked'}
                </p>
              </div>
            </div>

            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <div className="rounded-lg bg-venflo-bg p-2.5">
                <div className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-venflo-text-soft">Findings</div>
                <div className="mt-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                  <span className="inline-flex items-baseline gap-1">
                    <span className="text-[12.5px] font-bold tabular-nums text-[#D33B3B]">{criticalCount}</span>
                    <span className="text-[10.5px] text-venflo-text-soft">Critical</span>
                  </span>
                  <span className="inline-flex items-baseline gap-1">
                    <span className="text-[12.5px] font-bold tabular-nums text-[#9A6B00]">{warningCount}</span>
                    <span className="text-[10.5px] text-venflo-text-soft">Warnings</span>
                  </span>
                </div>
              </div>
              <div className="rounded-lg bg-venflo-bg p-2.5">
                <div className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-venflo-text-soft">Rules</div>
                <div className="mt-1 text-[12.5px] font-bold tabular-nums text-[#1E8E5A]">
                  {passedChecks ?? '—'} of {totalChecks ?? '—'} passed
                </div>
              </div>
            </div>

            <div className="mt-2.5 flex h-1.5 w-full overflow-hidden rounded-full bg-venflo-border/70" aria-hidden="true">
              {summaryTotal > 0 && (
                <>
                  {criticalCount > 0 && <div style={{ flexGrow: criticalCount, backgroundColor: '#D33B3B' }} />}
                  {warningCount > 0 && <div style={{ flexGrow: warningCount, backgroundColor: '#E0A82E' }} />}
                  {(passedChecks ?? 0) > 0 && <div style={{ flexGrow: passedChecks, backgroundColor: '#1E8E5A' }} />}
                </>
              )}
            </div>
          </div>

          <div className="bg-white border border-venflo-border rounded-xl p-4 sm:p-5">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-bold text-venflo-text">Findings</h2>
                <p className="mt-0.5 text-[11px] text-venflo-text-soft">
                  {sidebarTab === 'findings' ? 'Select a finding to see it on the plan.' : 'Rule-by-rule evaluation summary.'}
                </p>
              </div>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                checking
                  ? 'bg-venflo-navy-tint text-venflo-blue'
                  : activeViolations.length > 0
                    ? 'bg-venflo-red-tint text-venflo-red'
                    : 'bg-venflo-green-tint text-venflo-green'
              }`}>
                {checking ? 'Checking…' : `${activeViolations.length} active`}
              </span>
            </div>
            <div role="tablist" aria-label="Compliance breakdown" className="mb-3.5 grid grid-cols-2 rounded-lg border border-venflo-border bg-venflo-bg p-0.5 text-[11.5px] font-semibold">
              <button
                type="button"
                role="tab"
                aria-selected={sidebarTab === 'findings'}
                onClick={() => setSidebarTab('findings')}
                className={`rounded-md py-1.5 transition-colors ${
                  sidebarTab === 'findings'
                    ? 'bg-white text-venflo-blue shadow-xs'
                    : 'text-venflo-text-soft hover:text-venflo-text'
                }`}
              >
                Findings ({activeViolations.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={sidebarTab === 'rules'}
                onClick={() => setSidebarTab('rules')}
                className={`rounded-md py-1.5 transition-colors ${
                  sidebarTab === 'rules'
                    ? 'bg-white text-venflo-blue shadow-xs'
                    : 'text-venflo-text-soft hover:text-venflo-text'
                }`}
              >
                Rules ({summary?.checks?.length || 0})
              </button>
            </div>
            {sidebarTab === 'rules' ? (
              <div className="max-h-[540px] overflow-y-auto pr-1 space-y-2">
                {!(summary?.checks?.length) ? (
                  <div className="text-xs leading-relaxed text-venflo-text-soft bg-venflo-bg rounded-lg p-4">
                    Run a check to see the rule-by-rule RA 9514 evaluation.
                  </div>
                ) : (
                  [...summary.checks]
                    .sort((a, b) => {
                      const rank = { fail: 0, warn: 1, not_evaluated: 2, pass: 3 };
                      return (rank[a.status] ?? 4) - (rank[b.status] ?? 4);
                    })
                    .map((check) => {
                      const badge =
                        check.status === 'fail'
                          ? { label: 'Failed', cls: 'bg-venflo-red-tint text-venflo-red', border: 'border-l-venflo-red' }
                          : check.status === 'warn'
                            ? { label: 'Needs review', cls: 'bg-amber-50 text-amber-800', border: 'border-l-venflo-accent' }
                            : check.status === 'not_evaluated'
                              ? { label: 'Not assessed', cls: 'bg-venflo-bg text-venflo-text-soft', border: 'border-l-venflo-border' }
                              : { label: 'Passed', cls: 'bg-venflo-green-tint text-venflo-green', border: 'border-l-venflo-green' };
                      return (
                        <div
                          key={`${check.rule_id}-${check.metric}`}
                          className={`rounded-lg border-y border-r border-l-[3px] border-venflo-border bg-white p-3 ${badge.border}`}
                        >
                          <div className="flex items-start justify-between gap-2 mb-1">
                            <span className="text-[11.5px] font-bold text-venflo-text leading-snug">
                              {check.title || check.metric}
                            </span>
                            <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                              {badge.label}
                            </span>
                          </div>
                          {check.detail && (
                            <div className="text-[11px] text-venflo-text-soft leading-relaxed">{check.detail}</div>
                          )}
                        </div>
                      );
                    })
                )}
              </div>
            ) : checking && activeViolations.length === 0 ? (
              <div role="status" aria-live="polite" className="space-y-3">
                <div className="flex items-center gap-3 rounded-lg border border-venflo-blue/20 bg-venflo-navy-tint p-3.5">
                  <svg className="h-4 w-4 shrink-0 animate-spin text-venflo-blue" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
                    <path className="opacity-90" fill="currentColor" d="M4 12a8 8 0 018-8v3a5 5 0 00-5 5H4z" />
                  </svg>
                  <div className="min-w-0">
                    <div className="text-[12px] font-bold text-venflo-text">Checking for violations…</div>
                    <div className="text-[11px] text-venflo-text-soft">Evaluating fire code clearances, egress paths, and occupancy rules.</div>
                  </div>
                </div>
                <div className="space-y-2 animate-pulse" aria-hidden="true">
                  <div className="h-16 rounded-lg border border-venflo-border bg-venflo-bg" />
                  <div className="h-16 rounded-lg border border-venflo-border bg-venflo-bg" />
                </div>
              </div>
            ) : (
              <>
                {checking && (
                  <div role="status" aria-live="polite" className="mb-3 flex items-center gap-2.5 rounded-lg border border-venflo-blue/20 bg-venflo-navy-tint px-3 py-2 text-[11.5px] font-semibold text-venflo-blue">
                    <svg className="h-3.5 w-3.5 shrink-0 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
                      <path className="opacity-90" fill="currentColor" d="M4 12a8 8 0 018-8v3a5 5 0 00-5 5H4z" />
                    </svg>
                    <span>Updating findings…</span>
                  </div>
                )}
                {!checking && !realtimeAuditor && checkStale && (
                  <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900">
                    Layout changed since the last check. Click <span className="font-bold">Run check</span> to refresh findings.
                  </div>
                )}
                {activeViolations.length === 0 && (
                  <div className="text-xs leading-relaxed text-venflo-text-soft bg-venflo-green-tint rounded-lg p-4">
                    {summary ? 'No active findings. Run a check after changing the layout.' : 'No findings recorded yet. Run a check to review this layout.'}
                  </div>
                )}
                <div className={`max-h-[540px] overflow-y-auto pr-1 space-y-2 transition-opacity ${checking ? 'opacity-60 pointer-events-none' : ''}`}>
                  {activeViolations.map((v) => (
                    <button key={v.CmpV_ID} type="button" data-violation-trigger onClick={() => setOpenPin((current) => current === v.CmpV_ID ? null : v.CmpV_ID)}
                      aria-expanded={openPin === v.CmpV_ID}
                      className={`block w-full text-left rounded-lg p-3 border-l-[3px] border-y border-r cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-venflo-blue ${
                        openPin === v.CmpV_ID ? 'bg-venflo-navy-tint border-venflo-blue' :
                        v.CmpV_Severity === 'critical' ? 'bg-white border-l-venflo-red border-y-venflo-border border-r-venflo-border hover:bg-venflo-red-tint' :
                          'bg-white border-l-venflo-accent border-y-venflo-border border-r-venflo-border hover:bg-venflo-accent-light'
                      }`}>
                      <div className={`flex items-center gap-[7px] text-[11.5px] font-bold mb-[5px] ${v.CmpV_Severity === 'critical' ? 'text-venflo-red' : 'text-[#9A6B00]'}`}>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M12 3l9 16H3l9-16z" stroke={v.CmpV_Severity === 'critical' ? '#D33B3B' : '#9A6B00'} strokeWidth="1.8" strokeLinejoin="round" /><path d="M12 10v4" stroke={v.CmpV_Severity === 'critical' ? '#D33B3B' : '#9A6B00'} strokeWidth="1.8" strokeLinecap="round" /><circle cx="12" cy="17" r="0.9" fill={v.CmpV_Severity === 'critical' ? '#D33B3B' : '#9A6B00'} /></svg>
                        {v.CmpV_Severity === 'critical' ? 'Critical' : 'Warning'} — {ruleFor(v)?.Frcode_Title || 'Rule'}
                      </div>
                      <div className="text-[11.5px] text-venflo-text-soft leading-relaxed line-clamp-2">{v.CmpV_Message}</div>
                      <div className="mt-1 text-[10.5px] font-semibold text-venflo-blue">View on plan →</div>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </aside>
      </div>

      <DraggableFloatingWidget storageKey="venflo:chat-pos:compliance" isOpen={chatOpen}>
        <ComplianceChat
          projectId={id}
          open={chatOpen}
          locked={isFree}
          onToggle={() => setChatOpen((value) => !value)}
          maximized={chatMax}
          onToggleMaximize={() => setChatMax((value) => !value)}
        />
      </DraggableFloatingWidget>

      {showAutoResolve && (
        <AutoResolveModal
          projectId={Number(id)}
          onClose={() => setShowAutoResolve(false)}
          onApplied={handleAutoResolveApplied}
        />
      )}

      {showSaveVersion && (
        <SaveVersionModal
          projectId={Number(id)}
          projectName={project?.Proj_Name || 'this project'}
          onClose={() => setShowSaveVersion(false)}
          onSaved={(version) => {
            dispatch(setProjectVersion({ projectId: Number(id), version: version.ProjV_Version }));
            // The save also persists the verdict onto the project; refresh the
            // project register so its compliance reading is not stale.
            dispatch(fetchProjects());
            setShowSaveVersion(false);
            toast.success(`Saved v${version.ProjV_Version} to the version history.`);
          }}
        />
      )}
    </div>
  );
}
