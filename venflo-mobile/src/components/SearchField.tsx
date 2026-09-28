import { TextInput, TouchableOpacity, View } from 'react-native';
import { IconSearch, IconX } from './icons/Icons';

interface SearchFieldProps {
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
}

export default function SearchField({ value, onChangeText, placeholder = 'Search' }: SearchFieldProps) {
  return (
    <View className="flex-row items-center rounded-xl border border-venflo-border bg-white px-3.5 py-2">
      <IconSearch size={15} color="#6B7280" />
      <TextInput
        className="ml-2 flex-1 font-body text-[13.5px] text-venflo-text"
        placeholderTextColor="#9AA1B2"
        placeholder={placeholder}
        value={value}
        onChangeText={onChangeText}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
      />
      {value ? (
        <TouchableOpacity accessibilityLabel="Clear search" onPress={() => onChangeText('')} hitSlop={8}>
          <IconX size={14} color="#6B7280" />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
