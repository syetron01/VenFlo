# Live project sync

Web and mobile connect to `/projects/{id}/events`. The first WebSocket message
authenticates with `{type: "auth", token: "..."}`; tokens are never put in URLs.
The existing project ownership rule applies to both receiving and publishing.
Clients receive a full saved snapshot after authentication and reconnect.

Asset and structural drag previews are transient and throttled to at most 20
messages per second. The phone replaces local positions with the newest event.
Existing HTTP endpoints validate and save the final edit. After 1.5 seconds
without a preview, mobile requests the saved snapshot to recover cancelled or
failed edits. Background mobile sessions disconnect and reconnect on foreground.

Successful project mutations broadcast a saved snapshot with authenticated
editor attribution. A three-second database check also catches batch changes.
Monotonic event revisions prevent out-of-order application on a connection.

Simulation payloads store a geometry/occupancy signature. Analytics compare this
with the current saved project, mark old recordings stale, disable their playback
and hide stale heat overlays. Historical metrics and snapshots remain available
with a warning. Older recordings without a signature require a new run.

Deployment: enable WebSocket upgrades on the backend proxy and use one API worker
for this in-process live preview broker. Before scaling to multiple API workers,
replace the broker with Redis pub/sub or another shared transport. Database
snapshots converge across workers, but transient previews require a shared broker.
The Vite development proxy is configured to forward WebSockets. No new dependency
or database migration is required.
