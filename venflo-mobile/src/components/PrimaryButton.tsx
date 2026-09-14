import { ActivityIndicator, Text, TouchableOpacity, type TouchableOpacityProps } from 'react-native';

interface PrimaryButtonProps extends TouchableOpacityProps {
  label: string;
  busy?: boolean;
  variant?: 'primary' | 'secondary';
}

export default function PrimaryButton({ label, busy, variant = 'primary', disabled, className, ...rest }: PrimaryButtonProps) {
  const isSecondary = variant === 'secondary';
  return (
    <TouchableOpacity
      disabled={disabled || busy}
      activeOpacity={0.85}
      className={`items-center rounded-lg px-5 py-3.5 ${
        isSecondary ? 'border border-venflo-border bg-white' : 'bg-venflo-blue'
      } ${disabled || busy ? 'opacity-60' : ''} ${className ?? ''}`}
      {...rest}
    >
      {busy ? (
        <ActivityIndicator color={isSecondary ? '#1A2B6D' : '#fff'} />
      ) : (
        <Text className={`text-[14px] font-bold ${isSecondary ? 'text-venflo-text' : 'text-white'}`}>{label}</Text>
      )}
    </TouchableOpacity>
  );
}
