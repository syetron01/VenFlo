/**
 * AssetSnapGuidesOverlay — renders clean dashed blue alignment lines across
 * matching edges/centers (left, right, center / top, bottom, center) and
 * numeric distance labels for equal-spacing spans, with no text words.
 */

import { memo } from 'react';
import { Group, Line, Rect, Text } from 'react-konva';

const C_BLUE = '#3B82F6';
const TICK = 4;
const OVERHANG = 12;

function DistanceBadge({ x, y, text, width = 46 }) {
  return (
    <Group x={x - width / 2} y={y - 9} listening={false}>
      <Rect width={width} height={18} fill="white" cornerRadius={3} opacity={0.96} perfectDrawEnabled={false} listening={false} />
      <Text
        width={width}
        height={18}
        align="center"
        verticalAlign="middle"
        text={text}
        fontSize={10}
        fill={C_BLUE}
        fontStyle="bold"
        perfectDrawEnabled={false}
        listening={false}
      />
    </Group>
  );
}

function AssetSnapGuidesOverlay({ guides = [], scale = 25 }) {
  if (!guides?.length) return null;

  return (
    <Group listening={false} name="asset-snap-guides">
      {guides.map((guide, index) => {
        if (guide.kind === 'spacing') {
          const label = `${guide.gap.toFixed(2)} m`;
          return (
            <Group key={`space-${index}`} listening={false}>
              {guide.spans.map((span, sIdx) => {
                const a = span.from * scale;
                const b = span.to * scale;
                const c = span.cross * scale;
                const mid = (a + b) / 2;
                if (guide.axis === 'x') {
                  return (
                    <Group key={`span-${sIdx}`} listening={false}>
                      <Line points={[a, c, b, c]} stroke="white" strokeWidth={4} opacity={0.85} strokeScaleEnabled={false} perfectDrawEnabled={false} listening={false} />
                      <Line points={[a, c, b, c]} stroke={C_BLUE} strokeWidth={1.5} dash={[4, 4]} strokeScaleEnabled={false} perfectDrawEnabled={false} listening={false} />
                      <Line points={[a, c - TICK, a, c + TICK]} stroke={C_BLUE} strokeWidth={1.5} strokeScaleEnabled={false} perfectDrawEnabled={false} listening={false} />
                      <Line points={[b, c - TICK, b, c + TICK]} stroke={C_BLUE} strokeWidth={1.5} strokeScaleEnabled={false} perfectDrawEnabled={false} listening={false} />
                      <DistanceBadge x={mid} y={c} text={label} />
                    </Group>
                  );
                }
                return (
                  <Group key={`span-${sIdx}`} listening={false}>
                    <Line points={[c, a, c, b]} stroke="white" strokeWidth={4} opacity={0.85} strokeScaleEnabled={false} perfectDrawEnabled={false} listening={false} />
                    <Line points={[c, a, c, b]} stroke={C_BLUE} strokeWidth={1.5} dash={[4, 4]} strokeScaleEnabled={false} perfectDrawEnabled={false} listening={false} />
                    <Line points={[c - TICK, a, c + TICK, a]} stroke={C_BLUE} strokeWidth={1.5} strokeScaleEnabled={false} perfectDrawEnabled={false} listening={false} />
                    <Line points={[c - TICK, b, c + TICK, b]} stroke={C_BLUE} strokeWidth={1.5} strokeScaleEnabled={false} perfectDrawEnabled={false} listening={false} />
                    <DistanceBadge x={c} y={mid} text={label} />
                  </Group>
                );
              })}
            </Group>
          );
        }

        const isSubCenter = guide.kind === 'center-sub';
        const v = guide.value * scale;
        const s = guide.start * scale - OVERHANG;
        const e = guide.end * scale + OVERHANG;
        const points = guide.axis === 'x' ? [v, s, v, e] : [s, v, e, v];

        return (
          <Group key={`line-${index}`} listening={false}>
            <Line
              points={points}
              stroke="white"
              strokeWidth={isSubCenter ? 3 : 4}
              opacity={0.85}
              strokeScaleEnabled={false}
              perfectDrawEnabled={false}
              listening={false}
            />
            <Line
              points={points}
              stroke={C_BLUE}
              strokeWidth={isSubCenter ? 1.25 : 1.75}
              opacity={isSubCenter ? 0.65 : 0.95}
              dash={[5, 5]}
              strokeScaleEnabled={false}
              perfectDrawEnabled={false}
              listening={false}
            />
          </Group>
        );
      })}
    </Group>
  );
}

export default memo(AssetSnapGuidesOverlay);
