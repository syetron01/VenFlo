import { useState } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';
import AppText from './AppText';
import { useTheme } from '../theme/ThemeProvider';

interface FormFieldProps extends TextInputProps {
  label: string;
  error?: string;
}

export default function FormField({ label, error, onFocus, onBlur, ...inputProps }: FormFieldProps) {
  const { palette } = useTheme();
  const [focused, setFocused] = useState(false);

  const borderColor = error ? '#D33B3B' : focused ? palette.blue : '#E2E5EE';

  return (
    <View className="mb-4">
      <AppText variant="body-semibold" tone="soft" className="mb-1.5 text-[12px]">
        {label}
      </AppText>
      <TextInput
        placeholderTextColor="#9AA1B2"
        style={{ borderColor }}
        className="rounded-xl border bg-white px-3.5 py-3 font-body text-[14px] text-venflo-text"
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
      {error ? (
        <AppText tone="red" className="mt-1 text-[12px]">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}
