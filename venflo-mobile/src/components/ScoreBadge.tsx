import { Text, View } from 'react-native';
import { band, BAND_COLOR, BAND_WORD } from '../theme/colors';

interface ScoreBadgeProps {
  score: number | null | undefined;
  size?: 'sm' | 'md';
}

export default function ScoreBadge({ score, size = 'md' }: ScoreBadgeProps) {
  const tone = band(score);
  const color = BAND_COLOR[tone];
  const big = size === 'md';
  return (
    <View className="flex-row items-baseline gap-1.5">
      <Text style={{ color }} className={`font-bold ${big ? 'text-[15px]' : 'text-[12px]'}`}>
        {score == null ? '—' : `${Math.round(score)}%`}
      </Text>
      <Text style={{ color }} className={`font-semibold ${big ? 'text-[12px]' : 'text-[10.5px]'}`}>
        {BAND_WORD[tone]}
      </Text>
    </View>
  );
}
