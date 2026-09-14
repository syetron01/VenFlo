import { Text, View } from 'react-native';

const STATUS_STYLE: Record<string, { bg: string; fg: string }> = {
  active: { bg: '#EEF0F9', fg: '#1A2B6D' },
  completed: { bg: '#E7F5EE', fg: '#1E8E5A' },
  archived: { bg: '#EEF0F4', fg: '#6B7280' },
};

export default function StatusChip({ status }: { status: string }) {
  const style = STATUS_STYLE[status] || STATUS_STYLE.archived;
  return (
    <View style={{ backgroundColor: style.bg }} className="rounded-full px-2.5 py-1">
      <Text style={{ color: style.fg }} className="text-[10.5px] font-bold uppercase tracking-wide">
        {status}
      </Text>
    </View>
  );
}
