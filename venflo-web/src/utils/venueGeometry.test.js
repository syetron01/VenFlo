import { describe, expect, it } from 'vitest';
import { DEFAULT_HEIGHT, DEFAULT_WIDTH, doorOrientation, resolveVenueGeometry } from './venueGeometry';

describe('doorOrientation', () => {
  it('gives legacy template doors a wall-appropriate hinge and inward swing', () => {
    expect(doorOrientation({ wall: 'top' })).toEqual({ hinge: 'left', swing: 'inward' });
    expect(doorOrientation({ wall: 'right' })).toEqual({ hinge: 'top', swing: 'inward' });
  });

  it('keeps valid custom orientations and replaces a hinge invalid for the wall', () => {
    expect(doorOrientation({ wall: 'top', hinge: 'right', swing: 'outward' }))
      .toEqual({ hinge: 'right', swing: 'outward' });
    expect(doorOrientation({ wall: 'left', hinge: 'right', swing: 'outward' }))
      .toEqual({ hinge: 'top', swing: 'outward' });
  });
});

const TEMPLATE = {
  VenuT_ID: 4,
  VenuT_Dimensions: { width: 30, height: 20 },
  VenuT_Shape: 'rectangular',
  VenuT_StructuralData: {
    boundary: { kind: 'rectangular' },
    doors: [{ id: 'td1', wall: 'bottom', position: 15, width: 1.2, type: 'entrance' }],
    windows: [{ id: 'tw1', wall: 'left', position: 5, width: 1.5 }],
    columns: [{ id: 'c1', x: 5, y: 5, width: 0.6, height: 0.6 }],
  },
};

describe('resolveVenueGeometry', () => {
  it("uses the template's own dimensions, openings and columns", () => {
    const resolved = resolveVenueGeometry({ Proj_CustomDimensions: null, Vntyp_ID: 4 }, TEMPLATE);

    expect(resolved.width).toBe(30);
    expect(resolved.height).toBe(20);
    expect(resolved.source).toBe('template');
    expect(resolved.requiresVerification).toBe(true);
    expect(resolved.doors.map((d) => d.id)).toEqual(['td1']);
    expect(resolved.windows.map((w) => w.id)).toEqual(['tw1']);
    expect(resolved.columns.map((c) => c.id)).toEqual(['c1']);
  });

  it('project custom geometry takes precedence over the template', () => {
    const project = {
      Vntyp_ID: 4,
      Proj_CustomDimensions: {
        width: 12,
        height: 9,
        doors: [{ id: 'pd1', wall: 'top', position: 6, width: 1, type: 'exit' }],
        windows: [],
      },
    };
    const resolved = resolveVenueGeometry(project, TEMPLATE);

    expect(resolved.width).toBe(12);
    expect(resolved.height).toBe(9);
    expect(resolved.source).toBe('project');
    expect(resolved.doors.map((d) => d.id)).toEqual(['pd1']);
    expect(resolved.windows).toEqual([]);
    expect(resolved.requiresVerification).toBe(false);
  });

  it('an explicitly empty opening list still beats the template', () => {
    const project = {
      Vntyp_ID: 4,
      Proj_CustomDimensions: { width: 30, height: 20, doors: [], windows: [] },
    };
    const resolved = resolveVenueGeometry(project, TEMPLATE);

    expect(resolved.doors).toEqual([]);
    expect(resolved.windows).toEqual([]);
  });

  it('a legacy template without structure keeps the generic default openings', () => {
    const legacy = { VenuT_ID: 1, VenuT_Dimensions: { width: 20, height: 15 }, VenuT_StructuralData: {} };
    const resolved = resolveVenueGeometry({ Proj_CustomDimensions: null, Vntyp_ID: 1 }, legacy);

    expect(resolved.source).toBe('template');
    expect(resolved.doors).toHaveLength(2);
    expect(resolved.windows).toHaveLength(4);
  });

  it('falls back to the labelled default room when there is no geometry', () => {
    const resolved = resolveVenueGeometry({ Proj_CustomDimensions: null, Vntyp_ID: null }, null);

    expect(resolved.width).toBe(DEFAULT_WIDTH);
    expect(resolved.height).toBe(DEFAULT_HEIGHT);
    expect(resolved.source).toBe('default');
    expect(resolved.usingDefaults).toBe(true);
  });

  it('labels an irregular boundary and its bounding-box limitation', () => {
    const irregular = {
      ...TEMPLATE,
      VenuT_Shape: 'irregular',
      VenuT_StructuralData: {
        ...TEMPLATE.VenuT_StructuralData,
        boundary: { kind: 'polygon', points: [[0, 0], [30, 0], [30, 20], [0, 20]] },
      },
    };
    const resolved = resolveVenueGeometry({ Proj_CustomDimensions: null, Vntyp_ID: 4 }, irregular);

    expect(resolved.boundary.kind).toBe('polygon');
    expect(resolved.limitations.some((line) => /bounding rectangle/.test(line))).toBe(true);
  });
});
