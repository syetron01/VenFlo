import { describe, expect, it } from 'vitest';
import { clearanceRuleIds, summarizeClearanceResult, describeEgressResult } from './complianceReview';

const rules = [
  { Frcode_ID: 17, Frcode_Metric: 'Exit_Width_Min' },
  { Frcode_ID: 22, Frcode_Metric: 'Aisle_Width_Min' },
  { Frcode_ID: 35, Frcode_Metric: 'Exit_Clearance_Min' },
  { Frcode_ID: 51, Frcode_Metric: 'Travel_Dist_Max' },
];

describe('path clearance review', () => {
  it('uses live rule IDs and counts measured findings by severity', () => {
    const review = summarizeClearanceResult([
      { CmpV_ID: 1, CmpV_FrcodeID: 22, CmpV_Severity: 'critical', CmpV_Message: 'Gap A is 0.8 m.' },
      { CmpV_ID: 2, CmpV_FrcodeID: 22, CmpV_Severity: 'critical', CmpV_Message: 'Gap B is 0.9 m.' },
      { CmpV_ID: 3, CmpV_FrcodeID: 35, CmpV_Severity: 'warning', CmpV_Message: 'Inside design buffer.' },
      { CmpV_ID: 4, CmpV_FrcodeID: 51, CmpV_Severity: 'critical', CmpV_Message: 'Travel too far.' },
    ], { checks: [
      { metric: 'Exit_Width_Min', status: 'pass' },
      { metric: 'Aisle_Width_Min', status: 'fail' },
      { metric: 'Exit_Clearance_Min', status: 'warn' },
    ] }, rules);
    expect([...clearanceRuleIds(rules)]).toEqual(['17', '22', '35']);
    expect(review.critical).toBe(2);
    expect(review.warnings).toBe(1);
    expect(review.findings).toHaveLength(3);
    expect(review.needsVerification).toBe(0);
  });

  it('does not call a warning or missing check a pass', () => {
    const review = summarizeClearanceResult([], { checks: [
      { metric: 'Exit_Width_Min', status: 'pass' },
      { metric: 'Aisle_Width_Min', status: 'warn', detail: 'No furniture to measure.' },
    ] }, rules);
    expect(review.status).toBe('verify');
    expect(review.needsVerification).toBe(2);
    const failedWithoutPins = summarizeClearanceResult([], { checks: [
      { metric: 'Exit_Width_Min', status: 'fail' },
      { metric: 'Aisle_Width_Min', status: 'pass' },
      { metric: 'Exit_Clearance_Min', status: 'pass' },
    ] }, rules);
    expect(failedWithoutPins.status).toBe('verify');
  });
});

describe('egress review', () => {
  it('distinguishes an unreachable route from missing exits', () => {
    const review = describeEgressResult({
      checks: [{ metric: 'Travel_Dist_Max', status: 'fail', detail: 'No walkable route.' }],
      travel_trace: null,
      travel_unreachable_area_sqm: 4.5,
      travel_unreachable_at: [3, 2],
    });
    expect(review.reason).toBe('unreachable');
    expect(review.unreachableArea).toBe(4.5);
    expect(describeEgressResult({ checks: [
      { metric: 'Travel_Dist_Max', status: 'warn', detail: 'No doors placed.' },
    ] }).reason).toBe('no_exits');
    expect(describeEgressResult({ checks: [
      { metric: 'Travel_Dist_Max', status: 'warn', detail: 'No designated entrance or exit door placed; egress travel cannot be traced.' },
    ] }).reason).toBe('no_exits');
  });
});
