/** Keep a smaller trial usable without discarding the planner's activity mix. */
export function resizePopulation(previous: string, next: string, counts: Record<string, string>, departing: string) {
  const population = Number(next);
  if (next === '' || !Number.isInteger(population) || population < 1) return { counts, departing };
  const entries = Object.entries(counts);
  const total = entries.reduce((sum, [, value]) => sum + (Number(value) || 0), 0);
  let resized = counts;
  if (total > population && entries.every(([, value]) => value !== '' && Number.isInteger(Number(value)) && Number(value) >= 0)) {
    const shares = entries.map(([key, value]) => ({ key, raw: Number(value) * population / total }));
    const remaining = population - shares.reduce((sum, item) => sum + Math.floor(item.raw), 0);
    const extra = new Set([...shares].sort((a, b) => (b.raw % 1) - (a.raw % 1)).slice(0, remaining).map(item => item.key));
    resized = Object.fromEntries(shares.map(item => [item.key, String(Math.floor(item.raw) + Number(extra.has(item.key)))]));
  }
  const leaving = Number(departing);
  return { counts: resized, departing: departing !== '' && Number.isInteger(leaving) && leaving >= 0
    ? String(leaving === Number(previous) ? population : Math.min(leaving, population)) : departing };
}
