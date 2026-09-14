import { Text, TextInput, View, type TextInputProps } from 'react-native';

interface FormFieldProps extends TextInputProps {
  label: string;
  error?: string;
}

export default function FormField({ label, error, ...inputProps }: FormFieldProps) {
  return (
    <View className="mb-4">
      <Text className="mb-1.5 text-[12px] font-semibold text-venflo-text-soft">{label}</Text>
      <TextInput
        placeholderTextColor="#9AA1B2"
        className={`rounded-lg border bg-white px-3.5 py-3 text-[14px] text-venflo-text ${
          error ? 'border-venflo-red' : 'border-venflo-border'
        }`}
        {...inputProps}
      />
      {error ? <Text className="mt-1 text-[12px] text-venflo-red">{error}</Text> : null}
    </View>
  );
}
