import { describe, expect, it } from 'vitest';
import { countLogsFromToday, eventsTodayLabel } from './adminMetrics';

describe('countLogsFromToday', () => {
  const now = new Date('2026-10-01T12:00:00');

  it('counts only logs created on the same local day', () => {
    const logs = [
      { SysL_CreatedAt: new Date('2026-10-01T08:00:00').toISOString() },
      { SysL_CreatedAt: new Date('2026-10-01T23:59:00').toISOString() },
      { SysL_CreatedAt: new Date('2026-09-30T23:59:00').toISOString() },
      { SysL_CreatedAt: new Date('2026-10-02T00:01:00').toISOString() },
    ];
    expect(countLogsFromToday(logs, now)).toBe(2);
  });

  it('ignores invalid timestamps and non-arrays', () => {
    expect(countLogsFromToday([{ SysL_CreatedAt: 'not-a-date' }], now)).toBe(0);
    expect(countLogsFromToday([{ SysL_CreatedAt: null }], now)).toBe(0);
    expect(countLogsFromToday(null, now)).toBe(0);
  });
});

describe('eventsTodayLabel', () => {
  it('handles singular and plural', () => {
    expect(eventsTodayLabel(1)).toBe('1 event today');
    expect(eventsTodayLabel(4)).toBe('4 events today');
    expect(eventsTodayLabel(0)).toBe('0 events today');
  });
});
