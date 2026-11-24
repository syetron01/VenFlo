import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Line, Polyline, Text as SvgText } from 'react-native-svg';
import AppText from './AppText';
import type { PerMinutePoint } from '../api/types';

interface CrowdChartProps {
  points: PerMinutePoint[];
  width?: number;
}

const W = 320;
const H = 170;
const M = { top: 10, right: 10, bottom: 30, left: 34 };

function niceMax(value: number): number {
  if (value <= 5) return 5;
  const step = value > 100 ? 50 : value > 50 ? 20 : 10;
  return Math.ceil(value / step) * step;
}

function minutes(seconds: number): string {
  return `${(seconds / 60).toFixed(seconds % 60 === 0 ? 0 : 1)}`;
}

/** Hand-rolled SVG crowd-over-time chart — same language as web's FlowAnalytics. */
export default function CrowdChart({ points, width }: CrowdChartProps) {
  const [measuredWidth, setMeasuredWidth] = useState(width ?? W);
  const svgWidth = Math.max(240, (width ?? measuredWidth) - 24);
  const plotW = W - M.left - M.right;
  const plotH = H - M.top - M.bottom;

  if (points.length === 0) {
    return (
      <View className="items-center rounded-xl border border-venflo-border bg-white py-8">
        <AppText tone="soft" className="text-[12px]">
          No timeline samples recorded for this run.
        </AppText>
      </View>
    );
  }

  const chartPoints = points.length === 1
    ? [points[0], { ...points[0], t: Math.max(points[0].t + 10, 10) }]
    : points;

  const tMax = Math.max(1, chartPoints[chartPoints.length - 1].t);
  const yMax = niceMax(Math.max(...chartPoints.map((p) => Math.max(p.active, p.seated))));

  const x = (t: number) => M.left + (t / tMax) * plotW;
  const y = (value: number) => M.top + plotH - (value / yMax) * plotH;

  const activePoints = chartPoints.map((p) => `${x(p.t).toFixed(1)},${y(p.active).toFixed(1)}`).join(' ');
  const seatedPoints = chartPoints.map((p) => `${x(p.t).toFixed(1)},${y(p.seated).toFixed(1)}`).join(' ');

  const gridLines = [0, 1, 2, 3].map((i) => ({
    value: (yMax / 3) * i,
    y: y((yMax / 3) * i),
    label: String(Math.round((yMax / 3) * i)),
  }));

  const xTicks = [0, tMax / 2, tMax];

  return (
    <View
      className="rounded-xl border border-venflo-border bg-white p-3"
      onLayout={(e) => {
        if (width == null) setMeasuredWidth(e.nativeEvent.layout.width);
      }}
    >
      <Svg width={svgWidth} height={H} viewBox={`0 0 ${W} ${H}`}>
        {gridLines.map((line) => (
          <Line key={line.label} x1={M.left} y1={line.y} x2={W - M.right} y2={line.y} stroke="#EEF0F4" strokeWidth={1} />
        ))}
        {gridLines.map((line) => (
          <SvgText key={`label-${line.label}`} x={M.left - 6} y={line.y + 3} fontSize={8} fill="#6B7280" textAnchor="end">
            {line.label}
          </SvgText>
        ))}
        {xTicks.map((tick) => (
          <SvgText
            key={`x-${tick}`}
            x={x(tick)}
            y={H - M.bottom + 14}
            fontSize={8}
            fill="#6B7280"
            textAnchor={tick === 0 ? 'start' : tick === tMax ? 'end' : 'middle'}
          >
            {`${minutes(tick)} min`}
          </SvgText>
        ))}
        <Polyline points={seatedPoints} fill="none" stroke="#6B7280" strokeWidth={1.5} strokeDasharray="5,4" />
        <Polyline points={activePoints} fill="none" stroke="#1A2B6D" strokeWidth={2} strokeLinejoin="round" />
      </Svg>

      <View className="mt-1.5 flex-row items-center gap-4">
        <View className="flex-row items-center gap-1.5">
          <View className="h-2 w-4 rounded-sm bg-venflo-blue" />
          <AppText tone="soft" className="text-[10.5px]">
            Moving
          </AppText>
        </View>
        <View className="flex-row items-center gap-1.5">
          <View className="h-2 w-4 rounded-sm bg-venflo-gray-500" />
          <AppText tone="soft" className="text-[10.5px]">
            Seated
          </AppText>
        </View>
        <AppText tone="soft" className="ml-auto text-[10.5px]">
          every 5 s
        </AppText>
      </View>
    </View>
  );
}
