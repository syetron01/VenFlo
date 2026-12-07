import type { ReactNode } from 'react';
import { View } from 'react-native';
import AppText from './AppText';
import { useTheme } from '../theme/ThemeProvider';

type MetricTone = 'default' | 'red' | 'green' | 'amber';

interface MetricCardProps {
  label: string;
  value: string;
  hint?: string;
  tone?: MetricTone;
  /** `dashboard` follows the web dashboard stat-card treatment. */
  variant?: 'default' | 'dashboard';
  /** Small mark shown opposite the label on the dashboard variant. */
  icon?: ReactNode;
}

const TONE_COLOR: Record<MetricTone, string | undefined> = {
  default: undefined,
  red: '#D33B3B',
  green: '#1E8E5A',
  amber: '#E0A82E',
};

const DASHBOARD_TONE_COLOR: Record<MetricTone, string | undefined> = {
  default: undefined,
  red: '#B42318',
  green: '#0F6B43',
  amber: '#B45309',
};

const TONE_BAR: Record<MetricTone, string | undefined> = {
  default: undefined,
  red: '#D33B3B',
  green: '#1E8E5A',
  amber: '#F2A71B',
};

export default function MetricCard({ label, value, hint, tone = 'default', variant = 'default', icon }: MetricCardProps) {
  const { palette } = useTheme();

  if (variant === 'dashboard') {
    const color = tone === 'default' ? palette.blueDark : DASHBOARD_TONE_COLOR[tone];
    const bar = tone === 'default' ? palette.blue : TONE_BAR[tone];

    return (
      <View
        className="relative w-full overflow-hidden rounded-[20px] border border-venflo-border bg-white px-5 py-[18px]"
        style={{
          shadowColor: '#0F285F',
          shadowOpacity: 0.05,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: 8 },
          elevation: 2,
        }}
      >
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 4, backgroundColor: bar }} />
        <View className="flex-row items-center justify-between gap-2">
          <AppText variant="mono" tone="soft" className="flex-1 text-[10px] uppercase tracking-[0.12em]">
            {label}
          </AppText>
          {icon ? (
            <View
              style={{ backgroundColor: palette.blueTint, borderRadius: 7, padding: 4 }}
            >
              {icon}
            </View>
          ) : null}
        </View>
        <AppText variant="display" className="mt-3 text-[28px] leading-none" style={{ color }}>
          {value}
        </AppText>
        {hint ? <AppText tone="soft" className="mt-0.5 text-[10.5px]">{hint}</AppText> : null}
      </View>
    );
  }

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
