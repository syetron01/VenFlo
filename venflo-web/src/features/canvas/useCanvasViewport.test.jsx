import { act, fireEvent, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import useCanvasViewport, { fitViewport, zoomViewport } from './useCanvasViewport';

function Viewport({ hand = false, present }) {
  const ref = useRef(null);
  const viewport = useCanvasViewport(ref, hand, true, present);
  return <div ref={ref} tabIndex={0} aria-label="Canvas" onPointerDownCapture={viewport.onPointerDownCapture}>
    <output>{JSON.stringify({ ...viewport.view, panning: viewport.isPanning, space: viewport.spacePressed })}</output>
  </div>;
}
const read = () => JSON.parse(screen.getByRole('status').textContent);
afterEach(() => { vi.useRealTimers(); });

describe('canvas navigation', () => {
  it('keeps the pointer over the same world position, including zoom limits', () => {
    const initial = { x: -40, y: 15, zoom: 75 }, pointer = { x: 312, y: 200 };
    const after = zoomViewport(initial, 1200, pointer);
    expect(after.zoom).toBe(800);
    expect((pointer.x - after.x) / after.zoom).toBeCloseTo((pointer.x - initial.x) / initial.zoom);
    expect((pointer.y - after.y) / after.zoom).toBeCloseTo((pointer.y - initial.y) / initial.zoom);
    expect(zoomViewport(initial, 0, pointer).zoom).toBe(10);
  });

  it('fits and centres a large room inside a narrow viewport', () => {
    const view = fitViewport({ x: -50, y: -50, width: 1600, height: 800 }, { w: 390, h: 500 }, 24);
    expect(view.zoom).toBeLessThan(25);
    expect(-50 * view.zoom / 100 + view.x).toBeCloseTo(24);
    expect(750 * view.zoom / 100 + view.y).toBeLessThanOrEqual(476);
  });

  it('pans with normal scroll and Shift-scroll and reserves Ctrl-scroll for zoom', () => {
    render(<Viewport />);
    const canvas = screen.getByLabelText('Canvas');
    fireEvent.wheel(canvas, { deltaX: 20, deltaY: 60 });
    expect(read()).toMatchObject({ x: -20, y: -60, zoom: 100 });
    fireEvent.wheel(canvas, { deltaY: 30, shiftKey: true });
    expect(read()).toMatchObject({ x: -50, y: -60, zoom: 100 });
    fireEvent.wheel(canvas, { deltaY: -20, ctrlKey: true, clientX: 100, clientY: 80 });
    expect(read().zoom).toBeGreaterThan(100);
    expect((100 - read().x) / read().zoom).toBeCloseTo(1.5);
  });

  it('uses Space only while the canvas has focus and releases it on window blur', () => {
    render(<Viewport />);
    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    expect(read().space).toBe(false);
    act(() => screen.getByLabelText('Canvas').focus());
    fireEvent.keyDown(screen.getByLabelText('Canvas'), { key: ' ', code: 'Space' });
    expect(read().space).toBe(true);
    fireEvent.blur(window);
    expect(read().space).toBe(false);
  });

  it('keeps mouse-wheel zoom gradual and caps extreme line/page-mode deltas', () => {
    render(<Viewport />);
    const canvas = screen.getByLabelText('Canvas');
    fireEvent.wheel(canvas, { deltaY: -100, ctrlKey: true });
    expect(read().zoom).toBeGreaterThan(110);
    expect(read().zoom).toBeLessThan(120);
    const before = read().zoom;
    fireEvent.wheel(canvas, { deltaY: -1000, deltaMode: 1, ctrlKey: true });
    expect(read().zoom / before).toBeLessThan(1.2);
  });

  it('lets floating panels scroll without panning the canvas', () => {
    render(<Viewport />);
    const panel = document.createElement('div');
    panel.setAttribute('data-canvas-ui', '');
    screen.getByLabelText('Canvas').appendChild(panel);
    const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 120 });
    fireEvent(panel, event);
    expect(event.defaultPrevented).toBe(false);
    expect(read()).toMatchObject({ x: 0, y: 0, zoom: 100 });
  });

  it('removes the native wheel handler when unmounted', () => {
    const { unmount } = render(<Viewport />);
    const canvas = screen.getByLabelText('Canvas');
    const wheel = new WheelEvent('wheel', { deltaY: 10, cancelable: true });
    unmount();
    canvas.dispatchEvent(wheel);
    expect(wheel.defaultPrevented).toBe(false);
  });

  it('pans once per pointer move and stops on release, even outside the canvas', () => {
    render(<Viewport />);
    const canvas = screen.getByLabelText('Canvas');
    fireEvent(canvas, new MouseEvent('pointerdown', { bubbles: true, button: 1, clientX: 20, clientY: 30 }));
    expect(read().panning).toBe(true);
    fireEvent(window, new MouseEvent('pointermove', { clientX: 50, clientY: 70 }));
    expect(read()).toMatchObject({ x: 30, y: 40 });
    fireEvent(window, new MouseEvent('pointerup'));
    expect(read().panning).toBe(false);
    fireEvent(window, new MouseEvent('pointermove', { clientX: 90, clientY: 90 }));
    expect(read()).toMatchObject({ x: 30, y: 40 });
  });

  it('coalesces trackpad events into one frame without rerendering the editor for each event', () => {
    vi.useFakeTimers();
    const present = vi.fn();
    render(<Viewport present={present} />);
    const canvas = screen.getByLabelText('Canvas');
    for (let i = 0; i < 20; i++) fireEvent.wheel(canvas, { deltaX: 2, deltaY: 3 });
    expect(present).not.toHaveBeenCalled();
    expect(read()).toMatchObject({ x: 0, y: 0 });
    act(() => vi.advanceTimersByTime(17));
    expect(present).toHaveBeenCalledTimes(1);
    expect(present).toHaveBeenLastCalledWith({ x: -40, y: -60, zoom: 100 }, { settled: false });
    expect(read()).toMatchObject({ x: 0, y: 0 });
    act(() => vi.advanceTimersByTime(120));
    expect(read()).toMatchObject({ x: -40, y: -60, zoom: 100 });
    expect(present).toHaveBeenLastCalledWith({ x: -40, y: -60, zoom: 100 }, { settled: true });
  });

  it('cancels scheduled presentation and idle work on unmount', () => {
    vi.useFakeTimers();
    const present = vi.fn();
    const { unmount } = render(<Viewport present={present} />);
    fireEvent.wheel(screen.getByLabelText('Canvas'), { deltaY: 10 });
    unmount();
    act(() => vi.runAllTimers());
    expect(present).not.toHaveBeenCalled();
  });
});
