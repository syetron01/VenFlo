import { TouchableOpacity, View } from 'react-native';
import type { ChipOption } from './FilterChips';
import AppText from './AppText';
import { useTheme } from '../theme/ThemeProvider';

interface SegmentedControlProps<T extends string> {
  options: ChipOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** `pill` uses the web-style outlined segmented container. */
  variant?: 'default' | 'pill';
}

export default function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  variant = 'default',
}: SegmentedControlProps<T>) {
  const { palette } = useTheme();
  const pill = variant === 'pill';

  return (
    <View className={pill ? 'flex-row rounded-full border border-venflo-border bg-white p-1' : 'flex-row rounded-xl bg-venflo-gray-100 p-1'}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <TouchableOpacity
            key={option.value}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(option.value)}
            style={active ? {
              backgroundColor: palette.blue,
              shadowColor: '#0F285F',
              shadowOpacity: 0.16,
              shadowRadius: 8,
              shadowOffset: { width: 0, height: 3 },
              elevation: 2,
            } : undefined}
            className={`flex-1 items-center rounded-full py-2 ${active ? '' : 'bg-transparent'}`}
          >
            <AppText variant="body-semibold" tone={active ? 'white' : 'soft'} className="text-[12px]">
              {option.label}
            </AppText>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}
