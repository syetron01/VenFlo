import { Pressable, View } from 'react-native';
import type { SimulationReadiness } from '../api/types';
import AppText from './AppText';

interface Props {
  readiness?: SimulationReadiness;
  checking: boolean;
  onReview: () => void;
  onRecheck: () => void;
}

export default function SimulationReadinessNotice({ readiness, checking, onReview, onRecheck }: Props) {
  if (!readiness) return null;
  const issues = [...readiness.blockers, ...readiness.warnings];
  return (
    <View className="mt-4 border-b border-venflo-border pb-4" accessibilityLiveRegion="polite">
      <AppText variant="body-semibold" className="mb-2 text-[16px]">Layout checks</AppText>
      {issues.length === 0 ? (
        <AppText tone="green" className="text-[14px] leading-relaxed">No blocking layout issues found for this scenario.</AppText>
      ) : (
        <View>
          {issues.map((issue) => (
            <View key={`${issue.code}-${issue.door_id || ''}`} className="mb-3">
              <AppText variant="body-semibold" tone={readiness.blockers.includes(issue) ? 'red' : 'default'} className="text-[14px]">{issue.title}</AppText>
              <AppText className="mt-1 text-[14px] leading-relaxed">{issue.message}</AppText>
              <AppText tone="soft" className="mt-1 text-[14px] leading-relaxed">{issue.action}</AppText>
            </View>
          ))}
          <AppText tone="soft" className="text-[14px]">Usable exits: {readiness.usable_exit_count}.</AppText>
        </View>
      )}
      <View className="mt-2 flex-row flex-wrap gap-x-4">
        {issues.length > 0 ? <Pressable onPress={onReview} accessibilityRole="button" className="py-3">
          <AppText tone="blue" variant="body-semibold" className="text-[14px] underline">Review floor plan</AppText>
        </Pressable> : null}
        <Pressable onPress={onRecheck} disabled={checking} accessibilityRole="button" accessibilityState={{ disabled: checking }} className="py-3">
          <AppText tone="blue" variant="body-semibold" className="text-[14px] underline">{checking ? 'Checking layout…' : 'Check again'}</AppText>
        </Pressable>
      </View>
    </View>
  );
}
