import { TouchableOpacity, View, type ViewProps } from 'react-native';

interface CardProps extends ViewProps {
  onPress?: () => void;
  className?: string;
}

/** White surface with the web border/radius language (12px, #E2E5EE). */
export default function Card({ onPress, className = '', children, ...rest }: CardProps) {
  const classes = `rounded-xl border border-venflo-border bg-white ${className}`;

  if (onPress) {
    return (
      <TouchableOpacity activeOpacity={0.85} onPress={onPress} className={classes}>
        {children}
      </TouchableOpacity>
    );
  }

  return (
    <View className={classes} {...rest}>
      {children}
    </View>
  );
}
