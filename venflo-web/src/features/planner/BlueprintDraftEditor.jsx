import { useEffect, useMemo, useRef, useState } from 'react';
import { Stage, Layer, Group } from 'react-konva';
import { blueprintApi, canvasApi } from '../../api/endpoints';
import { CANVAS_SCALE } from '../canvas/canvasScale';
import useVenueStructure from '../canvas/useVenueStructure';

function withSourceReference(draft) {
  const geometry = draft.geometry;
  if (!geometry.floorplan) return geometry;
  const bounds = draft.quality?.evidence?.plan_bounds;
  const width = geometry.width, height = geometry.height;
  const reference = bounds
    ? { x: -bounds[0] / (bounds[2] - bounds[0]) * width,
      y: -bounds[1] / (bounds[3] - bounds[1]) * height,
      width: 1000 / (bounds[2] - bounds[0]) * width,
      height: 1000 / (bounds[3] - bounds[1]) * height, rotation: 0 }
    : { x: 0, y: 0, width, height, rotation: 0 };
  return { ...geometry, floorplan: { ...geometry.floorplan,
    reference: geometry.floorplan.reference || { ...reference, url: draft.image_url } } };
}

export default function BlueprintDraftEditor({ projectId, sourceDraft, onSaved, onCancel }) {
  const stageRef = useRef(null);
  const viewRef = useRef({ x: 0, y: 0, zoom: 100 });
  const wrapRef = useRef(null);
  const [size, setSize] = useState({ width: 0, height: 570 });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const geometry = useMemo(() => withSourceReference(sourceDraft), [sourceDraft]);

  useEffect(() => {
    const element = wrapRef.current;
    if (!element) return undefined;
    const measure = () => setSize({ width: element.clientWidth, height: 570 });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const controller = useVenueStructure({ projectId, geometry, active: true,
    stageRef, viewRef, handActive: false, autoSave: false, cacheEnabled: false,
    structuralOnly: true, initialUnderlay: true,
    previewRequest: canvasApi.previewStructure });
  const fit = Math.min(1, (size.width - 40) / (geometry.width * CANVAS_SCALE),
    (size.height - 40) / (geometry.height * CANVAS_SCALE));
  const zoom = Math.max(10, fit * 100);
  const x = (size.width - geometry.width * CANVAS_SCALE * zoom / 100) / 2;
  const y = (size.height - geometry.height * CANVAS_SCALE * zoom / 100) / 2;
  viewRef.current = { x, y, zoom };

  async function saveDraft() {
    if (!controller.draft || saving) return;
    setSaving(true); setSaveError('');
    try {
      const compiled = await canvasApi.previewStructure(projectId, controller.draft);
      const saved = await blueprintApi.save(projectId, { revision: sourceDraft.revision, geometry: compiled });
      onSaved(saved);
    } catch (error) {
      setSaveError(error.message || 'Could not save the corrected draft.');
    } finally { setSaving(false); }
  }

  return <section className="overflow-hidden rounded-md bg-white vf-card-shadow" aria-label="Correct generated blueprint draft">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-venflo-border p-5">
      <div>
        <h2 className="text-lg font-bold text-venflo-text">Correct the draft against the source</h2>
        <p className="mt-1 text-[12.5px] text-venflo-text-soft">Draw missing walls and rooms, adjust openings and names, then save. The source image is shown under the draft.</p>
      </div>
      <button type="button" onClick={onCancel}
        className="rounded-full border border-venflo-border bg-white px-4 py-2 text-xs font-semibold text-venflo-blue hover:bg-venflo-navy-tint focus-visible:outline focus-visible:outline-2 focus-visible:outline-venflo-blue">
        Close wall editor
      </button>
    </div>
    {saveError && <p role="alert" className="border-b border-venflo-red/25 bg-venflo-red-tint px-4 py-2 text-sm text-venflo-red">{saveError}</p>}
    <div className="grid lg:grid-cols-[minmax(0,1fr)_320px]">
      <div ref={wrapRef} className="relative min-w-0 bg-[#F5F7FA]">
        {size.width > 0 && <Stage ref={stageRef} width={size.width} height={size.height}
          onClick={controller.click} onTap={controller.click} onMouseMove={controller.pointerMove} onTouchMove={controller.pointerMove}>
          <Layer><Group x={x} y={y} scaleX={zoom / 100} scaleY={zoom / 100}>{controller.scene}</Group></Layer>
        </Stage>}
        {controller.overlays}
      </div>
      <div className="flex h-[570px] flex-col overflow-hidden border-t border-venflo-border lg:border-l lg:border-t-0">{controller.panel}</div>
    </div>
    <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-venflo-border p-5">
      <button type="button" onClick={onCancel}
        className="rounded-full border border-venflo-border bg-white px-4 py-2 text-xs font-semibold text-venflo-blue hover:bg-venflo-navy-tint focus-visible:outline focus-visible:outline-2 focus-visible:outline-venflo-blue">
        Cancel
      </button>
      <button type="button" onClick={saveDraft} aria-label="Save corrected draft"
        disabled={saving || controller.pending || !controller.draft}
        className="rounded-full bg-venflo-blue px-5 py-2 text-xs font-bold text-white hover:bg-venflo-blue-light disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue">
        {saving ? 'Checking corrections…' : 'Save and open editor'}
      </button>
    </div>
  </section>;
}
