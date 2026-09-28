import { Text, type TextProps } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';

export type TextVariant =
  | 'body'
  | 'body-medium'
  | 'body-semibold'
  | 'body-bold'
  | 'display'
  | 'display-semibold'
  | 'display-medium'
  | 'mono'
  | 'mono-medium';

export type TextTone = 'default' | 'soft' | 'blue' | 'red' | 'green' | 'amber' | 'white';

const VARIANT_CLASS: Record<TextVariant, string> = {
  body: 'font-body',
  'body-medium': 'font-body-medium',
  'body-semibold': 'font-body-semibold',
  'body-bold': 'font-body-bold',
  display: 'font-display',
  'display-semibold': 'font-display-semibold',
  'display-medium': 'font-display-medium',
  mono: 'font-mono',
  'mono-medium': 'font-mono-medium',
};

const TONE_CLASS: Record<TextTone, string> = {
  default: 'text-venflo-text',
  soft: 'text-venflo-text-soft',
  blue: '',
  red: 'text-venflo-red',
  green: 'text-venflo-green',
  amber: 'text-venflo-accent',
  white: 'text-white',
};

interface AppTextProps extends TextProps {
  variant?: TextVariant;
  tone?: TextTone;
}

/**
 * Text primitive that defaults to the web body font (Inter). The `blue` tone
 * follows the active accent theme, so callers never hardcode the navy family.
 */
export default function AppText({ variant = 'body', tone = 'default', className = '', style, ...rest }: AppTextProps) {
  const { palette } = useTheme();
  const toneStyle = tone === 'blue' ? { color: palette.blue } : undefined;

  return <Text className={`${VARIANT_CLASS[variant]} ${TONE_CLASS[tone]} ${className}`} style={[toneStyle, style]} {...rest} />;
}
