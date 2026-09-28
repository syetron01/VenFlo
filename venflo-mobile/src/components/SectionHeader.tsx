import { TouchableOpacity, View } from 'react-native';
import AppText from './AppText';

interface SectionHeaderProps {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
}

/** Small uppercase mono eyebrow used above every section in the app. */
export default function SectionHeader({ title, actionLabel, onAction }: SectionHeaderProps) {
  return (
    <View className="mb-2 mt-5 flex-row items-center justify-between">
      <AppText variant="mono" tone="soft" className="text-[10.5px] uppercase tracking-[0.12em]">
        {title}
      </AppText>
      {actionLabel && onAction ? (
        <TouchableOpacity onPress={onAction} hitSlop={8}>
          <AppText variant="body-semibold" tone="blue" className="text-[11.5px]">
            {actionLabel}
          </AppText>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
