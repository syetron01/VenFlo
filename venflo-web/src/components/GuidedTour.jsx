import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/* Shared guided-tour overlay. Steps whose target is not present on the screen
   are dropped before the tour starts, so the progress count always matches.
   The overlay is portalled to <body> so page transforms, scroll containers and
   overflow guards can never shift its coordinate space. */
const rem = () => {
  const value = parseFloat(getComputedStyle(document.documentElement).fontSize);
  return Number.isFinite(value) ? value : 16;
};
const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
const NARROW_QUERY = '(max-width: 40rem)';
const focusables = (root) => [...(root?.querySelectorAll('button:not(:disabled), a[href], [tabindex="0"]') || [])];

// A target can have a real layout box yet be hidden by a collapsed ancestor
// (the sidebar submenus animate with grid-template-rows: 0fr + overflow:
// hidden). Treat those as hidden so the tour skips them instead of
// spotlighting an invisible control.
function isVisibleInPage(node) {
  if (!node?.isConnected) return false;
  const rect = node.getBoundingClientRect();
  let current = node;
  while (current && current !== document.body) {
    const style = getComputedStyle(current);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
    // Only `overflow: hidden` clips without a way to scroll something back
    // into view; auto/scroll containers are handled by scrollIntoView.
    const clips = /hidden/.test(`${style.overflow}${style.overflowX}${style.overflowY}`);
    if (clips) {
      const box = current.getBoundingClientRect();
      if (rect.bottom <= box.top || rect.top >= box.bottom || rect.right <= box.left || rect.left >= box.right) return false;
    }
    current = current.parentElement;
  }
  return true;
}

