import type { ComplianceCheckSummary, FireCodeRuleOut, ViolationOut } from '../../api/types';

export const CLEARANCE_METRICS = new Set(['Exit_Width_Min', 'Aisle_Width_Min', 'Exit_Clearance_Min']);
export const CHECK_LABELS = { pass: 'Passed', fail: 'Flagged', warn: 'Needs review', not_evaluated: 'Not assessed' };
export const checkColor = (status?: string) => status === 'fail' ? '#D33B3B'
  : status === 'pass' ? '#1E8E5A' : '#9A6B00';

export function summarizeClearances(violations: ViolationOut[], summary: ComplianceCheckSummary, rules: FireCodeRuleOut[]) {
  const applicable = rules.filter((rule) => rule.Frcode_IsActive !== false && (!rule.Frcode_OccupancyClass || rule.Frcode_OccupancyClass === summary.occupancy_class));
  const ids = new Set(applicable.filter((rule) => CLEARANCE_METRICS.has(rule.Frcode_Metric ?? '')).map((rule) => rule.Frcode_ID));
  const findings = violations.filter((violation) => !violation.Vltn_ResolvedFlag && ids.has(violation.Frcode_ID as number));
  const checks = summary.checks.filter((check) => CLEARANCE_METRICS.has(check.metric));
  const critical = findings.filter((finding) => finding.Vltn_Severity === 'critical').length;
  const warnings = findings.filter((finding) => finding.Vltn_Severity === 'warning').length;
  const needsVerification = checks.filter((check) => {
    if (check.status === 'not_evaluated') return true;
    if (check.status === 'pass') return false;
    const rule = applicable.find((item) => item.Frcode_Metric === check.metric);
    return !rule || !findings.some((finding) => finding.Frcode_ID === rule.Frcode_ID);
  }).length + Math.max(0, CLEARANCE_METRICS.size - checks.length);
  return { findings, checks, critical, warnings, needsVerification,
    clear: critical === 0 && warnings === 0 && needsVerification === 0 };
}

export function describeEgress(summary: ComplianceCheckSummary) {
  const check = summary.checks.find((item) => item.metric === 'Travel_Dist_Max');
  const trace = summary.travel_trace ?? null;
  const unreachableArea = summary.travel_unreachable_area_sqm ?? trace?.unreachable_area_sqm ?? 0;
  const unreachableAt = summary.travel_unreachable_at ?? trace?.unreachable_at ?? null;
  const reason = /no doors|no designated entrance or exit/i.test(check?.detail ?? '')
    ? 'No designated entrance or exit door is recorded, so there is no egress route to trace.'
    : unreachableArea > 0 ? 'No reachable route could be drawn. Review the blocked floor area.'
      : 'A route could not be drawn from this check. Review the check detail and verify the exits and walkable floor.';
  return { check, trace, unreachableArea, unreachableAt, reason };
}

export const CHAT_SUGGESTIONS = ['Why was my layout flagged?', 'Which violations are critical?', 'How are my exits checked?'];
export function chatFollowUps(question: string) {
  if (/aisle|lapad|corridor/i.test(question)) return ['How can I fix the aisle?', 'What about the exits?'];
  if (/exit|labasan|door/i.test(question)) return [
    /\b(left|right|top|bottom|north|south|east|west|first)\b/i.test(question) ? 'What about the other exit?' : 'Which exits are flagged?',
    'How is exit clearance checked?',
  ];
  return ['What should I check next?', 'How are the aisles checked?'];
}
