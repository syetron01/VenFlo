import { useCallback, useEffect, useRef, useState } from 'react';

export const MIN_ZOOM = 10;
export const MAX_ZOOM = 800;
export const clampZoom = (value) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));

// Keep the world point under the pointer stationary when zooming.
export function zoomViewport(view, nextZoom, point) {
  const zoom = clampZoom(nextZoom);
  const ratio = zoom / view.zoom;
  return { zoom, x: point.x - (point.x - view.x) * ratio, y: point.y - (point.y - view.y) * ratio };
}

export function fitViewport(bounds, size, padding = 56) {
  const zoom = clampZoom(Math.min(
    Math.max(1, size.w - padding * 2) / Math.max(1, bounds.width),
    Math.max(1, size.h - padding * 2) / Math.max(1, bounds.height),
  ) * 100);
  return { zoom, x: (size.w - bounds.width * zoom / 100) / 2 - bounds.x * zoom / 100,
    y: (size.h - bounds.height * zoom / 100) / 2 - bounds.y * zoom / 100 };
}

export const isTypingTarget = (target) => Boolean(target?.closest?.('input, textarea, select, [contenteditable="true"], [role="textbox"]'));

export default function useCanvasViewport(containerRef, panMode, enabled = true, onViewportFrame, initialView) {
  const [view, setViewState] = useState(initialView || { zoom: 100, x: 0, y: 0 });
  const viewRef = useRef(view);
  const [spacePressed, setSpacePressed] = useState(false);
  const spaceRef = useRef(false);
  const [isPanning, setIsPanning] = useState(false);
  const panRef = useRef(null);
  const presentRef = useRef(onViewportFrame);
  presentRef.current = onViewportFrame;
  const frameRef = useRef(null);
  const settleRef = useRef(null);
  const flushView = useCallback(() => {
    if (frameRef.current != null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    clearTimeout(settleRef.current);
    presentRef.current?.(viewRef.current, { settled: true });
    setViewState(viewRef.current);
  }, []);
  const setView = useCallback((next) => {
    viewRef.current = typeof next === 'function' ? next(viewRef.current) : next;
    flushView();
  }, [flushView]);
  // Pointer events can arrive much faster than the display refreshes. Move
  // Konva and the grid once per frame; publish React state after the gesture.
  const queueView = useCallback((next) => {
    viewRef.current = typeof next === 'function' ? next(viewRef.current) : next;
    if (!presentRef.current) { setViewState(viewRef.current); return; }
    if (frameRef.current == null) {
      frameRef.current = requestAnimationFrame(() => {
        frameRef.current = null;
        presentRef.current?.(viewRef.current, { settled: false });
      });
    }
    clearTimeout(settleRef.current);
    settleRef.current = setTimeout(flushView, 120);
  }, [flushView]);
  const zoomAt = (nextZoom, point) => {
    const box = containerRef.current?.getBoundingClientRect();
    if (!box) return;
    setView(zoomViewport(viewRef.current, nextZoom, point || { x: box.width / 2, y: box.height / 2 }));
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;
    const wheel = (event) => {
      if (!enabled) return;
      if (event.target.closest?.('[data-canvas-ui]')) return;
      event.preventDefault();
      const box = container.getBoundingClientRect();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? box.height : 1;
      if (event.ctrlKey || event.metaKey) {
        // A mouse-wheel notch can be 100+ pixels. Bound each step and use a
        // gentler curve so wheels and trackpad pinches remain controllable.
        const delta = Math.max(-120, Math.min(120, event.deltaY * unit));
        queueView(zoomViewport(viewRef.current, viewRef.current.zoom * Math.exp(-delta * 0.0015),
          { x: event.clientX - box.left, y: event.clientY - box.top }));
      } else {
        const dx = event.shiftKey && !event.deltaX ? event.deltaY : event.deltaX;
        const dy = event.shiftKey && !event.deltaX ? 0 : event.deltaY;
        queueView((v) => ({ ...v, x: v.x - dx * unit, y: v.y - dy * unit }));
      }
    };
    const keydown = (event) => {
      if (!enabled) return;
      if (event.code !== 'Space' || isTypingTarget(event.target) || !container.contains(document.activeElement)) return;
      event.preventDefault();
      spaceRef.current = true;
      setSpacePressed(true);
    };
    const keyup = (event) => {
      if (event.code !== 'Space') return;
      spaceRef.current = false;
      setSpacePressed(false);
    };
    const move = (event) => {
      const pan = panRef.current;
      if (!pan || pan.pointerId !== event.pointerId) return;
      queueView((v) => ({ ...v, x: v.x + event.clientX - pan.x, y: v.y + event.clientY - pan.y }));
      panRef.current = { ...pan, x: event.clientX, y: event.clientY };
    };
    const stop = () => {
      if (panRef.current) flushView();
      panRef.current = null; setIsPanning(false);
    };
    const blur = () => { stop(); spaceRef.current = false; setSpacePressed(false); };
    container.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('blur', blur);
    return () => {
      container.removeEventListener('wheel', wheel);
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', keyup);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      window.removeEventListener('blur', blur);
      if (frameRef.current != null) cancelAnimationFrame(frameRef.current);
      clearTimeout(settleRef.current);
    };
  }, [containerRef, enabled, queueView, flushView]);

  const onPointerDownCapture = (event) => {
    if (!enabled) return;
    if (event.target.closest('button, a, input, select, textarea, [data-canvas-ui]')) return;
    flushView();
    containerRef.current?.focus({ preventScroll: true });
    if (event.button !== 1 && !(event.button === 0 && (panMode || spaceRef.current))) return;
    event.preventDefault();
    event.stopPropagation();
    panRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setIsPanning(true);
  };

  return { view, viewRef, setView, zoomAt, spacePressed, isPanning, onPointerDownCapture };
}
