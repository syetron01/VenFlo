import { View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';

type ProgressTone = 'blue' | 'green' | 'amber' | 'red';

const TONE_COLOR: Record<Exclude<ProgressTone, 'blue'>, string> = {
  green: '#1E8E5A',
  amber: '#E0A82E',
  red: '#D33B3B',
};

interface ProgressBarProps {
  value: number;
  tone?: ProgressTone;
}

export default function ProgressBar({ value, tone = 'blue' }: ProgressBarProps) {
  const { palette } = useTheme();
  const pct = Math.max(0, Math.min(100, value));
  const color = tone === 'blue' ? palette.blue : TONE_COLOR[tone];

  return (
    <View className="h-1.5 w-full overflow-hidden rounded-full bg-venflo-gray-100">
      <View style={{ width: `${pct}%`, backgroundColor: color }} className="h-full rounded-full" />
    </View>
  );
}
