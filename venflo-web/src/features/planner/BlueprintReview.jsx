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

/* Detected assets carry a kind, not a library id. Match them to the closest
   asset in the shared library so the generated plan draws the same symbols the
   editor uses. */
const KIND_MATCHERS = {
  round_table: ['round', 'table'],
  rect_table: ['table'],
  stage: ['stage', 'platform'],
  chair: ['chair'],
  booth: ['booth'],
  registration: ['registration', 'desk'],
  buffet: ['buffet'],
  sofa: ['sofa', 'lounge'],
  cocktail_table: ['cocktail', 'high table'],
  exit_sign: ['exit'],
  fire_extinguisher: ['extinguisher'],
  signage: ['sign'],
};

function matchLibraryAsset(asset, library) {
  const needles = KIND_MATCHERS[asset?.kind] || [];
  if (!needles.length || !library.length) return null;
  return library.find((entry) => {
    const haystack = `${entry.Asset_Name || ''} ${entry.Asset_Category || ''}`.toLowerCase();
    return needles.some((needle) => haystack.includes(needle));
  }) || null;
}

export default function BlueprintReview({ projectId, assets = [] }) {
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

  async function finish(current) {
    await blueprintApi.apply(projectId, current.revision, true, true, true);
    clearProjectCache(projectId);
    setCachedEditorTab(projectId, { rightTab: 'venue', inspectorOpen: true, assetMode: 'browse' });
    await dispatch(fetchProjects()).unwrap();
    navigate(`/planner/projects/${projectId}/editor`, {
      state: { tab: 'venue', inspectorOpen: true, fromBlueprint: true },
    });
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
      await finish(current);
    } catch (e) {
      setError(e.message || 'Could not approve this floor plan. Please try again.');
      setBusy(false);
    }
  }

  /* The wall editor's "Save and open editor" path: the editor has already
     saved the corrected draft, so apply it and go straight to the Layout Editor. */
  async function saveAndOpen(next) {
    setDraft(next);
    setWorkingGeometry(next.geometry);
    setWorkingAssets(next.detected_assets || workingAssets);
    setDirty(false);
    setBusy(true);
    setError('');
    try {
      await finish(next);
    } catch (e) {
      setError(e.message || 'Could not open the Layout Editor. Please try again.');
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

  /* Detected assets are centre-based; the preview's placements are top-left
     based. Map them so the generated plan draws the assets, not just the room. */
  const detectedPlacements = workingAssets.map((asset, index) => {
    const match = matchLibraryAsset(asset, assets);
    const w = Number(asset.width) || Number(match?.Asset_Dimensions?.width) || 1;
    const h = Number(asset.height) || Number(match?.Asset_Dimensions?.height) || 1;
    return {
      AsstP_ID: asset.id || `detected-${index}`,
      AsstP_AssetID: match?.Asset_ID ?? asset.asset_id,
      AsstP_X: (Number(asset.x) || 0) - w / 2,
      AsstP_Y: (Number(asset.y) || 0) - h / 2,
      AsstP_Width: w,
      AsstP_Height: h,
      AsstP_Rotation: Number(asset.rotation) || 0,
      AsstP_Label: asset.label,
    };
  });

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
                onSaved={saveAndOpen}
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
                <div className="flex shrink-0 items-start justify-between gap-3 border-b border-venflo-border px-5 py-3">
                  <div className="min-w-0">
                    <h2 className="text-lg font-bold text-venflo-text">Generated floor plan</h2>
                    <p className="text-[12.5px] text-venflo-text-soft">
                      {geometry.width} × {geometry.height} m
                      {draft.usable_area_m2 != null ? ` · ${draft.usable_area_m2} m² usable floor` : ''}
                      {workingAssets.length > 0 ? ` · ${workingAssets.length} detected asset${workingAssets.length === 1 ? '' : 's'} ready to place` : ''}
                    </p>
                  </div>
                  {fp && (
                    <button type="button" onClick={() => setEditing(true)} disabled={loading || busy}
                      className={`${PILL_SECONDARY} !px-3.5 !py-2 !text-[12px]`}>
                      Edit walls &amp; openings
                    </button>
                  )}
                </div>
                <div className="vf-blueprint-stage flex-1 min-h-0 overflow-auto rounded-b-md p-2">
                  <LayoutPreview venue={geometry} placements={detectedPlacements} assets={assets} maxHeight={500} />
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

      {!editing && (
        <div className="flex flex-wrap items-center justify-end gap-2.5 shrink-0">
          <Link to={`/planner/projects/${projectId}/upload`} className={PILL_SECONDARY}>
            Upload a different blueprint
          </Link>
          <button type="button" className={`${PILL_PRIMARY} px-8 py-3.5 text-[14px]`}
            disabled={loading || busy || !geometry} onClick={approve}>
            {busy ? 'Opening Layout Editor…' : 'Approve & Open Editor'}
          </button>
        </div>
      )}
    </div>
  );
}
