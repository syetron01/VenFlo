/**
 * Dashboard metrics derived from already-loaded admin data.
 *
 * Values are only ever counted from real records — nothing is estimated or
 * invented. The logs list is capped by the API at 200 entries, so today's
 * count is exact for normal days and a lower bound on very busy ones.
 */

export function countLogsFromToday(logs, now = new Date()) {
  if (!Array.isArray(logs)) return 0;
  const today = now.toDateString();
  return logs.filter((log) => {
    const created = new Date(log?.SysL_CreatedAt);
    return !Number.isNaN(created.getTime()) && created.toDateString() === today;
  }).length;
}

export function eventsTodayLabel(count) {
  return `${count} event${count === 1 ? '' : 's'} today`;
}
