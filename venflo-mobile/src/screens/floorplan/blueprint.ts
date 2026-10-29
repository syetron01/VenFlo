/**
 * Blueprint helpers — mirrors the web's default venue shell and the
 * annotation padding its BlueprintVenue renderer needs.
 *
 * When a project has no stored doors/windows, the compliance engine and the
 * web screens all fall back to this same 2-door / 4-window layout, so the
 * mobile plan must render it too or it looks like an empty room.
 */
import type {
  Door,
  ProjectCustomDimensions,
  VenueTypeDims,
  VenueTypeStructuralData,
  Window,
} from '../../api/types';

export const DEFAULT_WIDTH = 20;
export const DEFAULT_HEIGHT = 15;

function toPositive(value: number | string | null | undefined): number | undefined {
  if (value == null) return undefined;
  const parsed = typeof value === 'string' ? Number(value) : value;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function hasKey(object: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function hasValue(value: unknown): boolean {
  if (value == null || value === '') return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.keys(value as object).length > 0;
  return true;
}

export function defaultBlueprint(w: number, h: number): { doors: Door[]; windows: Window[] } {
  return {
    doors: [
      { id: 'd1', wall: 'bottom', position: w / 2, width: 1.2, type: 'entrance', hinge: 'left', swing: 'inward' },
      { id: 'd2', wall: 'top', position: w * 0.75, width: 0.91, type: 'exit', hinge: 'left', swing: 'outward' },
    ],
    windows: [
      { id: 'w1', wall: 'left', position: h * 0.25, width: 1.5 },
      { id: 'w2', wall: 'left', position: h * 0.75, width: 1.5 },
      { id: 'w3', wall: 'right', position: h * 0.25, width: 1.5 },
      { id: 'w4', wall: 'right', position: h * 0.75, width: 1.5 },
    ],
  };
}

export interface ResolvedBlueprint {
  width: number;
  height: number;
  doors: Door[];
  windows: Window[];
  columns: { id?: string; x: number; y: number; width: number; height: number }[];
  boundary: import('./ArchitectureVenue').VenueBoundary | null;
  /** 'project' | 'template' | 'default' — where the room came from. */
  source: 'project' | 'template' | 'default';
  /** True when only the last-resort default room was available. */
  usingDefaults: boolean;
}

export function resolveBlueprint(
  dims?: ProjectCustomDimensions | null,
  venueDims?: VenueTypeDims | null,
  venueStructure?: VenueTypeStructuralData | null
): ResolvedBlueprint {
  // Mirrors backend app/venue_types.py::resolve_geometry and the web's
  // utils/venueGeometry.js: project custom geometry > venue template > default
  // room. A template's own openings are never replaced by the generic default.
  const custom = (dims || {}) as Record<string, unknown>;
  const structure = (venueStructure || {}) as Record<string, unknown>;

  const width = toPositive(dims?.width) ?? toPositive(venueDims?.width) ?? DEFAULT_WIDTH;
  const height = toPositive(dims?.height) ?? toPositive(venueDims?.height) ?? DEFAULT_HEIGHT;

  const customHasGeometry = ['width', 'height', 'doors', 'windows', 'columns', 'boundary']
    .some((key) => hasValue(custom[key]));
  const templateHasGeometry = Boolean(venueDims || venueStructure) && (
    toPositive(venueDims?.width) != null
    || toPositive(venueDims?.height) != null
    || ['doors', 'windows', 'columns', 'boundary'].some((key) => hasKey(structure, key))
  );
  const source = customHasGeometry ? 'project' : templateHasGeometry ? 'template' : 'default';

  const fallback = defaultBlueprint(width, height);
  const doors = hasKey(custom, 'doors') ? ((custom.doors as Door[]) || [])
    : hasKey(structure, 'doors') ? ((structure.doors as Door[]) || [])
      : fallback.doors;
  const windows = hasKey(custom, 'windows') ? ((custom.windows as Window[]) || [])
    : hasKey(structure, 'windows') ? ((structure.windows as Window[]) || [])
      : fallback.windows;
  const columns = hasKey(custom, 'columns') ? ((custom.columns as ResolvedBlueprint['columns']) || [])
    : ((structure.columns as ResolvedBlueprint['columns']) || []);
  const boundary = (custom.boundary as ResolvedBlueprint['boundary'])
    || (structure.boundary as ResolvedBlueprint['boundary'])
    || { kind: 'rectangular' };

  return {
    width,
    height,
    doors,
    windows,
    columns,
    boundary,
    source,
    usingDefaults: source === 'default',
  };
}

/**
 * Space the dimension lines, end ticks, rotated height label, and outside
 * door pills need beyond the walls — web's BlueprintVenue measurements.
 */
export function planPadding(scale: number): number {
  return Math.ceil(Math.max(scale * 1.2 + 42, scale * 0.25 + 78));
}

/**
 * Scale that fits a venue plus its annotation band into the available box.
 * Piecewise because `planPadding` is affine in `scale`, dominated by the door
 * pill term below ~38 px/m and by the dimension term above it.
 */
export function fitPlanScale(
  availW: number,
  availH: number,
  venueW: number,
  venueH: number
): { scale: number; pad: number } {
  const fit = (avail: number, venue: number) => {
    const pillBand = (avail - 156) / (venue + 0.5);
    const dimBand = (avail - 84) / (venue + 2.4);
    return pillBand <= 37.9 ? pillBand : dimBand;
  };
  const scale = Math.max(4, Math.min(fit(availW, venueW), fit(availH, venueH)));
  return { scale, pad: planPadding(scale) };
}
