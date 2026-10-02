/**
 * Venue geometry resolution — one place for the precedence every screen used
 * to re-implement (and get subtly different).
 *
 *     project custom geometry  >  venue template  >  last-resort default room
 *
 * A template that declares its own openings is never replaced by the generic
 * two-door/four-window default; only a template that says nothing about
 * openings falls back to it. A project-level `doors`/`windows` key wins even
 * when empty — a planner who described a doorless room must not be handed the
 * template's doors back.
 *
 * Mirrors backend `app/venue_types.py::resolve_geometry`.
 */

export const DEFAULT_WIDTH = 20;
export const DEFAULT_HEIGHT = 15;

export function defaultDoors(width, _height) {
  return [
    { id: 'd1', wall: 'bottom', position: width / 2, width: 1.2, type: 'entrance', hinge: 'left', swing: 'inward' },
    { id: 'd2', wall: 'top', position: width * 0.75, width: 0.91, type: 'exit', hinge: 'left', swing: 'outward' },
  ];
}

export function defaultWindows(width, height) {
  return [
    { id: 'w1', wall: 'left', position: height * 0.25, width: 1.5 },
    { id: 'w2', wall: 'left', position: height * 0.75, width: 1.5 },
    { id: 'w3', wall: 'right', position: height * 0.25, width: 1.5 },
    { id: 'w4', wall: 'right', position: height * 0.75, width: 1.5 },
  ];
}

export function doorOrientation(door) {
  const vertical = door.wall === 'left' || door.wall === 'right';
  const hinges = vertical ? ['top', 'bottom'] : ['left', 'right'];
  return {
    hinge: hinges.includes(door.hinge) ? door.hinge : hinges[0],
    swing: door.swing === 'outward' ? 'outward' : 'inward',
  };
}

function asObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function positive(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function hasKey(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function hasValue(value) {
  if (value == null || value === '') return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.keys(value).length > 0;
  return true;
}

export function resolveVenueGeometry(project, venueType) {
  const custom = asObject(project?.Proj_CustomDimensions);
  const structure = asObject(venueType?.VenuT_StructuralData);
  const dims = asObject(venueType?.VenuT_Dimensions);

  const width = positive(custom.width) ?? positive(dims.width) ?? DEFAULT_WIDTH;
  const height = positive(custom.height) ?? positive(dims.height) ?? DEFAULT_HEIGHT;
  const shape = venueType?.VenuT_Shape || 'rectangular';

  const customHasGeometry = ['width', 'height', 'doors', 'windows', 'columns', 'boundary']
    .some((key) => hasValue(custom[key]));
  const templateHasGeometry = Boolean(venueType) && (
    positive(dims.width) != null
    || positive(dims.height) != null
    || ['doors', 'windows', 'columns', 'boundary'].some((key) => hasKey(structure, key))
  );
  const source = customHasGeometry ? 'project'
    : templateHasGeometry ? 'template' : 'default';

  const doors = hasKey(custom, 'doors') ? (custom.doors || [])
    : hasKey(structure, 'doors') ? (structure.doors || [])
      : defaultDoors(width, height);
  const windows = hasKey(custom, 'windows') ? (custom.windows || [])
    : hasKey(structure, 'windows') ? (structure.windows || [])
      : defaultWindows(width, height);
  const columns = hasKey(custom, 'columns') ? (custom.columns || [])
    : (structure.columns || []);
  const boundary = custom.boundary || structure.boundary || { kind: 'rectangular' };

  const limitations = [];
  if (source === 'template') {
    limitations.push(
      'Geometry comes from the venue template. Verify dimensions, openings and columns '
      + 'against the physical venue before relying on compliance or egress results.');
  }
  if (boundary?.kind === 'polygon') {
    limitations.push(
      `Irregular boundary is stored and drawn; compliance and simulation measure the `
      + `bounding rectangle (${width} × ${height} m) — verify against the physical venue.`);
  }

  return {
    width,
    height,
    shape,
    doors,
    windows,
    columns,
    boundary,
    source,
    usingDefaults: source === 'default',
    requiresVerification: source === 'template',
    limitations,
  };
}
