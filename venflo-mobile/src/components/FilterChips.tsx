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
  /** `pill` puts the options inside the web-style segmented pill container. */
  variant?: 'default' | 'pill';
}

export default function FilterChips<T extends string>({
  options,
  value,
  onChange,
  variant = 'default',
}: FilterChipsProps<T>) {
  const { palette } = useTheme();
  const pill = variant === 'pill';

  return (
    <View className={pill ? 'flex-row flex-wrap gap-1 rounded-full border border-venflo-border bg-white p-1' : 'flex-row flex-wrap gap-2'}>
      {options.map((option) => {
        const active = option.value === value;
        const activeStyle = pill
          ? {
            backgroundColor: palette.blue,
            borderColor: palette.blue,
            shadowColor: '#0F285F',
            shadowOpacity: 0.16,
            shadowRadius: 8,
            shadowOffset: { width: 0, height: 3 },
            elevation: 2,
          }
          : { backgroundColor: palette.blue, borderColor: palette.blue };
        return (
          <TouchableOpacity
            key={option.value}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(option.value)}
            style={active ? activeStyle : undefined}
            className={`rounded-full px-3 py-1.5 ${
              pill
                ? `border ${active ? '' : 'border-transparent'}`
                : `border ${active ? '' : 'border-venflo-border bg-white'}`
            }`}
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
