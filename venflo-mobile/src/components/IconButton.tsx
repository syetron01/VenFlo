import type { ReactNode } from 'react';
import { TouchableOpacity } from 'react-native';

interface IconButtonProps {
  icon: ReactNode;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}

/** 40pt circular icon action with a proper accessibility label. */
export default function IconButton({ icon, label, onPress, disabled }: IconButtonProps) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      className={`h-10 w-10 items-center justify-center rounded-full border border-venflo-border bg-white ${
        disabled ? 'opacity-40' : ''
      }`}
    >
      {icon}
    </TouchableOpacity>
  );
}
