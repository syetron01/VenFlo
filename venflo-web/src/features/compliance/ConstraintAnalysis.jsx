import { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { Stage, Layer, Group, Rect, Text, Line, Circle } from 'react-konva';
import BlueprintVenue from '../canvas/BlueprintVenue';
import AssetFootprint from '../canvas/AssetFootprint';
import AssetThumbnail from '../../components/AssetThumbnail';
import DragMeasureOverlay from '../canvas/DragMeasureOverlay';
import VenueStructureScene from '../canvas/VenueStructureScene';
import { Measurements } from '../canvas/venueDimensionDrawing';
import { roomFaces } from '../canvas/floorplanInteraction';
import { CANVAS_SCALE } from '../canvas/canvasScale';
import { formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import { fetchViolations, runCheckAsync, resolveViolationAsync } from '../../store/complianceSlice';
import { fetchPlacementsAsync, updatePlacementAsync, updateProjectAsync, setProjectVersion, fetchProjects } from '../../store/projectSlice';
import { canvasApi, complianceApi, reportsApi } from '../../api/endpoints';
import AutoResolveModal from './AutoResolveModal';
import SaveVersionModal from '../planner/SaveVersionModal';
import ComplianceChat from './ComplianceChat';
import { clearanceRuleIds, summarizeClearanceResult, describeEgressResult } from './complianceReview';
import { hasAssetCollision, placementsOverlap, resolveVenueGeometry } from '../../utils/venueGeometry';

const CHECK_LABELS = { pass: 'Passed', fail: 'Flagged', warn: 'Needs review', not_evaluated: 'Not assessed' };

export default function ConstraintAnalysis() {
  const { id } = useParams();
  const dispatch = useDispatch();
  const { projects, placements } = useSelector((state) => state.projects);
  const { violations, fireCodeRules, checkSummary } = useSelector((state) => state.compliance);
  const { currentUser } = useSelector((state) => state.auth);
  const { venueTypes, assets } = useSelector((state) => state.assets);
  const dtPrefs = useDateTimePrefs();

  const project = projects.find((p) => String(p.Proj_ID) === String(id));
  const projectViolations = (violations[id] || []).slice().sort((a, b) =>
    new Date(b.CmpV_DetectedAt) - new Date(a.CmpV_DetectedAt));
  const summary = checkSummary[id] || null;
  const layoutKey = JSON.stringify({
    id, geometry: project?.Proj_CustomDimensions, occupancy: project?.Proj_Occupancy,
    occupancyClass: project?.Proj_OccupancyClass, placements: placements[id],
    rules: fireCodeRules.map((rule) => [rule.Frcode_ID, rule.Frcode_Value, rule.Frcode_Version]),
  });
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
  // The compliance chatbot replaces the old one-shot NLP card; open by
  // default so the feature is discoverable, with a taller transcript when the
  // planner expands it.
  const [chatOpen, setChatOpen] = useState(true);
  const [chatMax, setChatMax] = useState(false);
  const [realtimeAuditor, setRealtimeAuditor] = useState(true);
  const [checking, setChecking] = useState(false);
  const [toast, setToast] = useState('');
  const [selectedAssetId, setSelectedAssetId] = useState(null);
  const [dragMeasure, setDragMeasure] = useState(null);
  const [egressTrace, setEgressTrace] = useState(null);   // travel-distance trace overlay
  const [focusMode, setFocusMode] = useState(null);       // 'clearance' highlights clearance pins
  const [clearanceReview, setClearanceReview] = useState(null);
  const [traceReview, setTraceReview] = useState(null);
  const [analysisStale, setAnalysisStale] = useState(false);
  const [lastCheckedKey, setLastCheckedKey] = useState(null);
  const [lastCheckedAt, setLastCheckedAt] = useState(null);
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
    setLastCheckedKey(null);
    // A change to geometry, placements, occupancy, or rules invalidates an overlay.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutKey]);
  const invalidateReview = () => {
    if (clearanceReview || traceReview) setAnalysisStale(true);
    setClearanceReview(null);
    setTraceReview(null);
    setEgressTrace(null);
    setFocusMode(null);
    setLastCheckedKey(null);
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
      setToast(picked
        ? `Occupancy classification set to ${picked.label} — ${picked.load_factor} ${picked.unit}. Re-checking.`
        : 'Occupancy classification updated. Re-checking.');
      setTimeout(() => setToast(''), 3200);
      await runCheck();
    } catch {
      setToast('Could not change the occupancy classification.');
      setTimeout(() => setToast(''), 2800);
    }
  };

  const confirmOccupancyClass = async () => {
    try {
      await dispatch(updateProjectAsync({
        projectId: Number(id),
        updates: {
          Proj_OccupancyClassConfirmed: true,
          ...(project?.Proj_Status === 'draft' && occClass ? { Proj_Status: 'active' } : {}),
        },
      })).unwrap();
      setToast('Occupancy classification confirmed. Re-checking.');
      setTimeout(() => setToast(''), 3200);
      await runCheck();
    } catch {
      setToast('Could not confirm the occupancy classification.');
      setTimeout(() => setToast(''), 2800);
    }
  };

  /* Auto-resolve applied: refresh the canvas and violations from the server,
     and hold on to the inverse actions so the planner can back it out. */
  const handleAutoResolveApplied = async (res) => {
    setShowAutoResolve(false);
    setLastUndo(res.undo?.length ? res.undo : null);
    await Promise.all([
      dispatch(fetchPlacementsAsync(Number(id))),
      dispatch(fetchViolations(Number(id))),
    ]);
    await runCheck();
    setToast(`Auto-resolve applied ${res.applied} change${res.applied === 1 ? '' : 's'} — score ${res.summary?.score ?? '—'}%.`);
    setTimeout(() => setToast(''), 4000);
  };

  const handleUndoAutoResolve = async () => {
    if (!lastUndo) return;
    setUndoing(true);
    try {
      await complianceApi.undoAutoResolve(Number(id), lastUndo);
      setLastUndo(null);
      await Promise.all([
        dispatch(fetchPlacementsAsync(Number(id))),
        dispatch(fetchViolations(Number(id))),
      ]);
      await runCheck();
      setToast('Auto-resolve reverted — the layout is back where it was.');
      setTimeout(() => setToast(''), 3200);
    } catch {
      setToast('Could not undo the auto-resolve.');
      setTimeout(() => setToast(''), 2800);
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
      setToast('Could not update the expected occupancy.');
      setTimeout(() => setToast(''), 2800);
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
      if (realtimeAuditor) await runCheck();
    } catch {
      setToast('Could not save the opening position.');
      setTimeout(() => setToast(''), 2800);
    }
  };

  const placedAssets = placements[id] || [];
  const placementSize = (placement) => {
    const asset = assets.find((item) => String(item.Asset_ID) === String(placement.AsstP_AssetID));
    return { w: placement.AsstP_Width || asset?.Asset_Dimensions?.width || 1,
      h: placement.AsstP_Height || asset?.Asset_Dimensions?.height || 1 };
  };

  /* Move a placed asset by mouse: reject collisions, update, re-validate */
  const movePlacement = async (placementId, x, y) => {
    const original = placedAssets.find((placement) => String(placement.AsstP_ID) === String(placementId));
    if (!original) return false;
    const candidate = { ...original, AsstP_X: x, AsstP_Y: y };
    if (hasAssetCollision(candidate, placedAssets, new Set([String(placementId)]), 1e-4, placementSize)) {
      setToast('That footprint overlaps another asset. Choose a clear position.');
      setTimeout(() => setToast(''), 2800);
      return false;
    }
    try {
      await dispatch(updatePlacementAsync({ projectId: Number(id), placementId, updates: { AsstP_X: x, AsstP_Y: y } })).unwrap();
      if (realtimeAuditor) await runCheck();
      return true;
    } catch {
      setToast('Could not move the asset. Check that it stays inside usable venue space.');
      setTimeout(() => setToast(''), 2800);
      return false;
    }
  };

  /* ---- Canvas fit (measure container, fit blueprint + dimension margins) ---- */
  const canvasContainerRef = useRef(null);
  const [canvasSize, setCanvasSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const measure = () => {
      if (canvasContainerRef.current) {
        setCanvasSize({
          w: canvasContainerRef.current.clientWidth,
          h: canvasContainerRef.current.clientHeight,
        });
      }
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const totalW = bpWidth + 2.6;   // left dimension margin + right pad
  const totalH = bpHeight + 3.6;  // top swing margin + bottom dimension margins
  const scale = Math.min(
    Math.max((canvasSize.w - 40) / totalW, 1),
    Math.max((canvasSize.h - 40) / totalH, 1)
  );
  const offsetX = (canvasSize.w - totalW * scale) / 2 + 1.2 * scale;
  const offsetY = (canvasSize.h - totalH * scale) / 2 + 1.4 * scale;

  /* ---- Load violations + placements on mount; auto-check when the auditor is on ---- */
  useEffect(() => {
    if (id) {
      dispatch(fetchViolations(Number(id)));
      dispatch(fetchPlacementsAsync(Number(id)));
      if (realtimeAuditor) runCheck();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const runCheck = async () => {
    const requestedKey = layoutKeyRef.current;
    setChecking(true);
    try {
      await dispatch(runCheckAsync(Number(id))).unwrap();
      if (layoutKeyRef.current === requestedKey) {
        setLastCheckedKey(requestedKey);
        setLastCheckedAt(new Date().toISOString());
      }
    } catch {
      setToast('Compliance check failed — is the backend running?');
      setTimeout(() => setToast(''), 2800);
    } finally {
      setChecking(false);
    }
  };

  /* Validate Path Clearances — runs the clearance checks (exit width, aisle
     width, exit clearance zones) and highlights only those violations. */
  const runClearanceValidation = async () => {
    setAnalysisStale(false);
    setEgressTrace(null);
    setTraceReview(null);
    try {
      const fresh = lastCheckedKey === layoutKey && summary;
      if (!fresh) setChecking(true);
      const res = fresh
        ? { summary, violations: projectViolations }
        : await dispatch(runCheckAsync(Number(id))).unwrap();
      if (layoutKeyRef.current !== layoutKey) { setAnalysisStale(true); return; }
      const checkedAt = fresh ? lastCheckedAt : new Date().toISOString();
      if (!fresh && layoutKeyRef.current === layoutKey) {
        setLastCheckedKey(layoutKey);
        setLastCheckedAt(checkedAt);
      }
      setClearanceReview({ ...summarizeClearanceResult(res.violations, res.summary, fireCodeRules), checkedAt });
      setFocusMode('clearance');
    } catch {
      setToast('Validation failed — is the backend running?');
      setTimeout(() => setToast(''), 2800);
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
        setLastCheckedKey(layoutKey);
        setLastCheckedAt(checkedAt);
      }
      const review = describeEgressResult(res.summary);
      setTraceReview({ ...review, checkedAt });
      setEgressTrace(review.trace);
    } catch {
      setToast('Trace failed — is the backend running?');
      setTimeout(() => setToast(''), 2800);
    } finally {
      setChecking(false);
    }
  };

  const handleResolve = async (violationId) => {
    try {
      await dispatch(resolveViolationAsync(violationId)).unwrap();
      setOpenPin(null);
      invalidateReview();
    } catch {
      setToast('Could not resolve violation.');
      setTimeout(() => setToast(''), 2800);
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
      setToast('Preliminary RA 9514 report downloaded.');
    } catch (err) {
      setToast(err.message || 'Could not generate the audit.');
    } finally {
      setExporting(false);
      setTimeout(() => setToast(''), 2800);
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

  const incomplete = summary?.assessment_complete === false;
  const score = incomplete ? 0 : summary?.score ?? 100;
  const totalExits = summary?.total_exits ?? bpDoors.filter((d) => ['entrance', 'exit'].includes(d.type)).length;
  const occupantLoad = summary?.occupant_load ?? project.Proj_Occupancy ?? 0;
  const obstructions = summary?.obstructions ?? projectViolations.filter((v) => !v.CmpV_Resolved).length;
  const activeViolations = projectViolations.filter((v) => !v.CmpV_Resolved);
  const clearanceIds = clearanceRuleIds(fireCodeRules);
  const travelRule = fireCodeRules.find((rule) => rule.Frcode_Metric === 'Travel_Dist_Max');
  const traceColor = traceReview?.check?.status === 'fail' ? '#D33B3B'
    : traceReview?.check?.status === 'warn' ? '#9A6B00' : '#1E8E5A';
  const destinationExit = traceReview?.trace?.destination_exit;
  const destinationLabel = destinationExit
    ? `${destinationExit.wall ? `${destinationExit.wall} wall ` : ''}${destinationExit.type || 'egress door'}${destinationExit.id ? ` (${destinationExit.id})` : ''}`
    : 'the nearest recorded egress door';

  const radius = 22, circumference = 2 * Math.PI * radius;
  const offset = circumference - (score / 100) * circumference;

  const ruleFor = (v) => fireCodeRules.find((r) => String(r.Frcode_ID) === String(v.CmpV_FrcodeID));

  return (
    <div>
      {/* ===== PAGE HEADER ===== */}
      <div className="flex items-center justify-between mb-3.5 flex-wrap gap-2.5">
        <div className="flex flex-col gap-[3px]">
          <div className="text-[11px] text-venflo-text-soft font-semibold">
            Project List / <b className="text-venflo-blue">{project.Proj_Name}</b>
          </div>
          <div className="text-[19px] font-bold text-venflo-text">Violation Check</div>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <button onClick={runClearanceValidation} disabled={checking}
            className={`bg-white border rounded-lg px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60 transition-colors ${
              focusMode === 'clearance'
                ? 'border-venflo-blue text-venflo-blue bg-venflo-navy-tint'
                : 'border-venflo-border text-venflo-text hover:bg-[#F7F8FC]'
            }`}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M4 12h6l2-4 4 8 2-4h4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
            {checking ? 'Checking…' : 'Validate Path Clearances'}
          </button>
          <button onClick={runEgressTrace} disabled={checking}
            className={`bg-white border rounded-lg px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60 transition-colors ${
              traceReview
                ? 'border-venflo-red text-venflo-red bg-venflo-red-tint'
                : 'border-venflo-border text-venflo-text hover:bg-[#F7F8FC]'
            }`}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M4 20L14 4M14 4h6v6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
            {traceReview ? 'Hide Egress Trace' : 'Trace Egress Travel Distance'}
          </button>
          {lastUndo ? (
            <button onClick={handleUndoAutoResolve} disabled={undoing}
              className="bg-white border border-venflo-accent rounded-lg px-3.5 py-2 text-xs font-semibold text-[#8A6413] flex items-center gap-1.5 hover:bg-venflo-accent-light disabled:opacity-60">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M4 12a8 8 0 118 8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/><path d="M4 6v6h6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>
              {undoing ? 'Reverting…' : 'Undo Auto-Resolve'}
            </button>
          ) : (
            <button onClick={() => setShowAutoResolve(true)} disabled={checking || isFree}
              title={isFree ? 'Premium feature — upgrade in Account Settings' : undefined}
              className="bg-white border border-venflo-blue rounded-lg px-3.5 py-2 text-xs font-semibold text-venflo-blue flex items-center gap-1.5 hover:bg-venflo-navy-tint disabled:opacity-60">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M13 2L4.5 13H11l-1 9 8.5-11H12l1-9z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/></svg>
              {isFree ? '🔒 Auto-Resolve' : 'Auto-Resolve'}
            </button>
          )}
          <button onClick={() => setShowSaveVersion(true)}
            title="Freeze the current layout as the next saved version"
            className="bg-white border border-venflo-border rounded-lg px-3.5 py-2 text-xs font-semibold text-venflo-text flex items-center gap-1.5 hover:bg-[#F7F8FC]">
            Save version
          </button>
          <button onClick={handleExportAudit} disabled={exporting || isFree}
            title={isFree ? 'Premium feature — upgrade in Account Settings' : undefined}
            className="bg-venflo-blue text-white border border-venflo-blue rounded-lg px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5 hover:bg-venflo-blue-light disabled:opacity-60">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M6 3h9l5 5v13a1 1 0 01-1 1H6a1 1 0 01-1-1V4a1 1 0 011-1z" stroke="white" strokeWidth="1.6"/><path d="M9 13h6M9 17h6" stroke="white" strokeWidth="1.6" strokeLinecap="round"/></svg>
            {exporting ? 'Generating…' : `${isFree ? '🔒 ' : ''}Export Preliminary RA 9514 Report (PDF)`}
          </button>
        </div>
      </div>

      {/* ===== LEGACY CONFIRMATION BANNER ===== */}
      {project?.Proj_OccupancyClassConfirmed === false && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 mb-3.5 flex items-center justify-between gap-3 text-[12.5px] text-amber-900">
          <div className="flex items-center gap-2">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" className="shrink-0 text-amber-600">
              <path d="M12 9v4M12 17h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
            <span>Requires verification — occupancy classification inherited default requires confirmation.</span>
          </div>
          <button
            onClick={confirmOccupancyClass}
            disabled={checking}
            className="shrink-0 bg-white border border-amber-300 rounded-lg px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-60 transition-colors"
          >
            Confirm Occupancy Classification
          </button>
        </div>
      )}

      {/* ===== SETTINGS BAR ===== */}
      <div className="bg-white border border-venflo-border rounded-xl px-4 py-3 flex items-center justify-between mb-3.5 flex-wrap gap-3.5">
        <div className="flex items-center gap-[22px] flex-wrap">
          <div className="flex flex-col gap-[5px]">
            <label className="text-[10.5px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase">Occupancy Classification</label>
            <select
              value={occClass}
              disabled={!occClasses.length || checking}
              onChange={(e) => changeOccupancyClass(e.target.value)}
              className="border border-venflo-border rounded-lg px-2.5 py-2 text-[12.5px] text-venflo-text bg-white min-w-[230px] disabled:opacity-60"
            >
              {(!occClass || occClass === '') && (
                <option value="" disabled selected={!occClass}>
                  Not assessed—select an occupancy classification
                </option>
              )}
              {occClasses.length
                ? occClasses.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)
                : <option value={occClass}>Loading classifications…</option>}
            </select>
            {/* The factor is the whole point of the choice — show what it costs
                in permitted occupancy rather than leaving the label opaque. */}
            {occClass && summary?.load_factor != null && (
              <div className="text-[10.5px] text-venflo-text-soft flex flex-col gap-0.5 mt-1">
                <div>
                  {summary.load_factor} sqm/person
                  {summary.max_occupant_load != null && <> · max {summary.max_occupant_load} persons</>}
                </div>
                <div className="font-semibold text-venflo-text">
                  Net usable area ÷ selected m²/person = calculated occupant load
                </div>
                <div>
                  {summary.floor_area ?? '—'} m² ÷ {summary.load_factor ?? '—'} m²/person{summary.max_occupant_load != null ? ` = max ${summary.max_occupant_load} persons` : ''}
                </div>
                <div className="text-[10px] text-venflo-text-soft">
                  This is an area-based calculation under RA 9514, not the number of physical seats provided by tables and chairs.
                </div>
              </div>
            )}
          </div>

          {/* Expected occupancy — the other half of the occupant-load check,
              and the half the planner can actually act on. */}
          <div className="flex flex-col gap-[5px]">
            <label className="text-[10.5px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase">Expected Occupancy</label>
            <input
              type="number" min="1" step="10"
              value={occupancyDraft}
              disabled={checking}
              onChange={(e) => setOccupancyDraft(e.target.value)}
              onBlur={commitOccupancy}
              onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
              placeholder="—"
              className={`border rounded-lg px-2.5 py-2 text-[12.5px] bg-white w-[120px] disabled:opacity-60 ${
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
          <div className="flex flex-col gap-[5px]">
            <label className="text-[10.5px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase">&nbsp;</label>
            <div className="flex items-center gap-2.5">
              <label className="relative w-[38px] h-[21px] flex-shrink-0 cursor-pointer">
                <input type="checkbox" checked={realtimeAuditor} onChange={(e) => setRealtimeAuditor(e.target.checked)} className="sr-only" />
                <span className={`absolute inset-0 rounded-[20px] transition-colors ${realtimeAuditor ? 'bg-venflo-green' : 'bg-[#CBD0DE]'}`}>
                  <span className={`absolute w-[15px] h-[15px] bg-white rounded-full top-[3px] transition-transform ${realtimeAuditor ? 'left-[20px]' : 'left-[3px]'}`} />
                </span>
              </label>
              <div>
                <div className="text-[12.5px] font-semibold text-venflo-text">Real-Time Auditor</div>
                <div className="text-[10.5px] text-venflo-text-soft">Live feedback while editing the layout</div>
              </div>
            </div>
          </div>
        </div>

        {/* Score ring */}
        <div className="flex items-center gap-3">
          <div className="relative w-[52px] h-[52px]">
            <svg width="52" height="52" viewBox="0 0 52 52" className="-rotate-90">
              <circle cx="26" cy="26" r="22" stroke="#E2E5EE" strokeWidth="5" fill="none" />
              <circle cx="26" cy="26" r="22" stroke={score >= 70 ? '#1E8E5A' : score >= 40 ? '#E0A82E' : '#D33B3B'}
                strokeWidth="5" fill="none" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={offset} />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center text-xs font-bold text-venflo-blue">{incomplete?'—':`${score}%`}</div>
          </div>
          <div>
            <div className="text-[10.5px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase">Safety Compliance Score</div>
            <div className="text-[13px] font-bold text-venflo-text">{incomplete?'Assessment incomplete':`${score}% — Overall layout & space compliance`}</div>
          </div>
        </div>
      </div>

      {analysisStale && !clearanceReview && !traceReview && (
        <div role="status" className="mb-3.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12px] text-amber-900">
          The layout or check inputs changed. Run a clearance review or egress trace to see current results.
        </div>
      )}
      {clearanceReview && (
        <section aria-label="Path clearance review" className="mb-3.5 rounded-xl border border-venflo-border bg-white p-4 text-[12px] text-venflo-text">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[14px] font-bold">Path clearance review</h2>
              <p className="text-venflo-text-soft">Checked {formatDateTime(clearanceReview.checkedAt, dtPrefs)} · preliminary layout assessment</p>
            </div>
            <button type="button" onClick={() => { setClearanceReview(null); setFocusMode(null); }}
              className="rounded px-2 py-1 text-venflo-blue font-semibold focus-visible:outline-2 focus-visible:outline-venflo-blue">Close</button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2 font-semibold">
            <span className="rounded-md bg-venflo-red-tint px-2 py-1 text-venflo-red">{clearanceReview.critical} critical</span>
            <span className="rounded-md bg-venflo-accent-light px-2 py-1 text-[#9A6B00]">{clearanceReview.warnings} warnings</span>
            <span className="rounded-md bg-venflo-navy-tint px-2 py-1 text-venflo-blue">{clearanceReview.needsVerification} checks need verification</span>
          </div>
          {clearanceReview.status === 'clear' && <p className="mt-3 text-venflo-green font-semibold">All three evaluated clearance checks passed.</p>}
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            {clearanceReview.checks.map((check) => (
              <div key={check.metric} className="rounded-lg border border-venflo-border bg-venflo-bg px-3 py-2 leading-relaxed">
                <div className="font-semibold">{check.title} · {CHECK_LABELS[check.status] || 'Needs review'}</div>
                <div className="text-venflo-text-soft">{check.detail}</div>
              </div>
            ))}
          </div>
          {clearanceReview.findings.length > 0 && (
            <div className="mt-3 max-h-36 overflow-y-auto space-y-1.5" aria-label="Measured clearance findings">
              {clearanceReview.findings.map((finding) => (
                <p key={finding.CmpV_ID} className="leading-relaxed">
                  <span className="font-semibold">{finding.CmpV_Severity === 'critical' ? 'Critical' : 'Warning'}:</span> {finding.CmpV_Message}
                </p>
              ))}
            </div>
          )}
        </section>
      )}
      {traceReview && (
        <section aria-label="Egress travel review" className="mb-3.5 rounded-xl border border-venflo-border bg-white p-4 text-[12px] text-venflo-text">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[14px] font-bold">Egress travel review</h2>
              <p className="text-venflo-text-soft">Checked {formatDateTime(traceReview.checkedAt, dtPrefs)} · preliminary layout assessment</p>
            </div>
            <button type="button" onClick={() => { setTraceReview(null); setEgressTrace(null); }}
              className="rounded px-2 py-1 text-venflo-blue font-semibold focus-visible:outline-2 focus-visible:outline-venflo-blue">Close</button>
          </div>
          {traceReview.trace ? (
            <div className="mt-3 flex flex-wrap gap-2 leading-relaxed">
              <span className="rounded-md bg-venflo-bg px-2.5 py-1.5 font-semibold">Longest reachable route: about {traceReview.trace.distance} m</span>
              {traceReview.trace.design_benchmark != null && <span className="rounded-md bg-venflo-navy-tint px-2.5 py-1.5">VenFlo design benchmark: {traceReview.trace.design_benchmark} m</span>}
              <span className="rounded-md bg-venflo-bg px-2.5 py-1.5">RA 9514 unsprinklered limit: {traceReview.trace.max_allowed} m{travelRule?.Frcode_Section ? ` · ${travelRule.Frcode_Section}` : ''}</span>
              {traceReview.trace.route_width && (
                <span className={`rounded-md px-2.5 py-1.5 ${traceReview.trace.route_width.width_status === 'review' ? 'bg-venflo-accent-light text-[#9A6B00]' : 'bg-venflo-bg text-venflo-text-soft'}`}>
                  Displayed route width sample: about {traceReview.trace.route_width.min_width_m} m · configured aisle width {traceReview.trace.route_width.required_width_m} m
                  {traceReview.trace.route_width.width_status === 'review' ? ' · review this pinch point' : ''}
                </span>
              )}
            </div>
          ) : <p className="mt-3 font-semibold text-venflo-text-soft">
            {traceReview.reason === 'no_exits' ? 'No designated entrance or exit door is recorded, so there is no egress route to trace.'
              : traceReview.reason === 'unreachable' ? 'No reachable route could be drawn. Review the blocked floor area.'
                : 'A route could not be drawn from this check. Review the check detail below.'}
          </p>}
          {traceReview.trace && <p className="mt-2 text-venflo-text-soft">The line starts at the farthest sampled walkable point and ends at the {destinationLabel}. {traceReview.trace.egress_door_count != null ? `${traceReview.trace.egress_door_count} designated egress opening(s) were considered.` : ''} {traceReview.trace.standard_doors_excluded > 0 ? `${traceReview.trace.standard_doors_excluded} standard door(s) were excluded.` : ''}</p>}
          {traceReview.unreachableArea > 0 && <p className="mt-2 font-semibold text-venflo-red">Unreachable floor area: {traceReview.unreachableArea} m². The plan marks one affected location.</p>}
          {traceReview.check && <p className="mt-2 text-venflo-text-soft">Travel distance check: {CHECK_LABELS[traceReview.check.status] || 'Needs review'} — {traceReview.check.detail}</p>}
          {traceReview.overallScore != null && traceReview.overallScore < 100 && traceReview.check?.status === 'pass' && <p className="mt-2 text-venflo-text-soft">Travel distance passed; other layout findings still affect the overall score.</p>}
          {traceReview.trace?.route_width && <p className="mt-2 text-venflo-text-soft">Width is sampled only across the displayed path. It does not clear aisle or doorway findings elsewhere; physical conditions still need verification.</p>}
          {traceReview.trace && !traceReview.trace.route_width && <p className="mt-2 text-venflo-text-soft">Route width could not be sampled from this trace; review the aisle and doorway findings separately.</p>}
        </section>
      )}

      {/* ===== BODY: 3-column layout ===== */}
      <div className="flex gap-3.5 items-stretch">
        {/* LEFT COLUMN — 266px */}
        <div className="w-[266px] min-w-[266px] flex flex-col gap-3.5">
          {/* Summary Findings */}
          <div className="bg-white border border-venflo-border rounded-xl p-4">
            <div className="text-[11px] font-bold text-venflo-text-soft tracking-[0.08em] uppercase mb-3">Summary Findings</div>
            <div className="flex gap-2.5">
              <div className="flex-1 text-center p-2.5 rounded-lg bg-venflo-bg">
                <div className="text-lg font-bold text-venflo-blue">{totalExits}</div>
                <div className="text-[9.5px] font-bold text-venflo-text-soft tracking-[0.03em] mt-[3px]">TOTAL EXITS</div>
              </div>
              <div className="flex-1 text-center p-2.5 rounded-lg bg-venflo-bg">
                <div className="text-lg font-bold text-venflo-blue">{occupantLoad}</div>
                <div className="text-[9.5px] font-bold text-venflo-text-soft tracking-[0.03em] mt-[3px]">OCCUPANT LOAD</div>
              </div>
              <div className="flex-1 text-center p-2.5 rounded-lg bg-venflo-bg">
                <div className="text-lg font-bold text-venflo-red">{obstructions}</div>
                <div className="text-[9.5px] font-bold text-venflo-text-soft tracking-[0.03em] mt-[3px]">OBSTRUCTIONS</div>
              </div>
            </div>
          </div>

          {/* Rules Panel — live FireCodeRule rows. Scrolls inside the card so a
              long rule set cannot stretch the page. */}
          <div className="bg-white border border-venflo-border rounded-xl p-4">
            <div className="text-[11px] font-bold text-venflo-text-soft tracking-[0.08em] uppercase mb-3">Rules Panel</div>
            {fireCodeRules.length === 0 && <p className="text-xs text-venflo-text-soft">Loading rules…</p>}
            <div className="max-h-[240px] overflow-y-auto pr-1">
              {fireCodeRules.map((r) => (
                <div key={r.Frcode_ID} className="py-2.5 border-b border-venflo-border text-xs first:pt-0 last:border-b-0 last:pb-0">
                  <div className="font-bold mb-[3px] text-venflo-text flex items-center justify-between">
                    {r.Frcode_Title}
                    <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${
                      r.Frcode_ComplianceLevel === 'mandatory' ? 'bg-venflo-red-tint text-venflo-red' : 'bg-venflo-blue-tint text-venflo-blue'
                    }`}>{r.Frcode_ComplianceLevel}</span>
                  </div>
                  <div className="text-venflo-text-soft text-[11.5px] leading-relaxed">
                    {r.Frcode_Operator} {r.Frcode_CurrentValue}{r.Frcode_Unit ? ` ${r.Frcode_Unit}` : ''}
                    {r.Frcode_Section ? ` · ${r.Frcode_Section}` : ''}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Violation History Log — capped and scrollable. */}
          <div className="bg-white border border-venflo-border rounded-xl p-4">
            <div className="text-[11px] font-bold text-venflo-text-soft tracking-[0.08em] uppercase mb-3">Violation History Log</div>
            {projectViolations.length === 0 && <p className="text-xs text-venflo-text-soft">No violations recorded yet — run a compliance check.</p>}
            <div className="max-h-[360px] overflow-y-auto pr-1">
              {projectViolations.map((v) => (
                <div key={v.CmpV_ID} className="flex gap-2 py-[9px] border-b border-venflo-border text-[11.5px] last:border-b-0 last:pb-0">
                  <div className={`w-1.5 h-1.5 rounded-full mt-[5px] flex-shrink-0 ${
                    v.CmpV_Resolved ? 'bg-venflo-green' : v.CmpV_Severity === 'critical' ? 'bg-venflo-red' : 'bg-venflo-accent'
                  }`} />
                  <div>
                    <div className="leading-relaxed text-venflo-text">
                      {v.CmpV_Resolved && <span className="text-venflo-green font-bold">Resolved — </span>}
                      {v.CmpV_Message.length > 90 ? v.CmpV_Message.slice(0, 90) + '…' : v.CmpV_Message}
                    </div>
                    <div className="text-[10px] text-venflo-text-soft">{formatDateTime(v.CmpV_DetectedAt, dtPrefs)}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* CENTER CANVAS — flex-1, blueprint + violation pins */}
        <div ref={canvasContainerRef} className="flex-1 bg-white border border-venflo-border rounded-xl relative overflow-hidden" style={{ minHeight: '600px' }}>
          <div className="absolute top-4 left-1/2 -translate-x-1/2 text-[11px] font-bold text-venflo-text-soft tracking-[0.04em] whitespace-nowrap z-20 pointer-events-none">
            {(project.Proj_VenueName || 'VENUE').toUpperCase()} — MAIN HALL · DRAG DOORS, WINDOWS &amp; ASSETS TO ADJUST
          </div>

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
                        <AssetFootprint asset={asset} width={w} height={h} selected={isSel}
                          rotation={p.AsstP_Rotation || 0} label={p.AsstP_Label || asset.Asset_Name || ''} />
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
            return v.CmpV_X != null && v.CmpV_Y != null && (
              <div key={v.CmpV_ID} data-violation-pin className={`absolute transition-opacity ${openPin === v.CmpV_ID ? 'z-40' : 'z-30'} ${dimmed ? 'opacity-25' : ''}`} style={{ left: offsetX + v.CmpV_X * scale, top: offsetY + v.CmpV_Y * scale }}>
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
                  <div role="region" aria-label="Violation details" className="absolute w-[236px] bg-white border border-venflo-border rounded-lg shadow-[0_12px_28px_rgba(10,15,40,0.18)] p-3 z-10" style={{ left: '-100px', top: '-40px' }}>
                    <div className="mb-[5px] flex items-start justify-between gap-2">
                      <div className={`text-xs font-bold flex items-center gap-1.5 ${v.CmpV_Severity === 'critical' ? 'text-venflo-red' : 'text-[#9A6B00]'}`}>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M12 3l9 16H3l9-16z" stroke={v.CmpV_Severity === 'critical' ? '#D33B3B' : '#9A6B00'} strokeWidth="1.8" strokeLinejoin="round" /><path d="M12 10v4" stroke={v.CmpV_Severity === 'critical' ? '#D33B3B' : '#9A6B00'} strokeWidth="1.8" strokeLinecap="round" /><circle cx="12" cy="17" r="0.9" fill={v.CmpV_Severity === 'critical' ? '#D33B3B' : '#9A6B00'} /></svg>
                        {v.CmpV_Severity === 'critical' ? 'Critical' : 'Warning'} Violation
                      </div>
                      <button type="button" aria-label="Close violation details" onClick={() => setOpenPin(null)} className="-mr-1 -mt-1 rounded p-1 text-venflo-text-soft hover:bg-venflo-bg hover:text-venflo-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-venflo-blue">✕</button>
                    </div>
                    <div className="text-[11.5px] text-venflo-text-soft leading-relaxed mb-2">{v.CmpV_Message}</div>
                    {ruleFor(v) && (
                      <Link to="/planner/regulations/fire-codes" className="text-[11.5px] font-bold text-venflo-blue block mb-2 hover:underline">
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

        {/* RIGHT COLUMN — 312px */}
        <div className="w-[312px] min-w-[312px] flex flex-col gap-3.5">
          {/* Violation List — scrolls inside the card; the chatbot expansion
              trades some of its height back to the list. */}
          <div className="bg-white border border-venflo-border rounded-xl p-4">
            <div className="text-[11px] font-bold text-venflo-text-soft tracking-[0.08em] uppercase mb-3 flex items-center justify-between">
              Violation List
              <span className={`font-bold ${activeViolations.length > 0 ? 'text-venflo-red' : 'text-venflo-green'}`}>
                {activeViolations.length} active
              </span>
            </div>
            {activeViolations.length === 0 && (
              <div className="text-xs text-venflo-text-soft bg-venflo-green-tint rounded-lg p-3">
                ✅ No active violations. Run a compliance check to validate the current layout.
              </div>
            )}
            <div className={`overflow-y-auto pr-1 ${chatMax ? 'max-h-[200px]' : 'max-h-[360px]'}`}>
              {activeViolations.map((v) => (
                <button key={v.CmpV_ID} type="button" data-violation-trigger onClick={() => setOpenPin((current) => current === v.CmpV_ID ? null : v.CmpV_ID)}
                  aria-expanded={openPin === v.CmpV_ID}
                  className={`block w-full text-left rounded-lg p-3 mb-2.5 border cursor-pointer ${
                    v.CmpV_Severity === 'critical'
                      ? 'bg-venflo-red-tint border-[#F3D3D3]'
                      : 'bg-venflo-accent-light border-[#F0DDB0]'
                  }`}>
                  <div className={`flex items-center gap-[7px] text-[11.5px] font-bold mb-[5px] ${v.CmpV_Severity === 'critical' ? 'text-venflo-red' : 'text-[#9A6B00]'}`}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M12 3l9 16H3l9-16z" stroke={v.CmpV_Severity === 'critical' ? '#D33B3B' : '#9A6B00'} strokeWidth="1.8" strokeLinejoin="round" /><path d="M12 10v4" stroke={v.CmpV_Severity === 'critical' ? '#D33B3B' : '#9A6B00'} strokeWidth="1.8" strokeLinecap="round" /><circle cx="12" cy="17" r="0.9" fill={v.CmpV_Severity === 'critical' ? '#D33B3B' : '#9A6B00'} /></svg>
                    {v.CmpV_Severity === 'critical' ? 'Critical' : 'Warning'} — {ruleFor(v)?.Frcode_Title || 'Rule'}
                  </div>
                  <div className="text-[11.5px] text-venflo-text-soft leading-relaxed mb-2">{v.CmpV_Message}</div>
                  <div className="text-[11px] font-bold text-venflo-blue cursor-pointer">View on plan →</div>
                </button>
              ))}
            </div>
          </div>

          {/* AI Chatbot for Fire Code Compliance — rule answers plus this
              layout's unresolved violations for the rule asked about. */}
          <ComplianceChat
            projectId={id}
            open={chatOpen}
            onToggle={() => setChatOpen((value) => !value)}
            maximized={chatMax}
            onToggleMaximize={() => setChatMax((value) => !value)}
          />
        </div>
      </div>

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
            setToast(`Saved v${version.ProjV_Version} to the version history.`);
            setTimeout(() => setToast(''), 2800);
          }}
        />
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-venflo-blue text-white px-6 py-3 rounded-lg text-[13px] font-semibold shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
