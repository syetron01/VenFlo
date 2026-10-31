export const CLEARANCE_METRICS = new Set([
  'Exit_Width_Min', 'Aisle_Width_Min', 'Exit_Clearance_Min',
]);

export function clearanceRuleIds(rules = []) {
  return new Set(rules
    .filter((rule) => CLEARANCE_METRICS.has(rule.Frcode_Metric))
    .map((rule) => String(rule.Frcode_ID)));
}

export function summarizeClearanceResult(violations = [], summary = null, rules = []) {
  const ids = clearanceRuleIds(rules);
  const findings = violations.filter((violation) =>
    !violation.CmpV_Resolved && ids.has(String(violation.CmpV_FrcodeID)));
  const checks = (summary?.checks || []).filter((check) =>
    CLEARANCE_METRICS.has(check.metric));
  const critical = findings.filter((finding) => finding.CmpV_Severity === 'critical').length;
  const warnings = findings.filter((finding) => finding.CmpV_Severity === 'warning').length;
  const needsVerification = checks.filter((check) => {
    if (check.status === 'not_evaluated') return true;
    if (check.status !== 'warn' && check.status !== 'fail') return false;
    const rule = rules.find((item) => item.Frcode_Metric === check.metric);
    return !rule || !findings.some((finding) =>
      String(finding.CmpV_FrcodeID) === String(rule.Frcode_ID));
  }).length + Math.max(0, CLEARANCE_METRICS.size - checks.length);
  const status = critical ? 'critical' : warnings ? 'warning'
    : needsVerification ? 'verify' : 'clear';
  return { findings, checks, critical, warnings, needsVerification, status };
}

export function describeEgressResult(summary) {
  const check = summary?.checks?.find((item) => item.metric === 'Travel_Dist_Max');
  const trace = summary?.travel_trace || null;
  const unreachableArea = summary?.travel_unreachable_area_sqm
    ?? trace?.unreachable_area_sqm ?? null;
  const unreachableAt = summary?.travel_unreachable_at
    ?? trace?.unreachable_at ?? null;
  const reason = trace ? null : /no doors|no designated entrance or exit/i.test(check?.detail || '')
    ? 'no_exits' : unreachableArea > 0 ? 'unreachable' : 'unavailable';
  return { check, trace, unreachableArea, unreachableAt, reason,
    overallScore: summary?.score ?? null };
}
