/**
 * Drag a fixed-position box by a handle, with nothing but the platform.
 *
 * The codebase had no DOM drag before this one. The nearest thing — the Layout
 * Editor's canvas panning — tracks deltas with element-scoped mouse handlers
 * and gives up in `onMouseLeave`, which is exactly the failure a floating panel
 * must not have: move the pointer faster than React re-renders, or off the
 * window, and the panel would be dropped mid-drag.
 *
 * So this uses pointer capture. After `setPointerCapture` the browser routes
 * every subsequent pointer event for that pointer to the handle, wherever the
 * cursor goes — outside the element, outside the window — until it is released.
 * No document-level listeners to leak, no dropped drags, and touch works on the
 * same code path as the mouse.
 *
 * Positions are viewport coordinates for `position: fixed`. Nothing in the
 * planner shell creates a containing block for a fixed child (no transform,
 * filter, perspective, contain or positioned ancestor), so they mean what they
 * say.
 */

import { useCallback, useEffect, useRef } from 'react';

const MARGIN = 8;   // keep this much of the panel on screen at every edge

export function clampToViewport(x, y, width, height) {
  const maxX = Math.max(MARGIN, window.innerWidth - width - MARGIN);
  const maxY = Math.max(MARGIN, window.innerHeight - height - MARGIN);
  return {
    x: Math.min(Math.max(MARGIN, x), maxX),
    y: Math.min(Math.max(MARGIN, y), maxY),
  };
}

/** Bottom-right, the corner the inline toasts on three screens do not use. */
export function defaultPosition(width, height) {
  return clampToViewport(window.innerWidth - width - 24,
                         window.innerHeight - height - 24, width, height);
}

/**
 * @param pos      current {x, y}, or null before the first placement
 * @param size     {width, height} of the dragged box, for clamping
 * @param onMove   (pos) => void, called on every pointer move
 * @param onEnd    () => void, called once when the drag finishes
 * @returns props to spread onto the drag handle
 */
export function useDraggable({ pos, size, onMove, onEnd }) {
  // The drag origin lives in a ref, not state: it is read inside the move
  // handler, and a re-render per frame must not be able to change it.
  const origin = useRef(null);

  const handlePointerDown = useCallback((e) => {
    if (e.button !== 0 || !pos) return;          // left button only
    origin.current = { px: e.clientX, py: e.clientY, ox: pos.x, oy: pos.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  }, [pos]);

  const handlePointerMove = useCallback((e) => {
    const from = origin.current;
    if (!from) return;
    onMove(clampToViewport(from.ox + e.clientX - from.px,
                           from.oy + e.clientY - from.py,
                           size.width, size.height));
  }, [onMove, size.width, size.height]);

  const handlePointerUp = useCallback((e) => {
    if (!origin.current) return;
    origin.current = null;
    // Releasing is best-effort: the pointer may already be gone (the tab lost
    // focus, the device was lifted), and that throws.
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* already released */ }
    onEnd();
  }, [onEnd]);

  /* A panel parked against an edge must not be stranded off-screen when the
     window shrinks. */
  useEffect(() => {
    if (!pos) return undefined;
    const onResize = () => {
      const next = clampToViewport(pos.x, pos.y, size.width, size.height);
      if (next.x !== pos.x || next.y !== pos.y) { onMove(next); onEnd(); }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [pos, size.width, size.height, onMove, onEnd]);

  return {
    onPointerDown: handlePointerDown,
    onPointerMove: handlePointerMove,
    onPointerUp: handlePointerUp,
    onPointerCancel: handlePointerUp,
    // Without this the browser claims the gesture for scrolling on touch, and
    // selects the header text on desktop.
    style: { touchAction: 'none', userSelect: 'none' },
  };
}
