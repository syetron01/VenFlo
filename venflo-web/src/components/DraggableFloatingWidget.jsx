import { useCallback, useEffect, useRef, useState } from 'react';

const DRAG_THRESHOLD_PX = 5;
const SAFE_MARGIN_PX = 12;
const DEFAULT_ANCHOR_PX = 20; // matches Tailwind bottom-5 / right-5

function clampOffset(offset, el) {
  if (!el || typeof window === 'undefined') return offset;
  const rect = el.getBoundingClientRect();
  const minX = -(window.innerWidth - DEFAULT_ANCHOR_PX - rect.width - SAFE_MARGIN_PX);
  const maxX = DEFAULT_ANCHOR_PX - SAFE_MARGIN_PX;
  const minY = -(window.innerHeight - DEFAULT_ANCHOR_PX - rect.height - SAFE_MARGIN_PX);
  const maxY = DEFAULT_ANCHOR_PX - SAFE_MARGIN_PX;

  return {
    x: Math.min(maxX, Math.max(Math.min(minX, maxX), offset.x)),
    y: Math.min(maxY, Math.max(Math.min(minY, maxY), offset.y)),
  };
}

function loadSavedOffset(storageKey) {
  if (!storageKey || typeof window === 'undefined') return { x: 0, y: 0 };
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return { x: 0, y: 0 };
    const parsed = JSON.parse(raw);
    if (typeof parsed?.x === 'number' && typeof parsed?.y === 'number') {
      return { x: parsed.x, y: parsed.y };
    }
  } catch {
    // Ignore storage errors
  }
  return { x: 0, y: 0 };
}

/**
 * Wraps a fixed bottom-right floating widget so users can drag it anywhere
 * inside the viewport when it covers content underneath.
 */
export default function DraggableFloatingWidget({
  children,
  storageKey = null,
  isOpen = false,
  className = '',
  tourId = null,
}) {
  const containerRef = useRef(null);
  const [offset, setOffset] = useState(() => loadSavedOffset(storageKey));
  const [dragging, setDragging] = useState(false);

  const dragStateRef = useRef({
    active: false,
    moved: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });
  const suppressNextClickRef = useRef(false);

  // Re-clamp whenever the widget opens/closes (size changes) or window resizes.
  useEffect(() => {
    const reclamp = () => {
      setOffset((prev) => {
        const next = clampOffset(prev, containerRef.current);
        if (next.x === prev.x && next.y === prev.y) return prev;
        return next;
      });
    };
    const raf = window.requestAnimationFrame(reclamp);
    window.addEventListener('resize', reclamp);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', reclamp);
    };
  }, [isOpen]);

  // Persist offset when it changes and we are not actively dragging.
  useEffect(() => {
    if (!storageKey || dragging) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(offset));
    } catch {
      // Ignore storage errors
    }
  }, [offset, dragging, storageKey]);

  const handlePointerDown = useCallback((e) => {
    if (e.button !== 0) return;
    const target = e.target;
    if (
      target instanceof Element &&
      target.closest('input, textarea, select, [contenteditable="true"], .overflow-y-auto')
    ) {
      return;
    }

    dragStateRef.current = {
      active: true,
      moved: false,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  }, [offset.x, offset.y]);

  useEffect(() => {
    const handlePointerMove = (e) => {
      const state = dragStateRef.current;
      if (!state.active || e.pointerId !== state.pointerId) return;

      const dx = e.clientX - state.startX;
      const dy = e.clientY - state.startY;
      if (!state.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) {
        return;
      }

      if (!state.moved) {
        state.moved = true;
        setDragging(true);
      }

      const next = clampOffset(
        { x: state.origX + dx, y: state.origY + dy },
        containerRef.current,
      );
      setOffset(next);
    };

    const handlePointerUp = (e) => {
      const state = dragStateRef.current;
      if (!state.active || e.pointerId !== state.pointerId) return;

      if (state.moved) {
        suppressNextClickRef.current = true;
        window.setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 0);
      }
      state.active = false;
      state.moved = false;
      state.pointerId = null;
      setDragging(false);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, []);

  const handleClickCapture = useCallback((e) => {
    if (suppressNextClickRef.current) {
      e.preventDefault();
      e.stopPropagation();
      suppressNextClickRef.current = false;
    }
  }, []);

  return (
    <div
      ref={containerRef}
      data-tour={tourId || undefined}
      onPointerDown={handlePointerDown}
      onClickCapture={handleClickCapture}
      className={`fixed bottom-5 right-5 z-50 max-w-[calc(100vw-2.5rem)] ${
        dragging ? 'cursor-grabbing select-none' : isOpen ? '' : 'cursor-grab'
      } ${className}`}
      style={{
        transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
        touchAction: isOpen ? 'auto' : 'none',
      }}
    >
      {children}
    </div>
  );
}
