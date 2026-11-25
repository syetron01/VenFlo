import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import DraggableFloatingWidget from './DraggableFloatingWidget';

describe('DraggableFloatingWidget', () => {
  beforeEach(() => {
    window.localStorage.clear();
    Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
  });

  it('allows normal clicks without dragging', () => {
    const onClick = vi.fn();
    render(
      <DraggableFloatingWidget storageKey="test:pos">
        <button type="button" onClick={onClick}>Open Bot</button>
      </DraggableFloatingWidget>,
    );

    const btn = screen.getByRole('button', { name: 'Open Bot' });
    fireEvent.pointerDown(btn, { button: 0, pointerId: 1, clientX: 1200, clientY: 700 });
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 1201, clientY: 701 });
    fireEvent.click(btn);

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('moves the widget when dragged beyond threshold and suppresses accidental click', () => {
    const onClick = vi.fn();
    const { container } = render(
      <DraggableFloatingWidget storageKey="test:pos">
        <button type="button" onClick={onClick}>Open Bot</button>
      </DraggableFloatingWidget>,
    );

    const wrapper = container.firstChild;
    vi.spyOn(wrapper, 'getBoundingClientRect').mockReturnValue({
      width: 128,
      height: 128,
      top: 652,
      left: 1132,
      right: 1260,
      bottom: 780,
      x: 1132,
      y: 652,
      toJSON: () => {},
    });

    const btn = screen.getByRole('button', { name: 'Open Bot' });
    fireEvent.pointerDown(btn, { button: 0, pointerId: 1, clientX: 1200, clientY: 700 });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 1050, clientY: 550 });
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 1050, clientY: 550 });
    fireEvent.click(btn);

    expect(onClick).not.toHaveBeenCalled();
    expect(wrapper.style.transform).toBe('translate3d(-150px, -150px, 0)');
  });
});
