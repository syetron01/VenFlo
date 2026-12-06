import { useState } from 'react';
import { Pressable, TextInput, View, type TextInputProps } from 'react-native';
import AppText from './AppText';
import { useTheme } from '../theme/ThemeProvider';

interface FormFieldProps extends TextInputProps {
  label: string;
  error?: string;
}

export default function FormField({ label, error, onFocus, onBlur, secureTextEntry, ...inputProps }: FormFieldProps) {
  const { palette } = useTheme();
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);

  const isPassword = Boolean(secureTextEntry);
  const borderColor = error ? '#D33B3B' : focused ? palette.blue : '#E2E5EE';

  return (
    <View className="mb-4">
      <AppText variant="body-semibold" tone="soft" className="mb-1.5 text-[12px]">
        {label}
      </AppText>
      <View style={{ position: 'relative', justifyContent: 'center' }}>
        <TextInput
          placeholderTextColor="#9AA1B2"
          style={{ borderColor, paddingRight: isPassword ? 64 : undefined }}
          className="rounded-xl border bg-white px-3.5 py-3 font-body text-[14px] text-venflo-text"
          secureTextEntry={isPassword ? !revealed : false}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          {...inputProps}
        />
        {isPassword ? (
          <Pressable
            onPress={() => setRevealed((value) => !value)}
            accessibilityRole="button"
            accessibilityLabel={revealed ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
            hitSlop={8}
            style={{ position: 'absolute', right: 10, top: 0, bottom: 0, justifyContent: 'center', paddingHorizontal: 8 }}
          >
            <AppText variant="body-semibold" tone="blue" className="text-[12px]">
              {revealed ? 'Hide' : 'Show'}
            </AppText>
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <AppText tone="red" className="mt-1 text-[12px]">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}
