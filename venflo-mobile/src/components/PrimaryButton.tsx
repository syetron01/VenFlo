import { ActivityIndicator, TouchableOpacity, type TouchableOpacityProps } from 'react-native';
import AppText from './AppText';
import { useTheme } from '../theme/ThemeProvider';

interface PrimaryButtonProps extends TouchableOpacityProps {
  label: string;
  busy?: boolean;
  variant?: 'primary' | 'secondary' | 'danger';
}

export default function PrimaryButton({ label, busy, variant = 'primary', disabled, className, ...rest }: PrimaryButtonProps) {
  const { palette } = useTheme();
  const isPrimary = variant === 'primary';
  const isDanger = variant === 'danger';

  const bgStyle = isPrimary ? { backgroundColor: palette.blue } : isDanger ? { backgroundColor: '#D33B3B' } : undefined;

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled || busy), busy: Boolean(busy) }}
      disabled={disabled || busy}
      activeOpacity={0.85}
      style={bgStyle}
      className={`items-center rounded-xl px-5 py-3.5 ${
        isPrimary || isDanger ? '' : 'border border-venflo-border bg-white'
      } ${disabled || busy ? 'opacity-60' : ''} ${className ?? ''}`}
      {...rest}
    >
      {busy ? (
        <ActivityIndicator color={isPrimary || isDanger ? '#fff' : palette.blue} />
      ) : (
        <AppText variant="body-bold" tone={isPrimary || isDanger ? 'white' : 'default'} className="text-[14px]">
          {label}
        </AppText>
      )}
    </TouchableOpacity>
  );
}
