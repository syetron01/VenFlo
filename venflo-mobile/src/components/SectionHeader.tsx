import { TouchableOpacity, View } from 'react-native';
import AppText from './AppText';
import { useTheme } from '../theme/ThemeProvider';

interface SectionHeaderProps {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Render the action as the web dashboard's outlined "View all" pill. */
  actionPill?: boolean;
}

/** Small uppercase mono eyebrow used above every section in the app. */
export default function SectionHeader({ title, actionLabel, onAction, actionPill }: SectionHeaderProps) {
  const { palette } = useTheme();

  return (
    <View className="mb-2 mt-5 flex-row items-center justify-between">
      <AppText variant="mono" tone="soft" className="text-[10.5px] uppercase tracking-[0.12em]">
        {title}
      </AppText>
      {actionLabel && onAction ? (
        actionPill ? (
          <TouchableOpacity
            onPress={onAction}
            hitSlop={8}
            accessibilityRole="button"
            style={{ borderColor: palette.blueTint }}
            className="rounded-full border bg-white px-3 py-1.5"
          >
            <AppText variant="body-semibold" tone="blue" className="text-[11px]">
              {actionLabel}
            </AppText>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity onPress={onAction} hitSlop={8}>
            <AppText variant="body-semibold" tone="blue" className="text-[11.5px]">
              {actionLabel}
            </AppText>
          </TouchableOpacity>
        )
      ) : null}
    </View>
  );
}
