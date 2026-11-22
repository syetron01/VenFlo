import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HEIGHT, DEFAULT_WIDTH, doorOrientation, resolveVenueGeometry, fitsVenue,
  nearestValidPlacement, openingSegment, partitionPolygons, placementsOverlap, hasAssetCollision
} from './venueGeometry';

describe('doorOrientation', () => {
  it('uses compiled wall solids and holes and preserves internal opening segments',()=>{
    const mesh={type:'Polygon',coordinates:[[[0,0],[20,0],[20,20],[0,20],[0,0]],[[8,8],[12,8],[12,12],[8,12],[8,8]]]};
    const geometry={width:20,height:20,boundary:{walkable:mesh,placement:mesh}};
    expect(fitsVenue({x:2,y:2,w:2,h:2},geometry)).toBe(true);
    expect(fitsVenue({x:7,y:7,w:6,h:6},geometry)).toBe(false);
    expect(fitsVenue({x:6,y:9,w:8,h:1},geometry)).toBe(false);
    expect(openingSegment({wall_id:'internal',segment:[3,7,5,9]},geometry)).toEqual([3,7,5,9]);
  });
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

describe('actual venue geometry',()=>{
  const boundary={kind:'polygon',points:[[0,0],[12,0],[12,6],[6,6],[6,12],[0,12]],edge_ids:['a','b','c','d','e','f']};
  const geometry={width:12,height:12,boundary};
  it('checks the full rotated footprint against the concave outline',()=>{
    expect(fitsVenue({x:4,y:4,w:4,h:4},geometry)).toBe(false);
    expect(fitsVenue({x:1,y:1,w:3,h:3,rotation:45},geometry)).toBe(true);
    expect(fitsVenue({x:5.3,y:5.3,w:1,h:1,rotation:45},geometry)).toBe(false);
  });
  it('cannot bridge the missing middle of a U-shaped hall',()=>{
    const u={width:12,height:12,boundary:{kind:'polygon',points:[[0,0],[4,0],[4,8],[8,8],[8,0],[12,0],[12,12],[0,12]]}};
    expect(fitsVenue({x:2,y:2,w:8,h:8},u)).toBe(false);
  });
  it('resolves stable edge attachments rather than stale numeric indices',()=>{
    expect(openingSegment({edge:0,edge_id:'d',position:3,width:1.2},geometry)).toEqual([6,8.4,6,9.6]);
  });
  it('keeps an internal partition gap passable and its solids fixed',()=>{
    const p={id:'p',x1:0,y1:4,x2:12,y2:4,thickness:.2,openings:[{position:3,width:2}]};
    expect(partitionPolygons(p)).toHaveLength(2);
    expect(fitsVenue({x:2.5,y:3.5,w:1,h:1},{...geometry,partitions:[p]})).toBe(true);
    expect(fitsVenue({x:4.5,y:3.5,w:1,h:1},{...geometry,partitions:[p]})).toBe(false);
  });
  it('preserves a circular column rather than blocking its whole bounding box',()=>{
    const floor={...geometry,columns:[{x:1,y:1,width:2,height:2,shape:'circle'}]};
    expect(fitsVenue({x:1,y:1,w:.1,h:.1},floor)).toBe(true);
    expect(fitsVenue({x:1.8,y:1.8,w:.2,h:.2},floor)).toBe(false);
  });
  it('relocates an asset stranded outside a diagonal wall back inside the floor mesh',()=>{
    const mesh={type:'Polygon',coordinates:[[[0,0],[25,0],[0,20],[0,0]]]};
    const triangle={width:25,height:20,boundary:{walkable:mesh,placement:mesh}};
    expect(fitsVenue({x:18,y:12,w:2,h:2,rotation:0},triangle)).toBe(false);
    const moved=nearestValidPlacement({x:18,y:12,w:2,h:2,rotation:0},triangle);
    expect(fitsVenue({x:moved.x,y:moved.y,w:2,h:2,rotation:0},triangle)).toBe(true);
  });
});

describe('resolveVenueGeometry', () => {
  it('uses detected door positions even when the project has a venue template graph', () => {
    const doors = [{ id: 'photo-door-top-1', wall: 'top', position: 2.5, width: 1, type: 'standard' }];
    const resolved = resolveVenueGeometry({
      Proj_CustomDimensions: { width: 12, height: 8, doors, capture_provenance: { kind: 'photos' } },
    }, { ...TEMPLATE, VenuT_StructuralData: { ...TEMPLATE.VenuT_StructuralData, floorplan: { walls: [] } } });
    expect(resolved.floorplan).toBeUndefined();
    expect(resolved.doors).toEqual(doors);
    expect(openingSegment(resolved.doors[0], resolved)).toEqual([2, 0, 3, 0]);
  });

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
    expect(resolved.limitations.some((line) => /bounding rectangle/.test(line))).toBe(false);
  });
});

