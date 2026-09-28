import { View } from 'react-native';
import AppText from './AppText';

type MetricTone = 'default' | 'red' | 'green' | 'amber';

interface MetricCardProps {
  label: string;
  value: string;
  hint?: string;
  tone?: MetricTone;
}

const TONE_COLOR: Record<MetricTone, string | undefined> = {
  default: undefined,
  red: '#D33B3B',
  green: '#1E8E5A',
  amber: '#E0A82E',
};

export default function MetricCard({ label, value, hint, tone = 'default' }: MetricCardProps) {
  const color = TONE_COLOR[tone];

  return (
    <View className="flex-1 rounded-xl border border-venflo-border bg-white p-3.5">
      <AppText variant="mono" tone="soft" className="text-[9.5px] uppercase tracking-[0.1em]">
        {label}
      </AppText>
      <AppText variant="display" className="mt-1 text-[22px]" style={color ? { color } : undefined}>
        {value}
      </AppText>
      {hint ? <AppText tone="soft" className="mt-0.5 text-[10.5px]">{hint}</AppText> : null}
    </View>
  );
}
