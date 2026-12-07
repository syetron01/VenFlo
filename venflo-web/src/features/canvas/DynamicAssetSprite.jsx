import { memo } from 'react';
import { Ellipse, Group, Rect } from 'react-konva';
import { computeDynamicLayout, getDynamicAssetSpec, normalizeDynamicConfig } from './dynamicAssets';

function DynamicAssetSprite({ asset, width, height, config, muted = false }) {
  const spec = getDynamicAssetSpec(asset);
  if (!spec) return null;
  const normalized = normalizeDynamicConfig(asset, config);
  const { table, chairs } = computeDynamicLayout(spec.kind, width, height, normalized);
  const stroke = asset?.Asset_Color || '#8B5A2B';
  const fill = '#F3E8D9';
  const innerStroke = '#D4BCA0';
  const chairFill = '#E2E8F0';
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
        <>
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
          <Ellipse
            x={table.cx}
            y={table.cy}
            radiusX={Math.max(1, table.rx - 3)}
            radiusY={Math.max(1, table.ry - 3)}
            stroke={innerStroke}
            strokeWidth={0.8}
            perfectDrawEnabled={false}
          />
        </>
      ) : (
        <>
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
          <Rect
            x={table.x + 2.5}
            y={table.y + 2.5}
            width={Math.max(1, table.w - 5)}
            height={Math.max(1, table.h - 5)}
            stroke={innerStroke}
            strokeWidth={0.8}
            cornerRadius={2.5}
            perfectDrawEnabled={false}
          />
        </>
      )}
    </Group>
  );
}

export default memo(DynamicAssetSprite);
