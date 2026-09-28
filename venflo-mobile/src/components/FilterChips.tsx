import { TouchableOpacity, View } from 'react-native';
import AppText from './AppText';
import { useTheme } from '../theme/ThemeProvider';

export interface ChipOption<T extends string> {
  label: string;
  value: T;
}

interface FilterChipsProps<T extends string> {
  options: ChipOption<T>[];
  value: T;
  onChange: (value: T) => void;
}

export default function FilterChips<T extends string>({ options, value, onChange }: FilterChipsProps<T>) {
  const { palette } = useTheme();

  return (
    <View className="flex-row flex-wrap gap-2">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <TouchableOpacity
            key={option.value}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(option.value)}
            style={active ? { backgroundColor: palette.blue, borderColor: palette.blue } : undefined}
            className={`rounded-full border px-3 py-1.5 ${active ? '' : 'border-venflo-border bg-white'}`}
          >
            <AppText variant="body-semibold" tone={active ? 'white' : 'soft'} className="text-[11.5px]">
              {option.label}
            </AppText>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}
