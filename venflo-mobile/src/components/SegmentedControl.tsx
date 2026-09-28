import { TouchableOpacity, View } from 'react-native';
import type { ChipOption } from './FilterChips';
import AppText from './AppText';
import { useTheme } from '../theme/ThemeProvider';

interface SegmentedControlProps<T extends string> {
  options: ChipOption<T>[];
  value: T;
  onChange: (value: T) => void;
}

export default function SegmentedControl<T extends string>({ options, value, onChange }: SegmentedControlProps<T>) {
  const { palette } = useTheme();

  return (
    <View className="flex-row rounded-xl bg-venflo-gray-100 p-1">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <TouchableOpacity
            key={option.value}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(option.value)}
            style={active ? { backgroundColor: palette.blue } : undefined}
            className={`flex-1 items-center rounded-lg py-2 ${active ? '' : 'bg-transparent'}`}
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
