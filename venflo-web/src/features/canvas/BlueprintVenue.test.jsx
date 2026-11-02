import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { Transform } from 'konva/lib/Util';
import BlueprintVenue from './BlueprintVenue';

const { groups } = vi.hoisted(() => ({ groups: [] }));
vi.mock('react-konva', () => {
  const Stub = ({ children }) => <div>{children}</div>;
  return { Group: props => { if (props.draggable) groups.push(props); return <Stub>{props.children}</Stub>; },
    Line: Stub, Arc: Stub, Rect: Stub, Text: Stub, Circle: Stub, Shape: Stub, Path: Stub };
});

describe('wall opening drag', () => {
  for (const wall of ['left', 'right', 'top', 'bottom']) {
    it(`keeps a ${wall} door attached while zoomed and after dropping`, () => {
      groups.length = 0;
      const onMove = vi.fn();
      render(<BlueprintVenue width={20} height={15} scale={25} doors={[
        { id: 'd', wall, position: 5, width: 1.2, type: 'exit' },
      ]} onMove={onMove} />);
      const door = groups[0];
      const transform = new Transform().translate(90, 40).scale(1.7, 1.7);
      const horizontal = wall === 'top' || wall === 'bottom';
      const local = { x: horizontal ? 200 : door.x + 40, y: horizontal ? door.y + 30 : 200 };
      const bounded = door.dragBoundFunc.call({ getParent: () => ({ getAbsoluteTransform: () => transform }) }, transform.point(local));
      expect(bounded).toEqual(transform.point(horizontal ? { x: 200, y: door.y } : { x: door.x, y: 200 }));
      const target = { position: vi.fn(() => horizontal ? { x: 200, y: door.y } : { x: door.x, y: 200 }), x: vi.fn(), y: vi.fn() };
      door.onDragEnd({ target });
      expect(onMove).toHaveBeenCalledWith({ kind: 'door', id: 'd' }, 8, { final: true });
      expect(target.position).toHaveBeenLastCalledWith(horizontal ? { x: 200, y: door.y } : { x: door.x, y: 200 });
    });
  }
});
