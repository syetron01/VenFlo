export function runCaveats(run) {
  const integrity = run?.integrity || {};
  const fallbackZones = Object.entries(run?.zoneSources || {})
    .filter(([zone, source]) => source === 'fallback' && ['food', 'booth', 'stage'].includes(zone))
    .map(([zone]) => zone);
  return [
    integrity.unseatedCount
      ? (run?.arrival
        ? `${integrity.unseatedCount} people had no assigned seat; arrival counts show who entered and settled`
        : `${integrity.unseatedCount} occupant(s) had no seat and were simulated standing`)
      : null,
    integrity.seatedStaticCount
      ? (run?.phase === 'Evacuation'
        ? `${integrity.seatedStaticCount} occupant(s) stayed seated and did not evacuate`
        : `${integrity.seatedStaticCount} occupant(s) stayed seated and took no part in this phase`)
      : null,
    fallbackZones.length
      ? `No ${fallbackZones.join('/')} asset placed — the run used a default position for that zone`
      : null,
    integrity.ejectedCount
      ? `${integrity.ejectedCount} agent(s) lost to the geometry — excluded from the results`
      : null,
    integrity.spawnFailedCount
      ? (run?.arrival
        ? `${integrity.spawnFailedCount} people were still waiting to enter at the end of the run`
        : `${integrity.spawnFailedCount} agent(s) could not be placed`)
      : null,
  ].filter(Boolean);
}
