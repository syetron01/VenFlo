import { memo } from 'react';
import { Ellipse, Group, Rect } from 'react-konva';
import { computeDynamicLayout, getDynamicAssetSpec, normalizeDynamicConfig } from './dynamicAssets';

function DynamicAssetSprite({ asset, width, height, config, muted = false }) {
  const spec = getDynamicAssetSpec(asset);
  if (!spec) return null;
  const normalized = normalizeDynamicConfig(asset, config);
  const { table, chairs } = computeDynamicLayout(spec.kind, width, height, normalized);
  // Three separately editable colours: the inside fill, the outline, and the
  // asset colour used for chairs / accents.
  const assetColor = config?.assetColor || asset?.Asset_Color || '#8B5A2B';
  const stroke = config?.outlineColor || assetColor;
  const fill = config?.insideColor || '#F3E8D9';
  const chairFill = config?.assetColor || '#E2E8F0';
  const chairBack = '#475569';
  const chairStroke = '#64748B';
  const opacity = muted ? 0.65 : 1;

  return (
    <Group opacity={opacity} listening={false}>
      {chairs.map((c, idx) => {
        const backH = Math.max(2, c.h * 0.28);
        return (
          <Group key={idx} x={c.x} y={c.y} rotation={c.rotation} listening={false}>
            <Rect
              x={-c.w / 2}
              y={-c.h / 2}
              width={c.w}
              height={c.h}
              fill={chairFill}
              stroke={chairStroke}
              strokeWidth={0.9}
              cornerRadius={[2, 2, 3, 3]}
              perfectDrawEnabled={false}
            />
            <Rect
              x={-c.w / 2}
              y={c.h / 2 - backH}
              width={c.w}
              height={backH}
              fill={chairBack}
              cornerRadius={[0, 0, 2.5, 2.5]}
              perfectDrawEnabled={false}
            />
          </Group>
        );
      })}
      {table.kind === 'round' || table.kind === 'oval' ? (
        <Ellipse
          x={table.cx}
          y={table.cy}
          radiusX={table.rx}
          radiusY={table.ry}
          fill={fill}
          stroke={stroke}
          strokeWidth={1.6}
          perfectDrawEnabled={false}
        />
      ) : (
        <Rect
          x={table.x}
          y={table.y}
          width={table.w}
          height={table.h}
          fill={fill}
          stroke={stroke}
          strokeWidth={1.6}
          cornerRadius={4}
          perfectDrawEnabled={false}
        />
      )}
    </Group>
  );
}

export default memo(DynamicAssetSprite);
