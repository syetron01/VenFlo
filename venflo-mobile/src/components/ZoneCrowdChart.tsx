import { useState } from 'react';
import { TouchableOpacity, View } from 'react-native';
import Svg, { Circle, Line, Path, Polyline, Text as SvgText } from 'react-native-svg';
import type { PerMinutePoint } from '../api/types';
import AppText from './AppText';
import Card from './Card';
import {
  ZONE_CHART_LAYOUT,
  extractZoneSeries,
  formatDurationSeconds,
  zoneLabel,
} from './zoneSeries';

interface ZoneCrowdChartProps {
  points: PerMinutePoint[];
  zone: string;
  onClose?: () => void;
}

export default function ZoneCrowdChart({ points, zone, onClose }: ZoneCrowdChartProps) {
  const [containerWidth, setContainerWidth] = useState(320);
  const series = extractZoneSeries(points, zone);
  const { l: plotL, r: plotR, t: plotT, b: plotB, w: W, h: H } = ZONE_CHART_LAYOUT;
  const title = `${zoneLabel(zone)} crowding over time`;

  if (!series) {
    return (
      <Card className="p-4">
        <View className="flex-row items-center justify-between gap-2">
          <AppText variant="body-bold" className="text-[13px] flex-1">
            {title}
          </AppText>
          {onClose ? (
            <TouchableOpacity onPress={onClose} accessibilityRole="button" hitSlop={8}>
              <AppText variant="body-semibold" tone="blue" className="text-[12px]">
                Close
              </AppText>
            </TouchableOpacity>
          ) : null}
        </View>
        <AppText tone="soft" className="mt-2 text-[12px]">
          This run has no per-zone time series for the {zoneLabel(zone)} zone.
        </AppText>
      </Card>
    );
  }

  const svgWidth = Math.max(240, containerWidth - 24);

  return (
    <Card className="p-3">
      <View
        onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width + 24)}
      >
        <View className="mb-2 flex-row items-center justify-between gap-2">
          <AppText variant="body-bold" className="text-[12.5px] flex-1">
            {title}
          </AppText>
          <View className="rounded-full bg-[#FDECEC] px-2.5 py-0.5">
            <AppText variant="body-bold" className="text-[10.5px]" style={{ color: '#D33B3B' }}>
              Peak {series.peak.value} @ {formatDurationSeconds(series.peak.t)}
            </AppText>
          </View>
          {onClose ? (
            <TouchableOpacity onPress={onClose} accessibilityRole="button" hitSlop={8}>
              <AppText variant="body-semibold" tone="blue" className="text-[11.5px]">
                Close
              </AppText>
            </TouchableOpacity>
          ) : null}
        </View>

        <Svg width={svgWidth} height={150} viewBox={`0 0 ${W} ${H}`}>
          <Line x1={plotL} y1={plotT} x2={plotL} y2={plotB} stroke="#E2E5EE" strokeWidth={1} />
          <Line x1={plotL} y1={plotB} x2={plotR} y2={plotB} stroke="#E2E5EE" strokeWidth={1} />
          <Line
            x1={plotL}
            y1={(plotB + plotT) / 2}
            x2={plotR}
            y2={(plotB + plotT) / 2}
            stroke="#E2E5EE"
            strokeWidth={1}
            strokeDasharray="3,3"
          />
          <SvgText x={plotL - 5} y={plotT + 4} fontSize={8.5} fill="#6B7280" textAnchor="end">
            {series.max}
          </SvgText>
          <SvgText x={plotL - 5} y={(plotB + plotT) / 2 + 3} fontSize={8.5} fill="#6B7280" textAnchor="end">
            {Math.round(series.max / 2)}
          </SvgText>
          <SvgText x={plotL - 5} y={plotB + 3} fontSize={8.5} fill="#6B7280" textAnchor="end">
            0
          </SvgText>
          <Path d={series.areaPath} fill="rgba(211,59,59,0.12)" />
          <Polyline
            points={series.polyline}
            fill="none"
            stroke="#D33B3B"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Circle cx={series.peak.x} cy={series.peak.y} r={3.5} fill="#D33B3B" />
          <SvgText x={plotL} y={138} fontSize={8.5} fill="#6B7280">
            0s
          </SvgText>
          <SvgText x={plotR} y={138} fontSize={8.5} fill="#6B7280" textAnchor="end">
            {formatDurationSeconds(series.durationSeconds)}
          </SvgText>
        </Svg>

        <AppText tone="soft" className="mt-1 text-[11px] leading-relaxed">
          Crowded for {series.occupiedShare}% of the run. Captured from this run&apos;s recording.
        </AppText>
      </View>
    </Card>
  );
}
