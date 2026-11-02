import { Text, View } from 'react-native';

interface EmptyStateProps {
  title: string;
  body?: string;
}

export default function EmptyState({ title, body }: EmptyStateProps) {
  return (
    <View className="items-center rounded-[20px] border border-dashed border-[#C9D6EE] bg-white p-8">
      <Text className="text-[14px] font-bold text-venflo-blue-dark">{title}</Text>
      {body ? <Text className="mt-1.5 max-w-[280px] text-center text-[12.5px] leading-relaxed text-venflo-text-soft">{body}</Text> : null}
    </View>
  );
}