describe('placement collision and anti-stacking', () => {
  it('detects axis-aligned overlapping placements', () => {
    const a = { x: 2, y: 2, w: 2, h: 2, rotation: 0 };
    const b = { x: 3, y: 3, w: 2, h: 2, rotation: 0 };
    expect(placementsOverlap(a, b)).toBe(true);
    expect(placementsOverlap(b, a)).toBe(true);
  });

  it('permits touching edges without counting them as overlapping', () => {
    const a = { x: 2, y: 2, w: 2, h: 2, rotation: 0 };
    const rightAdjacent = { x: 4, y: 2, w: 2, h: 2, rotation: 0 };
    const bottomAdjacent = { x: 2, y: 4, w: 2, h: 2, rotation: 0 };
    expect(placementsOverlap(a, rightAdjacent)).toBe(false);
    expect(placementsOverlap(a, bottomAdjacent)).toBe(false);
  });

  it('detects rotated footprint overlap correctly using SAT', () => {
    // 2x2 box centered at (3, 3) rotated 45 degrees
    const rotated = { x: 2, y: 2, w: 2, h: 2, rotation: 45 };
    // Another box overlapping one of the diamond corners
    const overlapping = { x: 3.5, y: 3, w: 1, h: 1, rotation: 0 };
    // Another box clear of the diamond
    const clear = { x: 5, y: 5, w: 1, h: 1, rotation: 0 };
    expect(placementsOverlap(rotated, overlapping)).toBe(true);
    expect(placementsOverlap(rotated, clear)).toBe(false);
  });

  it('detects collisions across placements list and respects excludeIds', () => {
    const existing = [
      { AsstP_ID: 101, AsstP_X: 2, AsstP_Y: 2, AsstP_Width: 2, AsstP_Height: 2, AsstP_Rotation: 0 },
      { AsstP_ID: 102, AsstP_X: 8, AsstP_Y: 8, AsstP_Width: 2, AsstP_Height: 2, AsstP_Rotation: 0 },
    ];
    const candidate = { x: 2.5, y: 2.5, w: 1, h: 1, rotation: 0 };
    expect(hasAssetCollision(candidate, existing)).toBe(true);
    expect(hasAssetCollision(candidate, existing, new Set(['101']))).toBe(false);
    expect(hasAssetCollision({ x: 5, y: 5, w: 1, h: 1, rotation: 0 }, existing)).toBe(false);
  });

  it('finds a clear placement that does not overlap existing assets', () => {
    const room = { width: 10, height: 10 };
    const existing = [
      { AsstP_ID: 1, AsstP_X: 4, AsstP_Y: 4, AsstP_Width: 2, AsstP_Height: 2, AsstP_Rotation: 0 },
    ];
    // Dropping or placing directly on top of the existing asset
    const placedOnTop = { x: 4.5, y: 4.5, w: 2, h: 2, rotation: 0 };
    const clearSpot = nearestValidPlacement(placedOnTop, room, existing);
    expect(fitsVenue(clearSpot, room)).toBe(true);
    expect(hasAssetCollision({ ...placedOnTop, x: clearSpot.x, y: clearSpot.y }, existing)).toBe(false);
  });
});
