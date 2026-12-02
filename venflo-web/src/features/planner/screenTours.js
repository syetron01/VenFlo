/* Step lists for the planner screen tours. Targets use the same data-tour
   attributes the venue tour uses; steps whose target is absent are skipped. */

export const LAYOUT_EDITOR_TOUR_STEPS = [
  { id: 'project', title: 'Project switcher', target: '.editor-project-menu', body: 'Switch projects, then save a version, reopen version history, export an image, or manage layers from this menu.' },
  { id: 'rail', title: 'Workflow rail', target: '#workflow-rail', body: 'Move between Layout, Violation Check, Simulation, Heat Map and Share Layout for this venue.' },
  { id: 'venue-tab', title: 'Venue', tab: 'venue', target: '[data-tour="layout-tab-venue"]', body: 'Switch to Venue to edit the room structure — walls, doors, windows, and columns.' },
  { id: 'asset-tab', title: 'Asset', tab: 'asset', target: '[data-tour="layout-tab-asset"]', body: 'Switch to Asset to browse and place furniture, or ask the Layout Assistant for a layout.' },
  { id: 'properties-tab', title: 'Properties', tab: 'properties', target: '[data-tour="layout-tab-properties"]', body: 'Properties shows details for the selected item, like its size, position, and rotation.' },
  { id: 'canvas', title: 'The canvas', target: '[data-tour="venue-canvas"]', body: 'Drag assets from the Asset tab onto the plan. Drag to move them, scroll to zoom, and hold Space to pan.' },
  { id: 'assistant', title: 'Layout Assistant', target: '[data-tour="layout-assistant"]', body: 'Ask the assistant to add, move, or rearrange assets in plain language. Drag the mascot if it covers your plan.' },
  { id: 'toolbar', title: 'Bottom toolbar', target: '[data-tour="venue-toolbar"]', body: 'Undo, redo, zoom, Auto-Arrange, delete, fit, shortcuts and help live here. Press ? any time to replay this tour.' },
];

export const VIOLATION_TOUR_STEPS = [
  { id: 'welcome', title: 'Violation Check', body: 'Check the plan against RA 9514, review pinned violations, and export the preliminary report.' },
  { id: 'class', title: 'Occupancy classification', target: '[data-tour="compliance-class"]', body: 'Choose the space classification. It sets the occupant-load factor every rule uses.' },
  { id: 'occupancy', title: 'Expected occupancy', target: '[data-tour="compliance-occupancy"]', body: 'Enter how many people you expect. It is checked against the code maximum.' },
  { id: 'auditor', title: 'Real-Time Auditor', target: '[data-tour="compliance-auditor"]', body: 'Keep this on to re-check the plan automatically as you edit.' },
  { id: 'run', title: 'Run check', target: '[data-tour="compliance-run"]', body: 'Re-runs every rule against the current layout. Use it after any change.' },
  { id: 'clearances', title: 'Validate path clearances', target: '[data-tour="compliance-clearances"]', body: 'Highlights aisles and doorways that are too narrow or blocked.' },
  { id: 'egress', title: 'Trace egress distance', target: '[data-tour="compliance-egress"]', body: 'Draws the walking route from the farthest spot to the nearest exit.' },
  { id: 'autoresolve', title: 'Auto-Resolve', target: '[data-tour="compliance-autoresolve"]', body: 'Applies suggested fixes for flagged layout violations in one step.' },
  { id: 'save', title: 'Save version', target: '[data-tour="compliance-save"]', body: 'Saves the current plan to version history before you change it further.' },
  { id: 'export', title: 'Export report', target: '[data-tour="compliance-export"]', body: 'Exports the preliminary RA 9514 audit as a PDF for submission.' },
  { id: 'canvas', title: 'Pinned plan', target: '[data-tour="compliance-canvas"]', body: 'Violations are pinned on the plan. Click a pin to see the rule and what needs to change.' },
  { id: 'findings', title: 'Findings', target: '[data-tour="compliance-findings"]', body: 'Every finding is listed with its severity and code reference. Review or resolve each one here.' },
];