export function TourIcon({ size = 15 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.6" />
      <path d="M9.7 9.4a2.4 2.4 0 1 1 3.4 2.2c-.7.3-1 .8-1 1.6M12 16.6h.01" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function Spotlight({ rect }) {
  if (!rect) return null;
  return (
    <div
      aria-hidden="true"
      className="venue-tour-spot absolute rounded-xl"
      style={{ top: rect.top, left: rect.left, width: rect.width, height: rect.height, boxShadow: '0 0 0 100vmax rgba(14,23,64,0.66)' }}
    >
      <span className="venue-tour-ring absolute inset-0 rounded-xl" />
    </div>
  );
}

export default function GuidedTour({ steps: allSteps, activeTab = null, onRequestTab, onFinish, onStepChange, allowScroll = true }) {
  const [steps, setSteps] = useState([]);
  const [index, setIndex] = useState(0);
  const [targetRect, setTargetRect] = useState(null);
  const [pos, setPos] = useState(null);
  const [narrow, setNarrow] = useState(() => (typeof window !== 'undefined' ? window.matchMedia(NARROW_QUERY).matches : false));
  const cardRef = useRef(null);
  const returnFocus = useRef(null);
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const requestTab = onRequestTab || (() => {});

  const step = steps[index];

  useEffect(() => {
    returnFocus.current = document.activeElement;
    // Drop steps that would highlight the same selector twice in a row.
    const available = allSteps.filter((entry, position) => (!entry.target || document.querySelector(entry.target))
      && !(position > 0 && entry.target && entry.target === allSteps[position - 1].target));
    setSteps(available);
    setIndex(0);
    return () => {
      // Deferred so it runs after the inert attribute is removed on unmount.
      window.setTimeout(() => {
        const target = returnFocus.current;
        if (target?.isConnected) target.focus();
        else document.querySelector('[data-tour-entry]')?.focus?.();
      }, 0);
    };
  }, [allSteps]);

  useEffect(() => {
    const query = window.matchMedia(NARROW_QUERY);
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);

  // Let the host open/close screen-specific context (e.g. the project menu).
  useEffect(() => {
    onStepChange?.(step || null);
    return () => onStepChange?.(null);
  }, [step, onStepChange]);

  const finish = useCallback(() => onFinish(), [onFinish]);
  const next = useCallback(() => {
    if (index >= steps.length - 1) { onFinish(); return; }
    setIndex((current) => current + 1);
  }, [index, onFinish, steps.length]);
  const back = useCallback(() => setIndex((current) => Math.max(0, current - 1)), []);

  // A target that cannot be measured is dropped from the list and the count
  // shrinks with it. Guarded so StrictMode's double effects cannot skip twice.
  const skipGuard = useRef(null);
  const lastTarget = useRef({ id: null, node: null });
  const skipStep = useCallback((id) => {
    if (skipGuard.current === id) return;
    skipGuard.current = id;
    setSteps((list) => {
      if (list.length <= 1) { onFinish(); return list; }
      const at = Math.min(index, list.length - 1);
      return list.slice(0, at).concat(list.slice(at + 1));
    });
  }, [index, onFinish]);

  // Switch to the step's tab, scroll the target into view, then track it.
  useEffect(() => {
    if (!step) return undefined;
    if (!step.target) { setTargetRect(null); return undefined; }
    if (step.tab && step.tab !== activeTabRef.current) requestTab(step.tab);

    let frame = 0;
    let settle = 0;
    let attempts = 0;
    let disposed = false;

    const measure = () => {
      if (disposed) return;
      const node = document.querySelector(step.target);
      if (!node) { skipStep(step.id); return; }
      if (node.disabled || node.getAttribute('aria-disabled') === 'true') { skipStep(step.id); return; }
      if (!isVisibleInPage(node)) { skipStep(step.id); return; }
      // Never highlight the same element as the previous step.
      if (lastTarget.current.id !== step.id && lastTarget.current.node === node) { skipStep(step.id); return; }
      lastTarget.current = { id: step.id, node };
      const r = node.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const offscreen = r.width <= 0 || r.height <= 0 || r.right <= 0 || r.bottom <= 0 || r.left >= vw || r.top >= vh;
      if (offscreen) {
        // A read-only tour must not scroll the page out from under the user.
        if (!allowScroll) { skipStep(step.id); return; }
        if (attempts < 3) {
          attempts += 1;
          node.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          settle = window.setTimeout(schedule, 80);
        } else {
          skipStep(step.id);
        }
        return;
      }
      const pad = rem() * 0.25;
      const left = Math.max(0, r.left - pad);
      const top = Math.max(0, r.top - pad);
      const right = Math.min(vw, r.right + pad);
      const bottom = Math.min(vh, r.bottom + pad);
      const next = { top, left, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
      attempts = 0;
      setTargetRect((prev) => (prev
        && Math.abs(prev.top - next.top) < 0.5 && Math.abs(prev.left - next.left) < 0.5
        && Math.abs(prev.width - next.width) < 0.5 && Math.abs(prev.height - next.height) < 0.5
        ? prev : next));
    };

    const schedule = () => {
      if (disposed) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(measure);
      });
    };

    const node = document.querySelector(step.target);
    const observer = typeof ResizeObserver !== 'undefined' && node ? new ResizeObserver(schedule) : null;
    observer?.observe(node);
    node?.addEventListener('transitionend', schedule);
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    document.addEventListener('transitionend', schedule, true);

    schedule();
    // Toolbars and tab panels can finish animating after the first frames.
    settle = window.setTimeout(schedule, 260);
    // Sidebar/rail collapse and panel toggles move the target without firing
    // window resize; keep the cutout anchored while the tour is open.
    const poll = window.setInterval(schedule, 400);

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      window.clearTimeout(settle);
      window.clearInterval(poll);
      observer?.disconnect();
      node?.removeEventListener('transitionend', schedule);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
      document.removeEventListener('transitionend', schedule, true);
    };
  }, [step, requestTab, skipStep, allowScroll]);

  useLayoutEffect(() => {
    const place = () => {
      setNarrow(window.matchMedia(NARROW_QUERY).matches);
      const card = cardRef.current;
      if (!targetRect || !card || window.matchMedia(NARROW_QUERY).matches) { setPos(null); return; }
      const margin = rem();
      const gap = rem();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const w = card.offsetWidth;
      const h = card.offsetHeight;
      const space = {
        right: vw - (targetRect.left + targetRect.width) - gap - margin,
        left: targetRect.left - gap - margin,
        bottom: vh - (targetRect.top + targetRect.height) - gap - margin,
        top: targetRect.top - gap - margin,
      };
      const need = { right: w, left: w, bottom: h, top: h };
      const centerX = targetRect.left + targetRect.width / 2;
      const centerY = targetRect.top + targetRect.height / 2;
      // Right-rail targets point left into the page; bottom and top bars flip
      // above/below instead of stretching across the screen. Sidebar items ask
      // for the right side explicitly so the card never covers the menu.
      let side;
      if (step?.side === 'right') {
        // If the neighbour column has no room, center the card instead of
        // dropping it over the other menu items.
        if (space.right < need.right) { setPos({ mode: 'center' }); return; }
        side = 'right';
      } else {
        side = (centerX > vw * 0.55 ? ['left', 'top', 'bottom', 'right']
          : centerY > vh * 0.6 ? ['top', 'left', 'right', 'bottom']
            : centerY < vh * 0.3 ? ['bottom', 'left', 'right', 'top']
              : ['right', 'left', 'bottom', 'top']).find((edge) => space[edge] >= need[edge]);
      }
      if (!side) { setPos({ mode: 'center' }); return; }
      let top;
      let x;
      if (side === 'right' || side === 'left') {
        top = targetRect.top + targetRect.height / 2 - h / 2;
        x = side === 'right' ? targetRect.left + targetRect.width + gap : targetRect.left - gap - w;
      } else {
        x = targetRect.left + targetRect.width / 2 - w / 2;
        top = side === 'bottom' ? targetRect.top + targetRect.height + gap : targetRect.top - gap - h;
      }
      const topClamped = clamp(top, margin, vh - h - margin);
      const leftClamped = clamp(x, margin, vw - w - margin);
      const arrowAt = side === 'right' || side === 'left'
        ? clamp(targetRect.top + targetRect.height / 2 - topClamped, rem() * 1.5, h - rem() * 1.5)
        : clamp(targetRect.left + targetRect.width / 2 - leftClamped, rem() * 1.5, w - rem() * 1.5);
      setPos({ mode: 'side', top: topClamped, left: leftClamped, side, arrowAt });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [targetRect, index, steps.length, narrow, step]);

  useEffect(() => { cardRef.current?.focus({ preventScroll: true }); }, [index, steps.length]);

  // Native capture-phase handler: the overlay is portalled outside the React
  // root, so this is what keeps editor shortcuts from reaching the page and
  // keeps Escape/arrow keys working regardless of React's portal bubbling.
  const overlayRef = useRef(null);

  // The tour is read-only: while it is open the app is inert and every
  // pointer/keyboard interaction outside the card is blocked, so clicking a
  // highlighted control never changes the system.
  useEffect(() => {
    const root = document.getElementById('root');
    const previousInert = root?.getAttribute('inert');
    root?.setAttribute('inert', '');
    const block = (event) => {
      if (overlayRef.current?.contains(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    document.addEventListener('pointerdown', block, true);
    document.addEventListener('mousedown', block, true);
    document.addEventListener('click', block, true);
    document.addEventListener('dblclick', block, true);
    document.addEventListener('touchstart', block, { capture: true, passive: false });
    return () => {
      if (root) {
        if (previousInert == null) root.removeAttribute('inert');
        else root.setAttribute('inert', previousInert);
      }
      document.removeEventListener('pointerdown', block, true);
      document.removeEventListener('mousedown', block, true);
      document.removeEventListener('click', block, true);
      document.removeEventListener('dblclick', block, true);
      document.removeEventListener('touchstart', block, true);
    };
  }, []);

  useEffect(() => {
    const onKey = (event) => {
      if (!overlayRef.current?.contains(event.target)) return;
      event.stopPropagation();
      if (event.key === 'Escape') { event.preventDefault(); finish(); return; }
      if (event.key === 'ArrowRight') { event.preventDefault(); next(); return; }
      if (event.key === 'ArrowLeft') { event.preventDefault(); back(); return; }
      if (event.key === 'Enter') {
        if (event.target.closest?.('button, a, input, select, textarea')) return;
        event.preventDefault();
        next();
        return;
      }
      if (event.key === 'Tab') {
        const nodes = focusables(cardRef.current);
        if (!nodes.length) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        const focused = document.activeElement;
        if (!cardRef.current.contains(focused) || focused === cardRef.current) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
          return;
        }
        if (event.shiftKey && focused === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && focused === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [finish, next, back, index, steps.length]);

  if (!steps.length || typeof document === 'undefined') return null;

  const noTarget = !step?.target;
  const centeredFallback = !noTarget && pos?.mode === 'center';
  const centered = noTarget || centeredFallback;
  const last = index === steps.length - 1;
  const arrow = !centered && pos?.mode === 'side' && !narrow ? pos : null;
  const arrowSideClass = arrow?.side === 'right' ? '-left-2 border-y-8 border-y-transparent border-r-8 border-r-white'
    : arrow?.side === 'left' ? '-right-2 border-y-8 border-y-transparent border-l-8 border-l-white'
      : arrow?.side === 'bottom' ? '-top-2 border-x-8 border-x-transparent border-b-8 border-b-white'
        : '-bottom-2 border-x-8 border-x-transparent border-t-8 border-t-white';
  const cardWidth = centered ? 'w-80 max-w-[calc(100vw_-_2rem)]' : narrow ? 'w-full' : 'w-80 max-w-[min(20rem,33vw)]';

  const card = (
    <div
      ref={cardRef}
      tabIndex={-1}
      className={`venue-tour-card z-10 rounded-xl border border-venflo-border bg-white p-3.5 shadow-xl outline-none ${cardWidth} ${!centered && !narrow ? 'absolute' : ''}`}
      style={!centered && !narrow && pos?.mode === 'side' ? { top: pos.top, left: pos.left } : undefined}
    >
      {arrow && <span aria-hidden="true" className={`absolute h-0 w-0 drop-shadow ${arrowSideClass}`} style={arrow.side === 'right' || arrow.side === 'left' ? { top: arrow.arrowAt - rem() * 0.5 } : { left: arrow.arrowAt - rem() * 0.5 }} />}
      <div key={step.id} className="venue-tour-content">
        <div className="flex items-start justify-between gap-2">
          <h3 id="guided-tour-title" className="text-[14px] font-bold text-venflo-text">{step.title}</h3>
          <button type="button" onClick={finish} aria-label="Close tour" className="-mr-1 -mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-venflo-text-soft transition-colors hover:bg-venflo-bg hover:text-venflo-text">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
          </button>
        </div>
        <p className="mt-1 text-[12.5px] leading-relaxed text-venflo-text-soft">{step.body}</p>
        <div className="mt-3 space-y-2">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1" aria-hidden="true">
              {steps.map((entry, dot) => <span key={entry.id} className={`h-1.5 w-1.5 rounded-full transition-colors ${dot === index ? 'bg-venflo-blue' : 'bg-venflo-gray-300'}`} />)}
            </div>
            <span className="text-[11px] tabular-nums text-venflo-text-soft">{index + 1} of {steps.length}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <button type="button" onClick={finish} className="rounded-md px-1 py-0.5 text-[11.5px] font-medium text-venflo-text-soft transition-colors hover:bg-venflo-bg hover:text-venflo-text">Skip tour</button>
            <div className="flex items-center gap-1.5">
              {index > 0 && <button type="button" onClick={back} className="h-8 rounded-lg border border-venflo-border px-2.5 text-[12px] font-semibold text-venflo-text-soft transition-colors hover:bg-venflo-bg hover:text-venflo-text">Back</button>}
              <button type="button" onClick={next} className="h-8 rounded-lg bg-venflo-blue px-3 text-[12px] font-bold text-white transition-colors hover:bg-venflo-blue-light">{last ? 'Done' : 'Next'}</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(
    <div ref={overlayRef} className="fixed inset-0 z-[200]" role="dialog" aria-modal="true" aria-labelledby="guided-tour-title">
      <div className="venue-tour-backdrop absolute inset-0" onClick={() => {}} />
      {noTarget
        ? <div aria-hidden="true" className="absolute inset-0 bg-venflo-blue-dark/60" />
        : targetRect
          ? <Spotlight rect={targetRect} />
          : <div aria-hidden="true" className="absolute inset-0 bg-venflo-blue-dark/60" />}
      {centered
        ? <div className="absolute inset-0 flex items-center justify-center p-4">{card}</div>
        : narrow
          ? <div className="absolute inset-x-0 bottom-0 p-4">{card}</div>
          : card}
    </div>,
    document.body,
  );
}

/* A "?" button that opens its own tour. */
export function TourButton({ steps, title = 'Take a tour', className = '', activeTab = null, onRequestTab, onStepChange, onOpen }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button
        type="button"
        data-tour-entry=""
        title={title}
        aria-label={title}
        onClick={() => { onOpen?.(); setOpen(true); }}
        className={className || 'flex h-9 w-9 items-center justify-center rounded-lg border border-venflo-border bg-white text-venflo-text-soft transition-colors hover:border-venflo-blue/40 hover:bg-venflo-bg hover:text-venflo-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue'}
      >
        <TourIcon />
      </button>
      {open && <GuidedTour steps={steps} activeTab={activeTab} onRequestTab={onRequestTab} onStepChange={onStepChange} onFinish={close} />}
    </>
  );
}
