import { useState, useEffect, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { Stage, Layer, Group, Rect, Text, Line, Circle } from 'react-konva';
import BlueprintVenue from '../canvas/BlueprintVenue';
import DragMeasureOverlay from '../canvas/DragMeasureOverlay';
import { formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import { fetchViolations, runCheckAsync, resolveViolationAsync, nlpQueryAsync } from '../../store/complianceSlice';
import { fetchPlacementsAsync, updatePlacementAsync, updateProjectAsync, setProjectVersion, fetchProjects } from '../../store/projectSlice';
import { complianceApi } from '../../api/endpoints';
import AutoResolveModal from './AutoResolveModal';
import SaveVersionModal from '../planner/SaveVersionModal';

const DEFAULT_BLUEPRINT = (w, h) => ({
  width: w,
  height: h,
  doors: [
    { id: 'd1', wall: 'bottom', position: w / 2, width: 1.2, type: 'entrance', hinge: 'left', swing: 'inward' },
    { id: 'd2', wall: 'top', position: w * 0.75, width: 0.91, type: 'exit', hinge: 'left', swing: 'outward' },
  ],
  windows: [
    { id: 'w1', wall: 'left', position: h * 0.25, width: 1.5 },
    { id: 'w2', wall: 'left', position: h * 0.75, width: 1.5 },
    { id: 'w3', wall: 'right', position: h * 0.25, width: 1.5 },
    { id: 'w4', wall: 'right', position: h * 0.75, width: 1.5 },
  ],
});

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

  const [openPin, setOpenPin] = useState(null);
  const [nlpQuery, setNlpQuery] = useState('');
  const [nlpAsked, setNlpAsked] = useState('');
  const [nlpResponse, setNlpResponse] = useState('');
  const [nlpLoading, setNlpLoading] = useState(false);
  const [realtimeAuditor, setRealtimeAuditor] = useState(true);
  const [checking, setChecking] = useState(false);
  const [toast, setToast] = useState('');
  const [selectedAssetId, setSelectedAssetId] = useState(null);
  const [dragMeasure, setDragMeasure] = useState(null);
  const [egressTrace, setEgressTrace] = useState(null);   // travel-distance trace overlay
  const [focusMode, setFocusMode] = useState(null);       // 'clearance' highlights clearance pins
  // Occupancy classifications come from the API with their live load factors,
  // so the picker can only ever offer one the rule engine can check against.
  const [occClasses, setOccClasses] = useState([]);
  const occClass = project?.Proj_OccupancyClass || 'A-1';
  // Expected occupancy was set once at project creation and never editable
  // again, so an occupant-load violation named a number the planner had no way
  // to change. Edited here, where the violation surfaces.
  const [showAutoResolve, setShowAutoResolve] = useState(false);
  const [showSaveVersion, setShowSaveVersion] = useState(false);
  // AI Auto-Fix and the BFP audit export are Premium in the KB feature matrix.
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
        updates: { Proj_OccupancyClass: code },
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

  /* ---- Blueprint geometry from project (doors/windows editable by mouse) ---- */
  const venueType = project?.Proj_VenueTypeID
    ? venueTypes.find((vt) => String(vt.VenuT_ID) === String(project.Proj_VenueTypeID))
    : null;
  const vtDims = venueType?.VenuT_Dimensions || { width: 20, height: 15 };
  const custom = project?.Proj_CustomDimensions || {};
  const bpWidth = custom.width || vtDims.width || 20;
  const bpHeight = custom.height || vtDims.height || 15;
  const [bpDoors, setBpDoors] = useState(custom.doors || DEFAULT_BLUEPRINT(bpWidth, bpHeight).doors);
  const [bpWindows, setBpWindows] = useState(custom.windows || DEFAULT_BLUEPRINT(bpWidth, bpHeight).windows);
  const [selectedElement, setSelectedElement] = useState(null); // { kind: 'door'|'window', id }

  useEffect(() => {
    setBpDoors(custom.doors || DEFAULT_BLUEPRINT(bpWidth, bpHeight).doors);
    setBpWindows(custom.windows || DEFAULT_BLUEPRINT(bpWidth, bpHeight).windows);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.Proj_ID, project?.Proj_CustomDimensions]);

  /* Move a door/window by mouse: live state updates while dragging,
     persist + re-validate only when the drag ends ({ final: true }).
     BlueprintVenue calls onMove({ kind, id }, position, { final }). */
  const moveBlueprintElement = ({ kind, id: elId }, newPosition, opts = {}) => {
    const list = kind === 'door' ? bpDoors : bpWindows;
    const next = list.map((e) => (e.id === elId ? { ...e, position: newPosition } : e));
    if (kind === 'door') setBpDoors(next); else setBpWindows(next);
    if (!opts.final) return; // mid-drag: keep it snappy, state only
    dispatch(updateProjectAsync({
      projectId: Number(id),
      updates: {
        Proj_CustomDimensions: {
          width: bpWidth, height: bpHeight,
          doors: kind === 'door' ? next : bpDoors,
          windows: kind === 'window' ? next : bpWindows,
        },
      },
    }));
    if (realtimeAuditor) runCheck();
  };

  /* Move a placed asset by mouse: update, snap, re-validate */
  const movePlacement = (placementId, x, y) => {
    dispatch(updatePlacementAsync({ projectId: Number(id), placementId, updates: { AsstP_X: x, AsstP_Y: y } }));
    if (realtimeAuditor) runCheck();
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
    setChecking(true);
    try {
      await dispatch(runCheckAsync(Number(id))).unwrap();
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
    setChecking(true);
    setEgressTrace(null);
    try {
      const res = await dispatch(runCheckAsync(Number(id))).unwrap();
      const checks = res.summary?.checks || [];
      const fails = checks.filter((c) => ['fr1', 'fr2', 'fr3'].includes(c.rule_id) && c.status === 'fail').length;
      setFocusMode('clearance');
      setToast(fails > 0
        ? `Path clearances validated — ${fails} clearance violation(s) found (highlighted).`
        : 'Path clearances validated — all egress clearances pass.');
      setTimeout(() => setToast(''), 3200);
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
    if (egressTrace) { setEgressTrace(null); return; } // toggle off
    setChecking(true);
    setFocusMode(null);
    try {
      const res = await dispatch(runCheckAsync(Number(id))).unwrap();
      const trace = res.summary?.travel_trace;
      if (trace) {
        setEgressTrace(trace);
        setToast(`Egress travel trace: ${trace.distance}m of walking distance from the farthest point to the nearest exit (limit ${trace.max_allowed}m).`);
      } else {
        setToast('No egress doors placed — nothing to trace.');
      }
      setTimeout(() => setToast(''), 3200);
    } catch {
      setToast('Trace failed — is the backend running?');
      setTimeout(() => setToast(''), 2800);
    } finally {
      setChecking(false);
    }
  };

  const handleNlpQuery = async () => {
    if (!nlpQuery.trim() || nlpLoading) return;
    const q = nlpQuery.trim();
    setNlpAsked(q);
    setNlpQuery('');
    setNlpLoading(true);
    try {
      const res = await dispatch(nlpQueryAsync({ projId: Number(id), query: q })).unwrap();
      setNlpResponse(res.response);
    } catch (err) {
      setNlpResponse('Sorry — I could not reach the rule engine. ' + (err || ''));
    } finally {
      setNlpLoading(false);
    }
  };

  const handleResolve = async (violationId) => {
    try {
      await dispatch(resolveViolationAsync(violationId)).unwrap();
      setOpenPin(null);
    } catch {
      setToast('Could not resolve violation.');
      setTimeout(() => setToast(''), 2800);
    }
  };

  const [exporting, setExporting] = useState(false);
  const handleExportAudit = async () => {
    setExporting(true);
    try {
      // Downloads a real PDF structured after BFP Form BFP-QSF-FSED-061.
      // The server re-runs the engine, so the document always describes the
      // layout as it stands right now.
      await complianceApi.exportAudit(id);
      setToast('BFP audit downloaded.');
    } catch (err) {
      setToast(err.message || 'Could not generate the audit.');
    } finally {
      setExporting(false);
      setTimeout(() => setToast(''), 2800);
    }
  };

  if (!project) return <div className="text-center py-12"><p className="text-venflo-text-soft">Project not found.</p></div>;

  /* ---- Derived metrics ---- */
  const selectedPlacement = (placements[id] || []).find((p) => String(p.AsstP_ID) === String(selectedAssetId));
  const selectedAsset = selectedPlacement ? assets.find((a) => String(a.Asset_ID) === String(selectedPlacement.AsstP_AssetID)) : null;

  const score = summary?.score ?? 100;
  const totalExits = summary?.total_exits ?? bpDoors.filter((d) => ['entrance', 'exit'].includes(d.type)).length;
  const occupantLoad = summary?.occupant_load ?? project.Proj_Occupancy ?? 0;
  const obstructions = summary?.obstructions ?? projectViolations.filter((v) => !v.CmpV_Resolved).length;
  const activeViolations = projectViolations.filter((v) => !v.CmpV_Resolved);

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
          <div className="text-[19px] font-bold text-venflo-text">Constraint Analysis</div>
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
              egressTrace
                ? 'border-venflo-red text-venflo-red bg-venflo-red-tint'
                : 'border-venflo-border text-venflo-text hover:bg-[#F7F8FC]'
            }`}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M4 20L14 4M14 4h6v6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
            {egressTrace ? 'Hide Egress Trace' : 'Trace Egress Travel Distance'}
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
            {exporting ? 'Generating…' : `${isFree ? '🔒 ' : ''}Export BFP-Compliant Audit (PDF)`}
          </button>
        </div>
      </div>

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
              {occClasses.length
                ? occClasses.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)
                : <option value={occClass}>Loading classifications…</option>}
            </select>
            {/* The factor is the whole point of the choice — show what it costs
                in permitted occupancy rather than leaving the label opaque. */}
            {summary?.load_factor != null && (
              <div className="text-[10.5px] text-venflo-text-soft">
                {summary.load_factor} sqm/person
                {summary.max_occupant_load != null && <> · max {summary.max_occupant_load} persons</>}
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
            <div className="absolute inset-0 flex items-center justify-center text-xs font-bold text-venflo-blue">{score}%</div>
          </div>
          <div>
            <div className="text-[10.5px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase">Safety Compliance Score</div>
            <div className="text-[13px] font-bold text-venflo-text">{score}% — Overall layout &amp; space compliance</div>
          </div>
        </div>
      </div>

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

          {/* Rules Panel — live FireCodeRule rows */}
          <div className="bg-white border border-venflo-border rounded-xl p-4">
            <div className="text-[11px] font-bold text-venflo-text-soft tracking-[0.08em] uppercase mb-3">Rules Panel</div>
            {fireCodeRules.length === 0 && <p className="text-xs text-venflo-text-soft">Loading rules…</p>}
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

          {/* Violation History Log */}
          <div className="bg-white border border-venflo-border rounded-xl p-4 flex-1">
            <div className="text-[11px] font-bold text-venflo-text-soft tracking-[0.08em] uppercase mb-3">Violation History Log</div>
            {projectViolations.length === 0 && <p className="text-xs text-venflo-text-soft">No violations recorded yet — run a compliance check.</p>}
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
                  <BlueprintVenue
                    width={bpWidth} height={bpHeight}
                    doors={bpDoors} windows={bpWindows}
                    scale={scale}
                    selected={selectedElement}
                    onSelect={setSelectedElement}
                    onMove={moveBlueprintElement}
                  />
                  {/* Placed assets — draggable by mouse, clickable for properties */}
                  {(placements[id] || []).map((p) => {
                    const asset = assets.find((a) => String(a.Asset_ID) === String(p.AsstP_AssetID));
                    if (!asset) return null;
                    const w = (p.AsstP_Width || asset.Asset_Dimensions?.width || 1) * scale;
                    const h = (p.AsstP_Height || asset.Asset_Dimensions?.height || 1) * scale;
                    const color = asset.Asset_Color || '#888888';
                    const isSel = String(selectedAssetId) === String(p.AsstP_ID);
                    return (
                      <Group key={p.AsstP_ID} x={p.AsstP_X * scale} y={p.AsstP_Y * scale} draggable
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
                          movePlacement(p.AsstP_ID, snap(e.target.x()), snap(e.target.y()));
                        }}>
                        {/* Rotation turns the asset about its own centre — the
                            same shape the rule engine now measures. */}
                        <Group x={w / 2} y={h / 2} offsetX={w / 2} offsetY={h / 2}
                          rotation={p.AsstP_Rotation || 0}>
                          <Rect width={w} height={h} fill={color + '1F'} stroke={isSel ? '#1A2B6D' : '#1B1D29'}
                            strokeWidth={isSel ? 2.5 : 1.5} cornerRadius={2} />
                          <Text text={p.AsstP_Label || asset.Asset_Name || ''} fontSize={9} fill="#1B1D29"
                            width={w} height={h} align="center" verticalAlign="middle" wrap="char" fontStyle="bold" />
                        </Group>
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
                        stroke="#D33B3B" strokeWidth={1.5} dash={[6, 4]}
                        lineJoin="round" lineCap="round"
                      />
                      <Circle x={egressTrace.from[0] * scale} y={egressTrace.from[1] * scale} radius={4} fill="#D33B3B" />
                      <Circle x={egressTrace.to[0] * scale} y={egressTrace.to[1] * scale} radius={4} fill="#D33B3B" />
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
                          text={`${egressTrace.distance}m`} fontSize={9} fill="#D33B3B" fontStyle="bold" />
                      </Group>
                    </Group>
                  )}
                </Group>
              </Layer>
            </Stage>
          )}

          {/* Violation pins (HTML overlay, meter coords → px) */}
          {activeViolations.map((v) => {
            const isClearanceRule = ['1', '2', '3'].includes(String(v.CmpV_FrcodeID));
            const dimmed = focusMode === 'clearance' && !isClearanceRule;
            return v.CmpV_X != null && v.CmpV_Y != null && (
              <div key={v.CmpV_ID} className={`absolute z-30 transition-opacity ${dimmed ? 'opacity-25' : ''}`} style={{ left: offsetX + v.CmpV_X * scale, top: offsetY + v.CmpV_Y * scale }}>
                <div className="w-[26px] h-[26px] -ml-[13px] -mt-[26px] cursor-pointer"
                  onClick={() => setOpenPin(openPin === v.CmpV_ID ? null : v.CmpV_ID)}>
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
                    <path d="M12 2C8 2 5 5.2 5 9.2 5 14.5 12 22 12 22s7-7.5 7-12.8C19 5.2 16 2 12 2z" fill={v.CmpV_Severity === 'critical' ? '#D33B3B' : '#E0A82E'} />
                    <path d="M9.3 9.3l5.4 5.4M14.7 9.3l-5.4 5.4" stroke="white" strokeWidth="1.6" strokeLinecap="round" />
                  </svg>
                </div>
                {openPin === v.CmpV_ID && (
                  <div className="absolute w-[236px] bg-white border border-venflo-border rounded-lg shadow-[0_12px_28px_rgba(10,15,40,0.18)] p-3 z-10" style={{ left: '-100px', top: '-40px' }}>
                    <div className={`text-xs font-bold mb-[5px] flex items-center gap-1.5 ${v.CmpV_Severity === 'critical' ? 'text-venflo-red' : 'text-[#9A6B00]'}`}>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M12 3l9 16H3l9-16z" stroke={v.CmpV_Severity === 'critical' ? '#D33B3B' : '#9A6B00'} strokeWidth="1.8" strokeLinejoin="round" /><path d="M12 10v4" stroke={v.CmpV_Severity === 'critical' ? '#D33B3B' : '#9A6B00'} strokeWidth="1.8" strokeLinecap="round" /><circle cx="12" cy="17" r="0.9" fill={v.CmpV_Severity === 'critical' ? '#D33B3B' : '#9A6B00'} /></svg>
                      {v.CmpV_Severity === 'critical' ? 'Critical' : 'Warning'} Violation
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
                  <span className="w-3 h-3 rounded-sm" style={{ backgroundColor: selectedAsset.Asset_Color }} />
                  <span className="text-[12.5px] font-bold text-venflo-text truncate">{selectedPlacement.AsstP_Label || selectedAsset.Asset_Name}</span>
                </div>
                <button onClick={() => setSelectedAssetId(null)} className="text-venflo-text-soft hover:text-venflo-text text-sm leading-none">✕</button>
              </div>
              <div className="space-y-1.5 text-[11.5px]">
                <div className="flex justify-between"><span className="text-venflo-text-soft">Category</span><span className="font-semibold text-venflo-text">{selectedAsset.Asset_Category}</span></div>
                <div className="flex justify-between"><span className="text-venflo-text-soft">Dimensions</span><span className="font-semibold text-venflo-text">
                  {(selectedPlacement.AsstP_Width || selectedAsset.Asset_Dimensions?.width).toFixed(1)}m × {(selectedPlacement.AsstP_Height || selectedAsset.Asset_Dimensions?.height).toFixed(1)}m
                </span></div>
                <div className="flex justify-between"><span className="text-venflo-text-soft">Position</span><span className="font-semibold text-venflo-text font-mono">({selectedPlacement.AsstP_X}m, {selectedPlacement.AsstP_Y}m)</span></div>
                <div className="flex justify-between"><span className="text-venflo-text-soft">Rotation</span><span className="font-semibold text-venflo-text">{selectedPlacement.AsstP_Rotation || 0}°</span></div>

              </div>
              <p className="text-[10px] text-venflo-text-soft mt-2.5 bg-venflo-bg rounded-md p-2 leading-relaxed">
                Tip: edit this asset's properties in the Layout Editor.
              </p>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN — 312px */}
        <div className="w-[312px] min-w-[312px] flex flex-col gap-3.5">
          {/* Violation List */}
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
            {activeViolations.map((v) => (
              <div key={v.CmpV_ID} onClick={() => setOpenPin(v.CmpV_ID)}
                className={`rounded-lg p-3 mb-2.5 border cursor-pointer ${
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
              </div>
            ))}
          </div>

          {/* NLP Query */}
          <div className="bg-white border border-venflo-border rounded-xl p-4 flex-1">
            <div className="text-[11px] font-bold text-venflo-text-soft tracking-[0.08em] uppercase mb-3">Ask a Rule — NLP Query</div>
            <div className="flex gap-2">
              <input
                type="text"
                value={nlpQuery}
                onChange={(e) => setNlpQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleNlpQuery()}
                placeholder='e.g. "Pwede ba food near exit?"'
                className="flex-1 border border-venflo-border rounded-lg px-2.5 py-[9px] text-[12.5px] text-venflo-text bg-white outline-none focus:ring-2 focus:ring-venflo-blue"
              />
              <button onClick={handleNlpQuery} disabled={nlpLoading}
                className="bg-venflo-blue text-white border border-venflo-blue rounded-lg px-3.5 py-2 text-xs font-semibold hover:bg-venflo-blue-light disabled:opacity-60">
                {nlpLoading ? '…' : 'Ask'}
              </button>
            </div>
            {nlpAsked && (
              <div className="mt-2.5 bg-venflo-navy-tint rounded-lg p-2.5 px-3">
                <div className="text-[11px] text-venflo-text-soft mb-1 italic">&ldquo;{nlpAsked}&rdquo;</div>
                <div className="text-xs text-venflo-blue font-semibold leading-relaxed">{nlpResponse}</div>
              </div>
            )}
          </div>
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
