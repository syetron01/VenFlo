import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Stage, Layer, Group, Rect, Shape, Text, Circle } from 'react-konva';
import BlueprintVenue from '../canvas/BlueprintVenue';
import { geometryBounds, resolveVenueGeometry, venueClip } from '../../utils/venueGeometry';
import { heatColorRgba } from './heat';
import AssetFootprint from '../canvas/AssetFootprint';

const MemoBlueprintVenue = memo(BlueprintVenue);

export default function FlowSnapshotCanvas({
  project,
  venueTypes = [],
  placements = [],
  assets = [],
  heatmap = null,
  bottleneck = null,
  heatmapOn = true,
  layout = null,
  preview = false,
  tourId = null,
  // Opening the bottleneck's zone detail. The marker is the affordance, so it
  // has to be clickable — it rendered with `listening={false}` and a click did
  // nothing at all.
  onSelectBottleneck = null,
  bottleneckSelected = false,
}) {
  const venueType = project?.Proj_VenueTypeID
    ? venueTypes.find((vt) => String(vt.VenuT_ID) === String(project.Proj_VenueTypeID))
    : null;
  const resolvedGeometry = layout?.geometry || resolveVenueGeometry(project, venueType);
  const bpWidth = resolvedGeometry.width;
  const bpHeight = resolvedGeometry.height;
  const bpDoors = resolvedGeometry.doors;
  const bpWindows = resolvedGeometry.windows;

  const canvasContainerRef = useRef(null);
  const [canvasSize, setCanvasSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = canvasContainerRef.current;
    if (!el) return undefined;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      setCanvasSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(el);
    window.addEventListener('resize', measure);
    return () => { observer?.disconnect(); window.removeEventListener('resize', measure); };
  }, []);

  const assetsById = useMemo(
    () => new Map(assets.map((a) => [String(a.Asset_ID), a])),
    [assets]
  );

  const bounds = useMemo(() => geometryBounds(resolvedGeometry), [resolvedGeometry]);

  const contentW = Math.max(bounds.maxX - bounds.minX, 1);
  const contentH = Math.max(bounds.maxY - bounds.minY, 1);
  const topPad = 52;
  const bottomPad = 40;
  const availW = Math.max(canvasSize.w - 64, 1);
  const availH = Math.max(canvasSize.h - topPad - bottomPad, 1);
  const scale = Math.min(
    Math.max(availW / contentW, 1),
    Math.max(availH / contentH, 1)
  );
  const offsetX = (canvasSize.w - contentW * scale) / 2 - bounds.minX * scale;
  const offsetY = topPad + (availH - contentH * scale) / 2 - bounds.minY * scale;

  const heatmapSurface = useMemo(() => {
    if (!heatmapOn || !heatmap?.grid?.length || !heatmap.gx || !heatmap.gy) return null;
    if (typeof document === 'undefined') return null;
    const { gx, gy, grid, max, cell } = heatmap;
    if (!(max > 0)) return null;

    const sub = Math.max(2, Math.min(8, Math.floor(320 / Math.max(gx, gy, 1))));
    const w = gx * sub;
    const h = gy * sub;
    const offscreen = document.createElement('canvas');
    offscreen.width = w;
    offscreen.height = h;
    const offCtx = offscreen.getContext('2d');
    if (!offCtx) return null;

    const img = offCtx.createImageData(w, h);
    const data = img.data;
    const sample = (ix, iy) => {
      const cx = Math.min(gx - 1, Math.max(0, ix));
      const cy = Math.min(gy - 1, Math.max(0, iy));
      return (grid[cy * gx + cx] || 0) / max;
    };

    for (let py = 0; py < h; py += 1) {
      const fy = (py + 0.5) / sub - 0.5;
      const y0 = Math.floor(fy);
      const ty = fy - y0;
      for (let px = 0; px < w; px += 1) {
        const fx = (px + 0.5) / sub - 0.5;
        const x0 = Math.floor(fx);
        const tx = fx - x0;
        const v00 = sample(x0, y0);
        const v10 = sample(x0 + 1, y0);
        const v01 = sample(x0, y0 + 1);
        const v11 = sample(x0 + 1, y0 + 1);
        const v = (v00 * (1 - tx) + v10 * tx) * (1 - ty)
          + (v01 * (1 - tx) + v11 * tx) * ty;
        const [r, g, b, a] = heatColorRgba(v);
        const idx = (py * w + px) * 4;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = a;
      }
    }
    offCtx.putImageData(img, 0, 0);
    return { canvas: offscreen, widthPx: gx * cell * scale, heightPx: gy * cell * scale };
  }, [heatmapOn, heatmap, scale]);

  const heatShapeRef = useRef(null);
  const drawHeatmap = useCallback((ctx) => {
    if (!heatmapSurface) return;
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(heatmapSurface.canvas, 0, 0, heatmapSurface.widthPx, heatmapSurface.heightPx);
    ctx.restore();
  }, [heatmapSurface]);

  useEffect(() => {
    heatShapeRef.current?.getLayer()?.batchDraw();
  }, [drawHeatmap]);

  return (
    <div ref={canvasContainerRef} data-tour={tourId || undefined} className="flex-1 min-w-0 min-h-[440px] h-full bg-white border border-venflo-border rounded-xl relative overflow-hidden">
      <div className="absolute top-3.5 left-1/2 -translate-x-1/2 z-10 inline-flex items-center gap-1.5 rounded-full border border-venflo-border bg-white/90 px-3 py-1 text-[11px] font-semibold text-venflo-text shadow-xs whitespace-nowrap pointer-events-none">
        <span className="h-2 w-2 rounded-full bg-venflo-blue" aria-hidden="true" />
        <span>{project?.Proj_Name || project?.Proj_VenueName || 'Floor Plan'}</span>
        <span className="text-venflo-text-soft">·</span>
        <span className="text-venflo-text-soft">{preview ? 'Venue Preview' : 'Crowd Density Heat Map'}</span>
      </div>

      {canvasSize.w > 0 && (
        <Stage width={canvasSize.w} height={canvasSize.h}>
          <Layer listening={false}>
            <Group x={offsetX} y={offsetY}>
              <MemoBlueprintVenue
                width={bpWidth} height={bpHeight}
                doors={bpDoors} windows={bpWindows}
                columns={resolvedGeometry.columns}
                partitions={resolvedGeometry.partitions}
                boundary={resolvedGeometry.boundary}
                scale={scale}
                interactive={false}
                dimensions={false}
              />
              {/* Placed assets — read-only */}
              {(layout?.placements || placements).map((p, index) => {
                const asset = layout ? p : assetsById.get(String(p.AsstP_AssetID));
                if (!asset) return null;
                const w = (p.w || p.AsstP_Width || asset.Asset_Dimensions?.width || 1) * scale;
                const h = (p.h || p.AsstP_Height || asset.Asset_Dimensions?.height || 1) * scale;
                return (
                  <Group key={p.AsstP_ID ?? index} x={(p.x ?? p.AsstP_X) * scale} y={(p.y ?? p.AsstP_Y) * scale} listening={false}>
                    {/* Rotation about the asset centre — what the simulation
                        engine treated as an obstacle when the run was made. */}
                    <AssetFootprint asset={asset} width={w} height={h} config={p.AsstP_Config ?? p.config ?? (p.seats ? { chairs: p.seats } : null)} muted={heatmapOn}
                      rotation={p.rotation ?? p.AsstP_Rotation ?? 0} showLabel={false} />
                  </Group>
                );
              })}
            </Group>
          </Layer>
          <Layer>
            <Group x={offsetX} y={offsetY}>
              {/* Heatmap overlay — smooth thermal canvas */}
              {heatmapSurface && (
                <Group listening={false} clipFunc={venueClip(resolvedGeometry, scale)}>
                  <Shape ref={heatShapeRef} listening={false} sceneFunc={drawHeatmap} />
                </Group>
              )}
              {/* Bottleneck marker — clickable when the caller can show its zone. */}
              {bottleneck?.cell && (
                <Group x={bottleneck.cell[0] * scale} y={bottleneck.cell[1] * scale}
                  listening={Boolean(onSelectBottleneck)}
                  {...(onSelectBottleneck ? {
                    onClick: () => onSelectBottleneck(bottleneck.zone),
                    onTap: () => onSelectBottleneck(bottleneck.zone),
                    onMouseEnter: (e) => { e.target.getStage().container().style.cursor = 'pointer'; },
                    onMouseLeave: (e) => { e.target.getStage().container().style.cursor = 'default'; },
                  } : {})}>
                  <Circle radius={5} fill="#D33B3B" />
                  <Circle radius={bottleneckSelected ? 13 : 10} stroke="#D33B3B"
                    strokeWidth={bottleneckSelected ? 2.4 : 1.4} dash={bottleneckSelected ? undefined : [3, 2]} />
                  <Group x={12} y={-8}>
                    <Rect width={bottleneckSelected ? 84 : 64} height={16}
                      fill={bottleneckSelected ? '#FDECEC' : 'white'} opacity={0.95} cornerRadius={3} />
                    <Text width={bottleneckSelected ? 84 : 64} height={16} align="center" verticalAlign="middle"
                      text={bottleneckSelected ? `${bottleneck.count} peak · view` : `${bottleneck.count} peak`}
                      fontSize={9} fill="#D33B3B" fontStyle="bold" />
                  </Group>
                </Group>
              )}
            </Group>
          </Layer>
        </Stage>
      )}

      {/* Scale bar */}
      {(() => {
        const scaleBarMeters = [20, 10, 5, 2, 1].find((m) => m * scale <= 100) || 1;
        const halfBarPx = Math.max(12, Math.round((scaleBarMeters * scale) / 2));
        return (
          <div className="absolute bottom-4 right-4 flex items-center gap-2 text-[10px] text-venflo-text-soft font-semibold">
            <div className="flex items-center">
              <span className="h-1 bg-venflo-text inline-block" style={{ width: halfBarPx }} />
              <span className="h-1 bg-venflo-border border border-venflo-text inline-block" style={{ width: halfBarPx }} />
            </div>
            0&nbsp;&nbsp;&nbsp;{scaleBarMeters}m
          </div>
        );
      })()}
    </div>
  );
}
