import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { blueprintApi, captureApi } from '../../api/endpoints';
import { fetchProjects } from '../../store/projectSlice';
import { clearProjectCache, setCachedEditorTab } from '../canvas/editorCache';
import LayoutPreview from '../canvas/LayoutPreview';
import BlueprintTraceAdjuster from './BlueprintTraceAdjuster';
import BlueprintDraftEditor from './BlueprintDraftEditor';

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
    <section className="space-y-5 text-venflo-text">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link to={`/planner/projects/${projectId}/upload`} className="text-sm text-venflo-blue hover:underline">
            ← Upload another blueprint
          </Link>
          <h1 className="mt-2 text-xl font-bold">Review &amp; adjust traced floor plan</h1>
          <p className="mt-1 text-sm text-venflo-text-soft">
            Check the traced points and detected assets on your blueprint. Drag any point or asset if it needs correction, then approve to open the Layout Editor.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {fp && (
            <button
              type="button"
              onClick={() => setEditing((current) => !current)}
              disabled={loading || busy}
              className="rounded-lg border border-venflo-border bg-white px-4 py-2.5 text-sm font-semibold text-venflo-text hover:bg-venflo-gray-50 disabled:opacity-50"
            >
              {editing ? 'Close wall editor' : 'Edit walls & openings'}
            </button>
          )}
          <button
            type="button"
            disabled={loading || busy || !geometry || editing}
            onClick={approve}
            className="rounded-lg bg-venflo-blue px-5 py-2.5 text-sm font-bold text-white hover:bg-venflo-blue-light disabled:opacity-50"
          >
            {busy ? 'Opening Layout Editor…' : 'Approve & Open Editor'}
          </button>
        </div>
      </div>

      {loading && <p role="status" className="text-sm">Loading your traced floor plan…</p>}
      {error && (
        <p role="alert" className="rounded-lg border border-venflo-red/25 bg-venflo-red-tint p-3 text-sm text-venflo-red">
          {error}
        </p>
      )}

      {geometry && draft && (
        <>
          {editing && fp ? (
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
          ) : (
            <div className="grid gap-4 lg:grid-cols-2" aria-label="Review traced blueprint and floor plan preview">
              <BlueprintTraceAdjuster
                draft={draft}
                geometry={geometry}
                detectedAssets={workingAssets}
                onGeometryChange={handleGeometryChange}
                onAssetsChange={handleAssetsChange}
                dirty={dirty}
                onReset={resetAdjustments}
              />
              <section className="min-w-0 overflow-hidden rounded-xl border border-venflo-border bg-white">
                <div className="border-b border-venflo-border px-4 py-3">
                  <h2 className="text-sm font-bold text-venflo-text">Generated floor plan</h2>
                  <p className="text-xs text-venflo-text-soft">
                    {geometry.width} × {geometry.height} m
                    {draft.usable_area_m2 != null ? ` · ${draft.usable_area_m2} m² usable floor` : ''}
                    {workingAssets.length > 0 ? ` · ${workingAssets.length} detected asset${workingAssets.length === 1 ? '' : 's'} ready to place` : ''}
                  </p>
                </div>
                <LayoutPreview venue={geometry} maxHeight={500} />
              </section>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5" aria-label="Identified blueprint elements">
            <div className="rounded-lg border border-venflo-border bg-white p-3">
              <div className="text-[11px] font-semibold uppercase text-venflo-text-soft">Walls</div>
              <div className="mt-1 text-lg font-bold text-venflo-blue">{wallsCount}</div>
              <div className="text-xs text-venflo-text-soft">
                {wallsList.length ? `${fixedWallsCount} fixed · ${movableWallsCount} movable` : 'Perimeter & partitions'}
              </div>
            </div>
            <div className="rounded-lg border border-venflo-border bg-white p-3">
              <div className="text-[11px] font-semibold uppercase text-venflo-text-soft">Doors</div>
              <div className="mt-1 text-lg font-bold text-venflo-blue">{doorsCount}</div>
              <div className="text-xs text-venflo-text-soft">Entrances, exits &amp; interior</div>
            </div>
            <div className="rounded-lg border border-venflo-border bg-white p-3">
              <div className="text-[11px] font-semibold uppercase text-venflo-text-soft">Windows &amp; passages</div>
              <div className="mt-1 text-lg font-bold text-venflo-blue">{windowsCount + passagesCount}</div>
              <div className="text-xs text-venflo-text-soft">{windowsCount} windows · {passagesCount} passages</div>
            </div>
            <div className="rounded-lg border border-venflo-border bg-white p-3">
              <div className="text-[11px] font-semibold uppercase text-venflo-text-soft">Rooms / spaces</div>
              <div className="mt-1 text-lg font-bold text-venflo-blue">{spacesList.length || 1}</div>
              <div className="truncate text-xs text-venflo-text-soft">
                {spacesList.map((s) => s.name).join(', ') || 'Main Hall'}
              </div>
            </div>
            <div className="rounded-lg border border-venflo-border bg-white p-3">
              <div className="text-[11px] font-semibold uppercase text-venflo-text-soft">Detected assets</div>
              <div className="mt-1 text-lg font-bold text-venflo-blue">{workingAssets.length}</div>
              <div className="truncate text-xs text-venflo-text-soft">
                {workingAssets.length
                  ? workingAssets.map((a) => a.label).join(', ')
                  : featuresList.length
                    ? featuresList.map((f) => f.name || f.kind || 'Feature').join(', ')
                    : 'Tables, stages, booths'}
              </div>
            </div>
          </div>

          <p className="text-xs text-venflo-text-soft">
            {draft.scale_basis === 'estimated'
              ? 'Dimensions were estimated automatically from your image. You can fine-tune exact measurements anytime in the Layout Editor.'
              : draft.scale_basis === 'drawing_dimensions'
                ? 'Dimensions were read from the drawing. Fine-tune anything anytime in the Layout Editor.'
                : 'Review the traced outline and detected assets before opening the Layout Editor.'}
          </p>
          {!!draft.issues?.length && (
            <ul className="list-disc space-y-1 pl-5 text-xs text-venflo-text-soft">
              {draft.issues.map((note, index) => <li key={index}>{note}</li>)}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
