// Shared click tracker for structure elements (walls, openings, features)
// Unifies multi-click detection across ArchitectureVenue and VenueStructureScene
// so clicks on child shapes (e.g. door swing wedge, wall line) count toward the same target.

const tracker = { kind: null, id: null, count: 0, time: 0 };

export function handleSharedStructureClick(kind, id, onSelect, event) {
  if (!onSelect) return;
  if (event) event.cancelBubble = true;
  const now = Date.now();
  const detail = event?.evt?.detail;
  if (detail === 2) {
    tracker.count = 0;
    tracker.kind = null;
    tracker.id = null;
    onSelect({ kind, id, dblClick: true });
    return;
  }
  if (tracker.kind === kind && tracker.id === id && (now - tracker.time) < 450) {
    tracker.count += 1;
    tracker.time = now;
  } else {
    tracker.kind = kind;
    tracker.id = id;
    tracker.count = 1;
    tracker.time = now;
  }
  if (tracker.count === 2) {
    tracker.count = 0;
    tracker.kind = null;
    tracker.id = null;
    onSelect({ kind, id, dblClick: true });
  }
}

export function handleSharedDblClick(kind, id, onSelect, event) {
  if (!onSelect) return;
  if (event) event.cancelBubble = true;
  tracker.count = 0;
  tracker.kind = null;
  tracker.id = null;
  onSelect({ kind, id, dblClick: true });
}

export function resetSharedStructureClick() {
  tracker.count = 0;
  tracker.kind = null;
  tracker.id = null;
  tracker.time = 0;
}
