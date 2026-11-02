import { TextInput, TouchableOpacity, View } from 'react-native';
import { IconSearch, IconX } from './icons/Icons';

interface SearchFieldProps {
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  /** Web-style rounded search pill. */
  pill?: boolean;
}

export default function SearchField({ value, onChangeText, placeholder = 'Search', pill }: SearchFieldProps) {
  return (
    <View
      className={`flex-row items-center border border-venflo-border bg-white ${
        pill ? 'rounded-full px-4 py-2.5' : 'rounded-xl px-3.5 py-2'
      }`}
    >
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
