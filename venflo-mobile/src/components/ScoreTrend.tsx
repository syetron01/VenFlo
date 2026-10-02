import { View } from 'react-native';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';
import AppText from './AppText';
import { useTheme } from '../theme/ThemeProvider';
import type { ProjectVersionOut } from '../api/types';

interface ScoreTrendProps {
  versions: ProjectVersionOut[];
}

const W = 320;
const H = 78;
const PAD = 10;

/** Compliance-score sparkline; explains itself when a trend cannot be plotted. */
export default function ScoreTrend({ versions }: ScoreTrendProps) {
  const { palette } = useTheme();
  const measured = versions
    .filter((v) => v.ProjV_SafetyCompliance != null)
    .sort((a, b) => a.ProjV_Version - b.ProjV_Version);

  if (measured.length === 0) {
    return (
      <AppText tone="soft" className="text-[11.5px] leading-snug">
        Compliance has not been measured yet. The initial version is saved before the rule
        engine runs — save a version after a check on the web to start the trend.
      </AppText>
    );
  }

  if (measured.length === 1) {
    return (
      <AppText tone="soft" className="text-[11.5px] leading-snug">
        Only v{measured[0].ProjV_Version} has a measured score (
        {Math.round(measured[0].ProjV_SafetyCompliance as number)}%). A trend needs at least
        two measured versions.
      </AppText>
    );
  }

  const x = (i: number) => PAD + (i / (measured.length - 1)) * (W - PAD * 2);
  const y = (score: number) => H - PAD - (score / 100) * (H - PAD * 2);
  const points = measured
    .map((v, i) => `${x(i)},${y(v.ProjV_SafetyCompliance as number)}`)
    .join(' ');

  return (
    <View>
      <Svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H}>
        <Line x1={PAD} y1={y(100)} x2={W - PAD} y2={y(100)} stroke="#E2E5EE" strokeWidth={1} />
        <Line x1={PAD} y1={y(50)} x2={W - PAD} y2={y(50)} stroke="#E2E5EE" strokeWidth={1} strokeDasharray="3 3" />
        <Line x1={PAD} y1={y(0)} x2={W - PAD} y2={y(0)} stroke="#E2E5EE" strokeWidth={1} />
        <Polyline points={points} fill="none" stroke={palette.blue} strokeWidth={2} />
        {measured.map((v, i) => (
          <Circle
            key={v.ProjV_ID}
            cx={x(i)}
            cy={y(v.ProjV_SafetyCompliance as number)}
            r={3}
            fill={palette.blue}
          />
        ))}
      </Svg>
      <View className="mt-1 flex-row items-center justify-between">
        <AppText variant="mono" tone="soft" className="text-[9.5px]">
          v{measured[0].ProjV_Version}
        </AppText>
        <AppText variant="mono" tone="soft" className="text-[9.5px]">
          compliance score (0–100)
        </AppText>
        <AppText variant="mono" tone="soft" className="text-[9.5px]">
          v{measured[measured.length - 1].ProjV_Version}
        </AppText>
      </View>
    </View>
  );
}
