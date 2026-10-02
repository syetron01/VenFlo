export function runCaveats(run) {
  const integrity = run?.integrity || {};
  return [
    integrity.unseatedCount
      ? `${integrity.unseatedCount} occupant(s) had no seat and were simulated standing`
      : null,
    integrity.seatedStaticCount
      ? (run?.phase === 'Event Close'
        ? `${integrity.seatedStaticCount} occupant(s) stayed seated and did not evacuate`
        : `${integrity.seatedStaticCount} occupant(s) stayed seated and took no part in this phase`)
      : null,
    integrity.ejectedCount
      ? `${integrity.ejectedCount} agent(s) lost to the geometry — excluded from the results`
      : null,
    integrity.spawnFailedCount
      ? `${integrity.spawnFailedCount} agent(s) could not be placed`
      : null,
  ].filter(Boolean);
}
