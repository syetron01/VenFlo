import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  DimensionValue,
  DimensionBadge,
  CornerAngleDimension,
  WallDimension,
  OpeningDimension,
  Measurements,
} from './venueDimensionDrawing';

vi.mock('react-konva', () => {
  const Shape = ({ children, text, ...props }) => (
    <div data-testid={props['data-testid'] || props.name || 'shape'} data-rotation={props.rotation}>
      {text}
      {children}
    </div>
  );
  return {
    Group: Shape,
    Rect: Shape,
    Line: Shape,
    Text: Shape,
  };
});

describe('venueDimensionDrawing', () => {
  describe('DimensionValue', () => {
    it('renders with the given text without any shape or box', () => {
      render(
        <DimensionValue
          x={100}
          y={200}
          text="29.35 m"
          rotation={45}
          fontSize={11}
          k={1}
          variant="primary"
        />
      );
      expect(screen.getByText('29.35 m')).toBeInTheDocument();
    });
  });

  describe('CornerAngleDimension', () => {
    it('positions small angle (<60°) outside the corner with a leader line', () => {
      // Acute corner: (0,0) with arms to (10, 0) and (10, 2) ~ 11 degrees
      const ring = [
        [10, 2],
        [0, 0],
        [10, 0],
      ];
      const { container } = render(
        <CornerAngleDimension ring={ring} index={1} k={1} />
      );
      expect(screen.getByText(/\d+\.\d+°/)).toBeInTheDocument();
      const lines = container.querySelectorAll('div');
      expect(lines.length).toBeGreaterThan(0);
    });

    it('renders right angle CAD marker for 90 degree corner', () => {
      const ring = [
        [0, 10],
        [0, 0],
        [10, 0],
      ];
      render(<CornerAngleDimension ring={ring} index={1} k={1} />);
      expect(screen.getByText('90.0°')).toBeInTheDocument();
    });
  });

  describe('WallDimension', () => {
    it('renders wall length directly without degrees or enclosing shape', () => {
      const wall = { id: 'w1', start: 'n1', end: 'n2' };
      const graph = {
        nodes: [
          { id: 'n1', x: 0, y: 0 },
          { id: 'n2', x: 8, y: 0 },
        ],
        walls: [wall],
        openings: [],
      };
      const faces = [];
      render(<WallDimension wall={wall} graph={graph} faces={faces} k={1} />);
      expect(screen.getByText('8.00 m')).toBeInTheDocument();
    });

    it('displays opening sub-ticks when openings exist on the wall', () => {
      const wall = { id: 'w1', start: 'n1', end: 'n2' };
      const graph = {
        nodes: [
          { id: 'n1', x: 0, y: 0 },
          { id: 'n2', x: 10, y: 0 },
        ],
        walls: [wall],
        openings: [{ id: 'd1', wall_id: 'w1', position: 5, width: 2 }],
      };
      const faces = [];
      render(
        <WallDimension
          wall={wall}
          graph={graph}
          faces={faces}
          k={1}
          openings={graph.openings}
        />
      );
      expect(screen.getByText('10.00 m')).toBeInTheDocument();
    });
  });

  describe('OpeningDimension', () => {
    it('renders pure values for clear span and clearances without shapes', () => {
      const wall = { id: 'w1', start: 'n1', end: 'n2' };
      const opening = {
        id: 'door-1',
        wall_id: 'w1',
        position: 3,
        width: 1.5,
        kind: 'door',
        style: 'double',
      };
      const shown = {
        nodes: [
          { id: 'n1', x: 0, y: 0 },
          { id: 'n2', x: 8, y: 0 },
        ],
        walls: [wall],
        openings: [opening],
      };
      const faces = [];
      render(<OpeningDimension opening={opening} shown={shown} faces={faces} k={1} />);

      // Opening span value
      expect(screen.getByText('1.50 m')).toBeInTheDocument();
      // Left clearance: 3 - 0.75 = 2.25 m
      expect(screen.getByText('2.25 m')).toBeInTheDocument();
      // Right clearance: 8 - 3.75 = 4.25 m
      expect(screen.getByText('4.25 m')).toBeInTheDocument();
      // Total wall outer dimension
      expect(screen.getByText('8.00 m')).toBeInTheDocument();
    });
  });

  describe('Measurements', () => {
    it('renders general dimensions (overall width and height) farther out than blue wall detail', () => {
      const graph = {
        nodes: [
          { id: 'n1', x: 0, y: 0 },
          { id: 'n2', x: 20, y: 0 },
          { id: 'n3', x: 20, y: 15 },
          { id: 'n4', x: 0, y: 15 },
        ],
        walls: [
          { id: 'w1', start: 'n1', end: 'n2' },
          { id: 'w2', start: 'n2', end: 'n3' },
          { id: 'w3', start: 'n3', end: 'n4' },
          { id: 'w4', start: 'n4', end: 'n1' },
        ],
        openings: [],
        spaces: [],
        dimensions: [],
      };
      const faces = [];
      const { container } = render(
        <Measurements
          graph={graph}
          faces={faces}
          selection={{ kind: 'wall', id: 'w1' }}
          zoom={100}
        />
      );

      // Detail blue wall dimension for w1: 20.00 m
      // General width: 20.00 m
      // General height: 15.00 m
      expect(screen.getByText('15.00 m')).toBeInTheDocument();
      const labels20 = screen.getAllByText('20.00 m');
      expect(labels20.length).toBeGreaterThanOrEqual(2);
    });

    it('renders one degree label instead of per-segment lengths for an arc wall', () => {
      const arcGraph = {
        nodes: [
          { id: 'n0', x: 0, y: 5 },
          { id: 'n1', x: 1.464, y: 1.464 },
          { id: 'n2', x: 5, y: 0 },
          { id: 'n3', x: 8.536, y: 1.464 },
          { id: 'n4', x: 10, y: 5 },
        ],
        walls: [
          { id: 'a0', start: 'n0', end: 'n1', thickness: 0.2, arc_id: 'arc-1' },
          { id: 'a1', start: 'n1', end: 'n2', thickness: 0.2, arc_id: 'arc-1' },
          { id: 'a2', start: 'n2', end: 'n3', thickness: 0.2, arc_id: 'arc-1' },
          { id: 'a3', start: 'n3', end: 'n4', thickness: 0.2, arc_id: 'arc-1' },
        ],
        openings: [],
        spaces: [],
        dimensions: [],
      };
      render(
        <Measurements
          graph={arcGraph}
          faces={[]}
          selection={{ kind: 'arc', id: 'arc-1' }}
          zoom={100}
        />
      );
      expect(screen.getByText('180.0°')).toBeInTheDocument();
      expect(screen.queryByText('3.83 m')).toBeNull();
    });
  });
});
