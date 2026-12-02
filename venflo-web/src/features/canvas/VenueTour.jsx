import GuidedTour, { TourIcon } from '../../components/GuidedTour';

/* The venue structure tour. Its overlay, card and spotlight live in
   components/GuidedTour so every planner screen runs the same tour UI. */
export const VENUE_TOUR_STEPS = [
  { id: 'welcome', title: 'Welcome', body: 'Build your venue’s structure here. This quick tour shows where everything is.' },
  { id: 'name', title: 'Venue name', target: '[data-tour="venue-name"]', body: 'Click the pencil to rename this venue type. Planners see this name when they pick a template.' },
  { id: 'capacity', title: 'Guest number', target: '[data-tour="venue-capacity"]', body: 'Set the maximum number of guests this venue can hold. Leave it blank when there is no set limit.' },
  { id: 'canvas', title: 'The canvas', target: '[data-tour="venue-canvas"]', body: 'This is your floor plan. Click an element to select it and drag to reshape it. Scroll to zoom and drag with Pan to move around.' },
  { id: 'add-room', title: 'Add a room', tab: 'draw', target: '[data-tour="venue-add-room"]', body: 'Start with a room shape. Drag one onto the canvas, or pick a shape and click to place it. Width and Depth set the starting size.' },
  { id: 'structure', title: 'Structure tools', tab: 'draw', target: '[data-tour="venue-tools-structure"]', body: 'Wall draws walls point by point (Enter to finish, Esc to cancel). Room names a space once its walls are closed. Column drops a structural column.' },
  { id: 'openings', title: 'Openings', tab: 'draw', target: '[data-tour="venue-tools-openings"]', body: 'Pick Door, Double door, Window, or Passage, then click a wall to cut it in.' },
  { id: 'other', title: 'Other tools', tab: 'draw', target: '[data-tour="venue-tools-other"]', body: 'Obstacle and Ramp draw polygon footprints for stairs and obstructions. Measure adds a dimension between two points.' },
  { id: 'elements', title: 'Elements', tab: 'elements', target: '[data-tour="venue-tab-elements"]', body: 'See every room, wall, opening, and feature in one list. Search, select, rename, lock, or delete from here, and edit the selected item’s details.' },
  { id: 'plan', title: 'Plan', tab: 'plan', target: '[data-tour="venue-tab-plan"]', body: 'Set the floor color, overall size, and what shows on the plan. Advanced moves or rotates the whole structure at once; furniture stays where it is.' },
  { id: 'groups', title: 'Groups', tab: 'groups', target: '[data-tour="venue-tab-groups"]', body: 'Bundle event rooms into zones that planners can target together with Auto Arrange.' },
  { id: 'toolbar', title: 'Canvas toolbar', target: '[data-tour="venue-toolbar"]', body: 'Undo and redo, zoom, switch between Select and Pan, or Fit the whole venue in view. Press ? any time to replay this tour.' },
  { id: 'save', title: 'Save changes', target: '[data-tour="venue-header-actions"]', body: 'Changes aren’t saved until you press Save changes.' },
];

export function VenueTourPrompt({ onStart, onDismiss }) {
  return (
    <div data-canvas-ui="" className="w-64 rounded-xl border border-venflo-border bg-white p-3 shadow-lg">
      <p className="text-[12px] font-semibold text-venflo-text">New here? Take a quick tour</p>
      <div className="mt-2 flex justify-end gap-2">
        <button type="button" onClick={onDismiss} className="rounded-lg px-2.5 py-1.5 text-[12px] font-semibold text-venflo-text-soft transition-colors hover:bg-venflo-bg hover:text-venflo-text">Not now</button>
        <button type="button" onClick={onStart} className="rounded-lg bg-venflo-blue px-3 py-1.5 text-[12px] font-bold text-white transition-colors hover:bg-venflo-blue-light">Start tour</button>
      </div>
    </div>
  );
}

export { TourIcon };

export default function VenueTour({ activeTab, onRequestTab, onFinish }) {
  return <GuidedTour steps={VENUE_TOUR_STEPS} activeTab={activeTab} onRequestTab={onRequestTab} onFinish={onFinish} />;
}
