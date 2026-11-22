import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Stage, Layer, Group, Rect, Shape, Text, Circle } from 'react-konva';
import BlueprintVenue from '../canvas/BlueprintVenue';
import { resolveVenueGeometry, venueClip } from '../../utils/venueGeometry';
import { formatSeconds, heatColor } from './heat';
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

  const totalW = bpWidth + 2.6;
  const totalH = bpHeight + 3.6;
  const scale = Math.min(
    Math.max((canvasSize.w - 40) / totalW, 1),
    Math.max((canvasSize.h - 40) / totalH, 1)
  );
  const offsetX = (canvasSize.w - totalW * scale) / 2 + 1.2 * scale;
  const offsetY = (canvasSize.h - totalH * scale) / 2 + 1.4 * scale;

  const heatmapBuckets = useMemo(() => {
    if (!heatmapOn || !heatmap?.grid?.length) return null;
    const buckets = new Map();
    const cellPx = heatmap.cell * scale;
    for (let i = 0; i < heatmap.grid.length; i += 1) {
      const v = heatmap.grid[i];
      const color = heatColor(heatmap.max > 0 ? v / heatmap.max : 0);
      if (!color) continue;
      const cx = i % heatmap.gx;
      const cy = Math.floor(i / heatmap.gx);
      let list = buckets.get(color);
      if (!list) {
        list = [];
        buckets.set(color, list);
      }
      list.push(cx * cellPx, cy * cellPx);
    }
    return { buckets, cellPx };
  }, [heatmapOn, heatmap, scale]);

  const drawHeatmap = useCallback((ctx) => {
    if (!heatmapBuckets) return;
    const { buckets, cellPx } = heatmapBuckets;
    ctx.save();
    ctx.globalAlpha = 0.45;
    for (const [color, coords] of buckets) {
      ctx.fillStyle = color;
      for (let i = 0; i < coords.length; i += 2) {
        ctx.fillRect(coords[i], coords[i + 1], cellPx, cellPx);
      }
    }
    ctx.restore();
  }, [heatmapBuckets]);

  return (
    <div ref={canvasContainerRef} className="flex-1 bg-white border border-venflo-border rounded-xl relative overflow-hidden" style={{ minHeight: '640px' }}>
      <div className="absolute inset-0" style={{
        backgroundImage: 'linear-gradient(rgba(26,43,109,0.07) 1px, transparent 1px), linear-gradient(90deg, rgba(26,43,109,0.07) 1px, transparent 1px)',
        backgroundSize: '24px 24px',
      }} />
      <div className="absolute top-4 left-1/2 -translate-x-1/2 text-[11px] font-bold text-venflo-text-soft tracking-[0.04em] flex items-center gap-1.5 whitespace-nowrap">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M12 2v20M4.5 6l15 12M19.5 6l-15 12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
        {(project?.Proj_VenueName || 'VENUE').toUpperCase()} · {preview ? 'CURRENT VENUE SNAPSHOT' : layout ? 'SAVED RUN LAYOUT' : 'CURRENT LAYOUT — RUN PLAN NOT SAVED'}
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
                    <AssetFootprint asset={asset} width={w} height={h} muted={heatmapOn}
                      rotation={p.rotation ?? p.AsstP_Rotation ?? 0} label={p.label || p.AsstP_Label || asset.Asset_Name || asset.name || ''} />
                  </Group>
                );
              })}
            </Group>
          </Layer>
          <Layer>
            <Group x={offsetX} y={offsetY}>
              {/* Heatmap overlay — single batched Shape */}
              {heatmapBuckets && (
                <Group listening={false} clipFunc={venueClip(resolvedGeometry, scale)}>
                  <Shape listening={false} sceneFunc={drawHeatmap} />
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

      {/* Heatmap hint */}
      {bottleneck && (
        <div className="absolute bottom-3.5 left-3.5 bg-white border border-venflo-border rounded-lg shadow-[0_6px_18px_rgba(10,15,40,0.10)] px-3 py-2 text-[11px] font-semibold text-venflo-text max-w-[250px] leading-relaxed">
          Heaviest congestion near the <b className="text-venflo-red">{bottleneck.zone}</b> zone —
          {bottleneck.count} agents packed a single 1 m² cell at {formatSeconds((bottleneck.step || 0) * 0.1)}.
        </div>
      )}

      {/* Scale bar */}
      <div className="absolute bottom-4 right-4 flex items-center gap-2 text-[10px] text-venflo-text-soft font-semibold">
        <div className="flex items-center">
          <span className="w-[26px] h-1 bg-venflo-text inline-block" />
          <span className="w-[26px] h-1 bg-venflo-border border border-venflo-text inline-block" />
        </div>
        0&nbsp;&nbsp;&nbsp;5m
      </div>
    </div>
  );
}
