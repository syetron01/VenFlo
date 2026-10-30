# Layout Editor performance

The pointer path no longer renders the entire editor on every event.

- `useCanvasViewport` accumulates wheel/pointer deltas in a ref, presents the latest transform at most once per animation frame, and publishes React state after 120 ms of inactivity or on pointer release. Coordinates for drops and selection use the live transform.
- Layouts with at least 100 placements temporarily cache the asset group during navigation. The cache is bounded to approximately 2048 pixels on its longest side and is released at rest, before editing, and before exporting. The full vector/artwork rendering remains available at rest.
- Blueprint, assets, dragged assets, and interaction overlays use separate Konva layers. Dragged nodes return to their original parent and stacking order before committing their positions.
- Drag measurements and marquee rectangles own their state in `CanvasInteractionOverlay`. Pointer previews are coalesced into one update per frame and cancelled when the interaction ends.
- Asset lookups and measurement inputs are indexed/memoized. Asset sprites skip unchanged renders, and measurement guides retain only the nearest two valid neighbors rather than calculating and sorting every aisle gap.

## Local development benchmark

Measured in the same browser with a 500-placement fixture, a 30 × 25 m room, and 360 wheel events over 90 animation frames (four events per frame, returning to the initial view). The fixture rendered footprint placeholders, room geometry, grid and editor panels; API calls were suppressed. React Profiler measured the editor subtree.

| Metric | Before | After |
| --- | ---: | ---: |
| Editor React commits | 89 | 1 |
| Total React render duration | 8871.2 ms | 52.5 ms |
| 95th-percentile frame interval | 386.8 ms | 32.1 ms |
| Gesture benchmark elapsed time, including 200 ms settling | 26083.4 ms | 1853.3 ms |

These development-mode measurements diagnose the removed work; they are not production frame-rate guarantees or measurements of every uploaded artwork type. Image complexity, device performance and display resolution still affect drawing cost.

## Regression checks

Run `npm test -- src/features/canvas src/utils/assetArtwork.test.js` and `npm run build` from `venflo-web`.

The tests cover viewport event coalescing and cleanup, isolated pointer previews, nearest-neighbor guide selection, and existing selection, grouped movement, deletion/restoration, duplicate and undo/redo behavior. Real-browser checks also covered dragging and undo with 500 placements.

## Dragging and autosave (30 October 2026)

Rigid room movement and rotation now clone the selected drawing once and update
a native Konva group transform during the gesture. Stationary structure uses a
temporary cache capped at 2048 pixels on its longest side. Original visibility,
stacking and vector rendering are restored on release or cancellation. Coordinate
guides also update natively. Topology and authoritative paths are compiled on
release, rather than rebuilt for every pointer frame. Position locks still apply.

Corner and wall reshaping reuse the known face topology while coordinates change.
Asset drag constraints run at most once per animation frame, including the last
queued pointer event on release. They slide or clamp along the current movement
instead of repeatedly searching the whole venue for a replacement position.
Fresh asset drops display immediately while creation completes; existing assets
stay editable during that request.

Asset persistence uses one 1000 ms inactivity window, merges all changed fields
per placement, skips unchanged values, and orders writes with at most four rows
in flight. Network acknowledgements never replay old coordinates into Redux.
Changes made during an outstanding request retain their own inactivity window.
Failed writes remain pending for retry; deletion waits for outstanding writes.
Venue project writes use the same inactivity duration after validation. Snapshot,
version checkpoint, assistant, clear and auto-arrange operations flush prior
changes. Venue saves precede placement writes so the server validates assets
against the matching room. Pending edits also flush on editor unmount.

Matched development-browser fixture: 16 rooms, 500 static asset placeholders,
270 room drag events over 90 animation frames, with API calls suppressed. The
React Profiler measured the structural scene. This measures drawing overhead,
separately from real API latency or uploaded artwork complexity.

| Metric | Before | After |
| --- | ---: | ---: |
| Structural React commits | 94 | 4 |
| Total React render time | 2680.3 ms | 188.1 ms |
| 95th-percentile frame interval | 75.2 ms | 32.9 ms |
| Elapsed time including 100 ms settling | 4553.7 ms | 2426.0 ms |

The same browser check confirmed Escape restores opacity and original geometry,
removes preview nodes and releases the temporary cache. These development figures
are not production frame-rate guarantees. Regression tests cover write ordering,
coalescing, no-op/undo suppression, retries, unmount, drop previews, flush before
version checkpoints, and continued editing during asset creation.
