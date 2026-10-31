import { TouchableOpacity, View } from 'react-native';
import type { ComplianceCheckSummary, FireCodeRuleOut, ViolationOut } from '../../api/types';
import AppText from '../../components/AppText';
import Card from '../../components/Card';
import { formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import { CHECK_LABELS, checkColor, describeEgress, summarizeClearances } from './complianceReview';

export interface LayoutReview {
  kind: 'clearance' | 'egress';
  summary: ComplianceCheckSummary;
  violations: ViolationOut[];
  checkedAt: string;
  layoutKey: string;
}

export default function ComplianceReviews({ review, rules, onClose }: {
  review: LayoutReview; rules: FireCodeRuleOut[]; onClose: () => void;
}) {
  const prefs = useDateTimePrefs();
  const clearance = summarizeClearances(review.violations, review.summary, rules);
  const egress = describeEgress(review.summary);
  const trace = egress.trace;
  const travelRules = rules.filter((rule) => rule.Frcode_Metric === 'Travel_Dist_Max' && rule.Frcode_IsActive !== false
    && (!rule.Frcode_OccupancyClass || rule.Frcode_OccupancyClass === review.summary.occupancy_class));
  const travelRule = travelRules.find((rule) => rule.Frcode_OccupancyClass === review.summary.occupancy_class) ?? travelRules[0];
  const destination = trace?.destination_exit;
  return (
    <Card className="mt-4 p-4">
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1">
          <AppText variant="body-bold" className="text-[14px]">{review.kind === 'clearance' ? 'Path clearance review' : 'Egress travel review'}</AppText>
          <AppText tone="soft" className="mt-1 text-[11px]">Checked {formatDateTime(review.checkedAt, prefs)} · preliminary layout assessment</AppText>
        </View>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close layout review" onPress={onClose} className="min-h-11 justify-center px-2">
          <AppText tone="blue" variant="body-semibold" className="text-[12px]">Close</AppText>
        </TouchableOpacity>
      </View>
      {review.kind === 'clearance' ? (
        <View className="mt-3 gap-3">
          <View className="flex-row flex-wrap gap-2">
            <AppText tone="red" className="rounded-lg bg-venflo-red-tint p-2 text-[12px]">{clearance.critical} critical</AppText>
            <AppText className="rounded-lg bg-venflo-accent-light p-2 text-[12px]" style={{ color: '#9A6B00' }}>{clearance.warnings} warnings</AppText>
            <AppText tone="blue" className="rounded-lg bg-venflo-gray-100 p-2 text-[12px]">{clearance.needsVerification} checks need verification</AppText>
          </View>
          {clearance.clear && <AppText tone="green" variant="body-semibold" className="text-[12px]">All three evaluated clearance checks passed.</AppText>}
          {clearance.checks.map((check) => (
            <View key={check.metric} className="rounded-lg border border-venflo-border p-3">
              <AppText variant="body-semibold" className="text-[12px]" style={{ color: checkColor(check.status) }}>{check.title} · {CHECK_LABELS[check.status]}</AppText>
              <AppText tone="soft" className="mt-1 text-[12px] leading-relaxed">{check.detail}</AppText>
            </View>
          ))}
          {clearance.findings.map((finding) => <AppText key={finding.Vltn_ID} className="text-[12px] leading-relaxed">{finding.Vltn_Severity === 'critical' ? 'Critical' : 'Warning'}: {finding.Vltn_Description}</AppText>)}
        </View>
      ) : (
        <View className="mt-3 gap-3">
          {trace ? (
            <>
              <AppText variant="body-semibold" className="text-[13px]">Longest reachable route: about {trace.distance} m</AppText>
              <View className="rounded-lg bg-venflo-gray-100 p-3">
                <AppText variant="body-semibold" className="text-[12px]">RA 9514 requirement</AppText>
                <AppText className="mt-1 text-[12px] leading-relaxed">Unsprinklered travel limit: {trace.max_allowed} m{travelRule?.Frcode_Section ? ` · ${travelRule.Frcode_Section}` : ''}</AppText>
              </View>
              {trace.design_benchmark != null && <AppText tone="blue" className="text-[12px]">VenFlo design benchmark: {trace.design_benchmark} m</AppText>}
              <AppText tone="soft" className="text-[12px] leading-relaxed">
                The line starts at the farthest sampled walkable point and ends at {destination ? `${destination.wall ? `${destination.wall} wall ` : ''}${destination.type || 'egress door'}${destination.id ? ` (${destination.id})` : ''}` : 'the nearest recorded egress door'}.
                {trace.egress_door_count != null ? ` ${trace.egress_door_count} designated egress opening(s) considered.` : ''}
                {trace.standard_doors_excluded ? ` ${trace.standard_doors_excluded} standard door(s) excluded.` : ''}
              </AppText>
              {trace.route_width ? (
                <View className="rounded-lg border border-venflo-border p-3">
                  <AppText variant="body-semibold" className="text-[12px]" style={{ color: trace.route_width.width_status === 'review' ? '#9A6B00' : '#4B5160' }}>
                    Displayed route width sample: about {trace.route_width.min_width_m} m · configured aisle width {trace.route_width.required_width_m} m
                    {trace.route_width.width_status === 'review' ? ' · review this pinch point' : ''}
                  </AppText>
                  <AppText tone="soft" className="mt-2 text-[11.5px] leading-relaxed">Requires verification: width is sampled along this path only. Review aisle and doorway findings elsewhere and confirm physical conditions.</AppText>
                </View>
              ) : <AppText tone="soft" className="text-[12px]">Route width could not be sampled. Review aisle and doorway findings separately.</AppText>}
            </>
          ) : <AppText tone="soft" className="text-[12px] leading-relaxed">{egress.reason}</AppText>}
          {egress.unreachableArea > 0 && <AppText tone="red" variant="body-semibold" className="text-[12px]">Unreachable floor area: {egress.unreachableArea} m². Review the marked location on the plan.</AppText>}
          {egress.check && <AppText className="text-[12px] leading-relaxed" style={{ color: checkColor(egress.check.status) }}>Travel distance: {CHECK_LABELS[egress.check.status]} — {egress.check.detail}</AppText>}
          {egress.check?.status === 'pass' && review.summary.score < 100 && <AppText tone="soft" className="text-[12px]">Travel distance passed; other layout findings still affect the overall score.</AppText>}
        </View>
      )}
    </Card>
  );
}
