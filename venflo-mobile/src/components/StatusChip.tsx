import { View } from 'react-native';
import AppText from './AppText';
import { useTheme } from '../theme/ThemeProvider';

interface StatusChipProps {
  status: string;
}

const STATUS_STYLE: Record<string, { bg: string; fg: string }> = {
  draft: { bg: '#FBF2E1', fg: '#9A6B00' },
  completed: { bg: '#E7F5EE', fg: '#1E8E5A' },
  archived: { bg: '#EEF0F4', fg: '#6B7280' },
};

export default function StatusChip({ status }: StatusChipProps) {
  const { palette } = useTheme();
  const themed = status === 'active' ? { bg: palette.navyTint, fg: palette.blue } : undefined;
  const style = themed ?? STATUS_STYLE[status] ?? STATUS_STYLE.archived;

  return (
    <View style={{ backgroundColor: style.bg }} className="rounded-full px-2.5 py-1">
      <AppText variant="body-bold" className="text-[10.5px] uppercase tracking-wide" style={{ color: style.fg }}>
        {status}
      </AppText>
    </View>
  );
}
