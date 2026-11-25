import { View } from 'react-native';
import Svg, { Circle, Line, Polygon, Rect, Text as SvgText } from 'react-native-svg';
import type { CaptureCornerKey } from '../../api/types';

export interface WallSpec {
  key: CaptureCornerKey;
  wall: 'front' | 'right' | 'back' | 'left';
  shortLabel: string;
  label: string;
}

export const CAPTURE_WALLS: WallSpec[] = [
  { key: 'Back-Right', wall: 'front', shortLabel: 'Front', label: 'Front wall' },
  { key: 'Back-Left', wall: 'right', shortLabel: 'Right', label: 'Right wall' },
  { key: 'Front-Left', wall: 'back', shortLabel: 'Back', label: 'Back wall' },
  { key: 'Front-Right', wall: 'left', shortLabel: 'Left', label: 'Left wall' },
];

interface Props {
  active: CaptureCornerKey;
  captured: CaptureCornerKey[];
  warned?: CaptureCornerKey[];
  size?: number;
}

export default function VenueMiniMap({ active, captured, warned = [], size = 76 }: Props) {
  const x0 = 18;
  const y0 = 18;
  const x1 = 82;
  const y1 = 82;
  const midX = 50;
  const midY = 50;

  const geometry: Record<
    WallSpec['wall'],
    { edge: [number, number, number, number]; cam: [number, number]; label: [number, number] }
  > = {
    front: { edge: [x0, y1, x1, y1], cam: [midX, y0 + 14], label: [midX, y1 + 12] },
    right: { edge: [x1, y0, x1, y1], cam: [x0 + 14, midY], label: [x1 + 10, midY + 3] },
    back: { edge: [x0, y0, x1, y0], cam: [midX, y1 - 14], label: [midX, y0 - 5] },
    left: { edge: [x0, y0, x0, y1], cam: [x1 - 14, midY], label: [x0 - 10, midY + 3] },
  };

  const activeSpec = CAPTURE_WALLS.find((w) => w.key === active) ?? CAPTURE_WALLS[0];
  const view = geometry[activeSpec.wall];

  return (
    <View
      pointerEvents="none"
      style={{
        width: size,
        height: size,
        borderRadius: 14,
        backgroundColor: 'rgba(6, 10, 22, 0.72)',
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.18)',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Svg width={size - 6} height={size - 6} viewBox="0 0 100 100">
        <Rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill="rgba(255,255,255,0.06)" rx={3} />
        <Polygon
          points={`${view.cam[0]},${view.cam[1]} ${view.edge[0]},${view.edge[1]} ${view.edge[2]},${view.edge[3]}`}
          fill="rgba(96, 165, 250, 0.24)"
          stroke="rgba(147, 197, 253, 0.55)"
          strokeWidth={1}
          strokeDasharray="3,2"
        />
        {CAPTURE_WALLS.map((w) => {
          const g = geometry[w.wall];
          const isCurrent = w.key === active;
          const isWarn = warned.includes(w.key);
          const isSaved = captured.includes(w.key);
          const stroke = isCurrent
            ? '#60A5FA'
            : isWarn
              ? '#FBBF24'
              : isSaved
                ? '#4ADE80'
                : 'rgba(255,255,255,0.34)';
          return (
            <Line
              key={w.key}
              x1={g.edge[0]}
              y1={g.edge[1]}
              x2={g.edge[2]}
              y2={g.edge[3]}
              stroke={stroke}
              strokeWidth={isCurrent ? 4 : isSaved ? 3 : 1.75}
              strokeLinecap="round"
            />
          );
        })}
        {CAPTURE_WALLS.map((w) => {
          const g = geometry[w.wall];
          const isCurrent = w.key === active;
          return (
            <SvgText
              key={`lbl-${w.key}`}
              x={g.label[0]}
              y={g.label[1]}
              fontSize={8}
              fontWeight={isCurrent ? '700' : '500'}
              fill={isCurrent ? '#FFFFFF' : 'rgba(255,255,255,0.58)'}
              textAnchor="middle"
            >
              {w.shortLabel[0]}
            </SvgText>
          );
        })}
        <Circle cx={view.cam[0]} cy={view.cam[1]} r={4.5} fill="#60A5FA" stroke="#FFFFFF" strokeWidth={1.5} />
      </Svg>
    </View>
  );
}
