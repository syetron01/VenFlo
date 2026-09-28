import { TouchableOpacity, View } from 'react-native';
import AppText from './AppText';
import { IconAlertCircle, IconCheck, IconInfo, IconX } from './icons/Icons';
import { useTheme } from '../theme/ThemeProvider';

type BannerTone = 'error' | 'success' | 'info';

interface BannerProps {
  tone: BannerTone;
  message: string;
  onDismiss?: () => void;
}

const TONE_BG: Record<BannerTone, string> = {
  error: 'bg-venflo-red-tint border-venflo-red/25',
  success: 'bg-venflo-green-tint border-venflo-green/25',
  info: 'border-transparent',
};

const ICON_COLOR: Record<BannerTone, string> = {
  error: '#D33B3B',
  success: '#1E8E5A',
  info: '',
};

export default function Banner({ tone, message, onDismiss }: BannerProps) {
  const { palette } = useTheme();
  const isInfo = tone === 'info';
  const iconColor = isInfo ? palette.blue : ICON_COLOR[tone];
  const Icon = tone === 'error' ? IconAlertCircle : tone === 'success' ? IconCheck : IconInfo;

  return (
    <View
      style={isInfo ? { backgroundColor: palette.blueTint } : undefined}
      className={`mb-4 flex-row items-center rounded-lg border p-3 ${TONE_BG[tone]}`}
    >
      <Icon size={16} color={iconColor} />
      <AppText variant="body-semibold" tone={tone === 'error' ? 'red' : tone === 'success' ? 'green' : 'blue'} className="ml-2 flex-1 text-[12.5px] leading-snug">
        {message}
      </AppText>
      {onDismiss ? (
        <TouchableOpacity onPress={onDismiss} hitSlop={8} accessibilityLabel="Dismiss">
          <IconX size={14} color={iconColor} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