export const SIMULATION_TOUR_STEPS = [
  { id: 'welcome', title: 'Simulation', body: 'Run a crowd scenario over this plan, then watch and scrub the recorded playback.' },
  { id: 'scenario', title: 'Scenario', target: '[data-tour="simulation-scenario"]', body: 'Pick the event phase to simulate. The scenario sets what people are doing.' },
  { id: 'canvas', title: 'Playback canvas', target: '[data-tour="simulation-canvas"]', body: 'People move across your plan during the chosen phase.' },
  { id: 'transport', title: 'Playback controls', target: '[data-tour="simulation-transport"]', body: 'Play or pause, reset, skip to the end, and change the playback speed.' },
  { id: 'population', title: 'People in this run', target: '[data-tour="simulation-population"]', body: 'Set the population, and use the estimate from the venue capacity if you want.' },
  { id: 'run', title: 'Run Simulation', target: '[data-tour="simulation-run"]', body: 'Starts a new run with the current settings. Wait for it to finish before replaying.' },
  { id: 'clear', title: 'Clear Active Crowd', target: '[data-tour="simulation-clear"]', body: 'Removes the crowd from the canvas without deleting the saved run.' },
  { id: 'next', title: 'Continue to Heat Map', target: '[data-tour="simulation-next"]', body: 'Opens the finished run in Heat Map to see where crowds concentrated.' },
];

export const HEATMAP_TOUR_STEPS = [
  { id: 'welcome', title: 'Heat Map', body: 'See where crowds concentrate in a completed run, and what that means for the layout.' },
  { id: 'run', title: 'Simulation run', target: '[data-tour="heatmap-run"]', body: 'Choose which completed run to inspect. Each run keeps its own frozen snapshot.' },
  { id: 'overlay', title: 'Heatmap overlay', target: '[data-tour="heatmap-overlay"]', body: 'Turn the heatmap on or off to compare congestion with the plain plan.' },
  { id: 'canvas', title: 'Heatmap plan', target: '[data-tour="heatmap-canvas"]', body: 'Warmer areas are more congested. Click a crowded-zone marker to open its detail.' },
  { id: 'stats', title: 'Stats tab', tab: 'stats', target: '[data-tour="heatmap-stats-tab"]', body: 'Stats summarises the run: time to reach zones, peak crowd, nearest exit.' },
  { id: 'charts', title: 'Charts tab', tab: 'charts', target: '[data-tour="heatmap-charts-tab"]', body: 'Charts show the walking crowd over time and per-zone detail.' },
  { id: 'export', title: 'Export', target: '[data-tour="heatmap-export"]', body: 'Export the analytics as a PDF report or as raw CSV data.' },
  { id: 'back', title: 'Back to Simulation', target: '[data-tour="heatmap-back"]', body: 'Return to Simulation to run another phase or change the setup.' },
];

export const SHARE_TOUR_STEPS = [
  { id: 'welcome', title: 'Share Layout', body: 'Give clients, venue operators, and inspectors a view-only link to this plan.' },
  { id: 'publish', title: 'Publish layout link', target: '[data-tour="share-publish-btn"]', body: 'Publishing creates the public link and the poster that carries its QR code.' },
  { id: 'copy', title: 'Copy link', target: '[data-tour="share-copy"]', body: 'Copies the public link. Reviewers open it without an account.' },
  { id: 'preview', title: 'Preview what viewers see', target: '[data-tour="share-preview"]', body: 'Opens the shared layout exactly as a client or inspector receives it.' },
  { id: 'poster', title: 'Download poster', target: '[data-tour="share-poster"]', body: 'Downloads the printable A4 poster with the QR code for the venue entrance.' },
  { id: 'qr', title: 'Download QR code', target: '[data-tour="share-qr"]', body: 'Downloads the QR code on its own for signage or email.' },
  { id: 'regenerate', title: 'Generate a new code', target: '[data-tour="share-regenerate"]', body: 'Replaces the passcode. Every printed copy keeps the old one, so reprint.' },
  { id: 'passcode', title: 'Change passcode', target: '[data-tour="share-passcode"]', body: 'Turns the passcode on, off, or sets a new one.' },
  { id: 'revoke', title: 'Revoke link', target: '[data-tour="share-revoke"]', body: 'Stops the link working immediately. Existing posters stop opening the plan.' },
];
