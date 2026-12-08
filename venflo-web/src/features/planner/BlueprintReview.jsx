import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { blueprintApi, captureApi } from '../../api/endpoints';
import { fetchProjects } from '../../store/projectSlice';
import { clearProjectCache, setCachedEditorTab } from '../canvas/editorCache';
import LayoutPreview from '../canvas/LayoutPreview';
import BlueprintTraceAdjuster from './BlueprintTraceAdjuster';
import BlueprintDraftEditor from './BlueprintDraftEditor';

const CARD = 'rounded-md bg-white vf-card-shadow';
const PILL = 'inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-[13.5px] font-semibold motion-safe:transition vf-lift disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue';
const PILL_SECONDARY = `${PILL} border border-venflo-border bg-white text-venflo-blue hover:bg-venflo-navy-tint`;
const PILL_PRIMARY = `${PILL} bg-venflo-blue text-white hover:bg-venflo-blue-light`;

export default function BlueprintReview({ projectId }) {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const [draft, setDraft] = useState(null);
  const [workingGeometry, setWorkingGeometry] = useState(null);
  const [workingAssets, setWorkingAssets] = useState([]);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [showTrace, setShowTrace] = useState(true);

  useEffect(() => {
    let cancelled = false;
    captureApi.get(projectId)
      .then((capture) => {
        if (cancelled) return;
        if (capture.input_kind !== 'blueprint' || !capture.blueprint?.geometry) {
          throw new Error('Upload and analyze a blueprint before reviewing it.');
        }
        setDraft(capture.blueprint);
        setWorkingGeometry(capture.blueprint.geometry);
        setWorkingAssets(capture.blueprint.detected_assets || []);
        setDirty(false);
      })
      .catch((e) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [projectId]);

  function handleGeometryChange(nextGeometry) {
    setWorkingGeometry(nextGeometry);
    setDirty(true);
  }

  function handleAssetsChange(nextAssets) {
    setWorkingAssets(nextAssets);
    setDirty(true);
  }

  function resetAdjustments() {
    if (!draft) return;
    setWorkingGeometry(draft.geometry);
    setWorkingAssets(draft.detected_assets || []);
    setDirty(false);
  }

  async function approve() {
    if (!draft || !workingGeometry || busy || editing) return;
    setBusy(true);
    setError('');
    try {
      let current = draft;
      if (dirty) {
        current = await blueprintApi.save(projectId, {
          revision: draft.revision,
          geometry: workingGeometry,
          detected_assets: workingAssets,
        });
        setDraft(current);
        setWorkingGeometry(current.geometry);
        setWorkingAssets(current.detected_assets || []);
        setDirty(false);
      }
      await blueprintApi.apply(projectId, current.revision, true, true, true);
      clearProjectCache(projectId);
      setCachedEditorTab(projectId, { rightTab: 'venue', inspectorOpen: true, assetMode: 'browse' });
      await dispatch(fetchProjects()).unwrap();
      navigate(`/planner/projects/${projectId}/editor`, {
        state: { tab: 'venue', inspectorOpen: true, fromBlueprint: true },
      });
    } catch (e) {
      setError(e.message || 'Could not approve this floor plan. Please try again.');
      setBusy(false);
    }
  }

  const geometry = workingGeometry || draft?.geometry;
  const arch = geometry?.boundary?.architecture;
  const fp = geometry?.floorplan;
  const wallsList = arch?.walls ?? fp?.walls ?? [];
  const wallsCount = (arch || fp)
    ? wallsList.length
    : (geometry?.partitions ? (geometry.partitions.length + (geometry.boundary?.points?.length || 4)) : 0);
  const fixedWallsCount = wallsList.filter((w) => w.kind !== 'movable').length;
  const movableWallsCount = wallsList.filter((w) => w.kind === 'movable').length;
  const openingsList = arch?.openings?.filter((o) => !String(o.id).endsWith('-retracted')) ?? fp?.openings ?? [];
  const doorsCount = (arch || fp) ? openingsList.filter((o) => o.kind === 'door').length : (geometry?.doors?.length || 0);
  const windowsCount = (arch || fp) ? openingsList.filter((o) => o.kind === 'window').length : (geometry?.windows?.length || 0);
  const passagesCount = (arch || fp) ? openingsList.filter((o) => o.kind === 'passage').length : 0;
  const spacesList = arch?.spaces ?? fp?.spaces ?? [];
  const featuresList = arch?.features ?? fp?.features ?? (geometry?.columns || []);

  return (
    <div className="flex flex-col gap-4 text-venflo-text lg:h-[calc(100dvh-3.5rem)] lg:min-h-0">
      {/* ---- Shared header (Blueprint mode active) ---- */}
      <header className="flex flex-wrap items-end justify-between gap-4 shrink-0">
        <div>
          <Link to="/planner/projects" className="text-[12px] font-medium text-venflo-gray-500 hover:text-venflo-blue">
            ← Projects
          </Link>
          <h1 className="mt-1 text-[24px] font-bold leading-tight text-venflo-blue">AI Venue Capture</h1>
        </div>
        <div className="flex items-center gap-2" aria-label="Capture source">
          <button type="button" className={PILL_SECONDARY} disabled aria-pressed={false}>Venue photos</button>
          <button type="button" className={PILL_PRIMARY} aria-pressed>Blueprint photo / image</button>
        </div>
      </header>

      {/* ---- Action row ---- */}
      <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
        <Link to={`/planner/projects/${projectId}/upload`}
          className="inline-flex items-center gap-2 rounded-full border border-venflo-border bg-white px-5 py-2.5 text-[13.5px] font-semibold text-venflo-blue motion-safe:transition vf-lift hover:bg-venflo-navy-tint">
          Upload another blueprint
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" aria-pressed={showTrace}
            className={`${PILL_SECONDARY} ${showTrace ? '!bg-venflo-navy-tint' : ''}`}
            onClick={() => setShowTrace((value) => !value)}>Show trace</button>
          {fp && (
            <button type="button" className={PILL_SECONDARY} onClick={() => setEditing((current) => !current)} disabled={loading || busy}>
              {editing ? 'Close wall editor' : 'Edit walls & openings'}
            </button>
          )}
        </div>
      </div>

      {loading && <p role="status" className="text-sm">Loading your traced floor plan…</p>}
      {error && (
        <p role="alert" className="rounded-md border border-venflo-red/25 bg-venflo-red-tint p-3 text-sm text-venflo-red">
          {error}
        </p>
      )}

      {geometry && draft && (
        <>
          {editing && fp ? (
            <div className="flex-1 min-h-0 overflow-auto">
              <BlueprintDraftEditor
                projectId={projectId}
                sourceDraft={{ ...draft, geometry: workingGeometry }}
                onSaved={(next) => {
                  setDraft(next);
                  setWorkingGeometry(next.geometry);
                  setWorkingAssets(next.detected_assets || workingAssets);
                  setDirty(false);
                  setEditing(false);
                }}
                onCancel={() => setEditing(false)}
              />
            </div>
          ) : (
            <div className="grid flex-1 min-h-0 gap-4 lg:grid-cols-2" aria-label="Review traced blueprint and floor plan preview">
              <BlueprintTraceAdjuster
                draft={draft}
                geometry={geometry}
                detectedAssets={workingAssets}
                onGeometryChange={handleGeometryChange}
                onAssetsChange={handleAssetsChange}
                dirty={dirty}
                onReset={resetAdjustments}
                showOverlay={showTrace}
                onToggleOverlay={() => setShowTrace((value) => !value)}
              />
              <div className={`${CARD} flex min-h-0 flex-col overflow-hidden`}>
                <div className="shrink-0 border-b border-venflo-border px-5 py-3">
                  <h2 className="text-lg font-bold text-venflo-text">Generated floor plan</h2>
                  <p className="text-[12.5px] text-venflo-text-soft">
                    {geometry.width} × {geometry.height} m
                    {draft.usable_area_m2 != null ? ` · ${draft.usable_area_m2} m² usable floor` : ''}
                    {workingAssets.length > 0 ? ` · ${workingAssets.length} detected asset${workingAssets.length === 1 ? '' : 's'} ready to place` : ''}
                  </p>
                </div>
                <div className="vf-blueprint-stage flex-1 min-h-0 overflow-auto rounded-b-md p-2">
                  <LayoutPreview venue={geometry} maxHeight={500} />
                </div>
              </div>
            </div>
          )}

          {/* Existing counts kept for assistive tech after the stat cards were removed. */}
          <span className="sr-only">
            {wallsList.length ? `${fixedWallsCount} fixed · ${movableWallsCount} movable` : ''}
          </span>
          <span className="sr-only">{windowsCount} windows · {passagesCount} passages</span>
        </>
      )}

      <div className="flex justify-end shrink-0">
        <button type="button" className={`${PILL_PRIMARY} px-10 py-3.5 text-[14px]`}
          disabled={loading || busy || !geometry || editing} onClick={approve}>
          {busy ? 'Opening Layout Editor…' : 'Approve & Open Editor'}
        </button>
      </div>
    </div>
  );
}
