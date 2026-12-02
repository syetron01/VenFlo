import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Layer, Stage } from 'react-konva';
import { canvasApi } from '../../api/endpoints';
import { CANVAS_SCALE } from '../canvas/canvasScale';
import useCanvasViewport, { fitViewport, isTypingTarget } from '../canvas/useCanvasViewport';
import useVenueStructure from '../canvas/useVenueStructure';
import { VenueTourPrompt } from '../canvas/VenueTour';

const START_WIDTH = 20;
const START_HEIGHT = 15;

// One hit area, one icon scale, one motion for every floating-canvas control.
const TOOLBAR_BUTTON = 'flex h-9 w-9 items-center justify-center rounded-full text-venflo-text transition-[background-color,color,transform] duration-150 hover:bg-venflo-navy-tint hover:text-venflo-blue active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-venflo-text disabled:active:scale-100';

function initialGeometry(venueType) {
  const dimensions = venueType?.VenuT_Dimensions || {};
  return {
    width: Number(dimensions.width) || START_WIDTH,
    height: Number(dimensions.height) || START_HEIGHT,
    ...(venueType?.VenuT_StructuralData || { boundary: { kind: 'rectangular' }, doors: [], windows: [], columns: [], partitions: [] }),
  };
}

function errorMessage(error) {
  const message = typeof error === 'string' ? error : error?.message;
  if (!message) return 'Could not save the venue template. Review the drawing and try again.';
  try {
    const details = JSON.parse(message);
    if (Array.isArray(details)) return details.map((item) => item.msg?.replace(/^Value error, /, '')).filter(Boolean).join(' ');
  } catch { /* API errors may already be plain text. */ }
  return message;
}

function shapeFromOutline(points = []) {
  if (points.length !== 4) return 'irregular';
  const xs = [...new Set(points.map(([x]) => Number(x).toFixed(3)))];
  const ys = [...new Set(points.map(([, y]) => Number(y).toFixed(3)))];
  return xs.length === 2 && ys.length === 2 ? 'rectangular' : 'irregular';
}

const previewRequest = (_id, body) => canvasApi.previewVenueStructure(body);

/** Admin-only workspace. The shared structure controller runs without project autosave. */
export default function AdminVenueTemplateCanvasEditor({ venueType = null, onCancel, onSubmit }) {
  const isEdit = Boolean(venueType);
  const geometry = useMemo(() => initialGeometry(venueType), [venueType]);
  const initialName = venueType?.VenuT_Name || '';
  const initialCapacity = venueType?.VenuT_MaxCapacity == null ? '' : String(venueType.VenuT_MaxCapacity);
  const [name, setName] = useState(initialName);
  const [capacity, setCapacity] = useState(initialCapacity);
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(initialName);
  const [handMode, setHandMode] = useState(false);
  const [gridVisible, setGridVisible] = useState(true);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const dialogRef = useRef(null);
  const containerRef = useRef(null);
  const stageRef = useRef(null);
  const fittedRef = useRef(false);
  const view = useCanvasViewport(containerRef, handMode, true);
  const handActive = handMode || view.spacePressed || view.isPanning;
  const venue = useVenueStructure({
    projectId: `admin-template:${venueType?.VenuT_ID ?? 'new'}`,
    geometry,
    active: true,
    enabled: true,
    stageRef,
    viewRef: view.viewRef,
    handActive,
    previewRequest,
    autoSave: false,
    cacheEnabled: false,
    structuralOnly: true,
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;
    const update = () => setSize({ w: container.clientWidth, h: container.clientHeight });
    update();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(update);
      observer.observe(container);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  const fit = useCallback(() => {
    if (!venue.draft || !size.w || !size.h) return;
    view.setView(fitViewport({ x: 0, y: 0, width: venue.draft.width * CANVAS_SCALE, height: venue.draft.height * CANVAS_SCALE }, size, 72));
  }, [venue.draft, size, view]);
  useEffect(() => {
    if (!venue.compiled || !size.w || !size.h || fittedRef.current) return;
    fittedRef.current = true;
    fit();
  }, [venue.compiled, size, fit]);

  const changed = venue.dirty || name !== initialName || capacity !== initialCapacity;
  const capacityValid = capacity === '' || (Number.isInteger(Number(capacity)) && Number(capacity) > 0);
  const canSave = name.trim().length > 0 && capacityValid && Boolean(venue.draft?.floorplan) && !venue.pending && !saving;
  const planWidth = Number(venue.draft?.width);
  const planHeight = Number(venue.draft?.height);
  const planSummary = Number.isFinite(planWidth) && Number.isFinite(planHeight) && planWidth > 0 && planHeight > 0
    ? `${Math.round(planWidth)} × ${Math.round(planHeight)} m · ${Math.round(planWidth * planHeight)} m²`
    : null;
  const beginTitleEdit = () => { setTitleDraft(name); setEditingTitle(true); };
  const commitTitle = () => { setName(titleDraft.trim()); setEditingTitle(false); };
  const cancelTitle = () => { setTitleDraft(name); setEditingTitle(false); };

  const close = () => {
    if (saving) return;
    if (changed) setConfirmLeave(true);
    else onCancel();
  };

  useEffect(() => {
    const beforeUnload = (event) => {
      if (!changed || saving) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [changed, saving]);

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    setSaveError('');
    try {
      const draft = venue.draft;
      const compiled = await canvasApi.previewVenueStructure(draft);
      // Format 3 is the same graph the planner edits. The server compiles and
      // validates this structure again before persisting the template.
      await onSubmit({
        Vntyp_Name: name.trim(),
        Vntyp_Dimensions: { width: compiled.width, height: compiled.height },
        Vntyp_Shape: shapeFromOutline(compiled.boundary?.points),
        Vntyp_MaxCapacity: capacity === '' ? null : Number(capacity),
        Vntyp_StructuralData: { format: 3, floorplan: compiled.floorplan },
      });
    } catch (error) {
      setSaveError(errorMessage(error));
      venue.focusErrorNode?.(error?.data?.error_node_id);
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== 'Escape' || isTypingTarget(event.target) || confirmLeave || saving || venue.drawing || venue.selection) return;
      event.preventDefault();
      close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    const previouslyFocused = document.activeElement;
    return () => previouslyFocused?.focus?.();
  }, []);

  const trapTab = (event) => {
    if (event.key !== 'Tab') return;
    const region = confirmLeave ? dialogRef.current?.querySelector('[role="alertdialog"]') : dialogRef.current;
    const items = [...(region?.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex="0"]') || [])];
    if (!items.length) return;
    const first = items[0], last = items.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };
  useEffect(() => {
    if (confirmLeave) dialogRef.current?.querySelector('[role="alertdialog"] button')?.focus();
  }, [confirmLeave]);

  const zoom = view.view.zoom;
  const grid = CANVAS_SCALE * zoom / 100;
  const dropRoom = (event) => {
    const roomShape = event.dataTransfer.getData('application/venflo-room');
    if (!['square', 'l', 'u', 't'].includes(roomShape)) return;
    event.preventDefault();
    const box = containerRef.current?.getBoundingClientRect();
    if (!box) return;
    const current = view.viewRef.current;
    const x = (event.clientX - box.left - current.x) / (CANVAS_SCALE * current.zoom / 100);
    const y = (event.clientY - box.top - current.y) / (CANVAS_SCALE * current.zoom / 100);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    venue.placeRoom(roomShape, [x, y]);
  };
  return (
    <div ref={dialogRef} onKeyDown={trapTab} role="dialog" aria-modal="true" aria-labelledby="admin-venue-title" className="fixed inset-0 z-[100] flex flex-col bg-[#F4F6FB] text-venflo-text">
      <header className="sticky top-0 z-20 flex flex-wrap items-center gap-3 border-b border-venflo-border bg-white px-5 py-3 shadow-sm">
        <span id="admin-venue-title" className="sr-only">{isEdit ? 'Edit venue type' : 'Create venue type'}</span>
        <input type="text" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Convention Hall" aria-hidden="true" tabIndex={-1} className="sr-only" />
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-5 gap-y-2">
          <div className="min-w-0 w-full sm:w-auto sm:max-w-[400px]" data-tour="venue-name">
            <div className="group flex items-center gap-2">
              <button type="button" onClick={close} aria-label="Back to display management" title="Back to display management" className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg text-venflo-text-soft transition-colors hover:bg-venflo-navy-tint hover:text-venflo-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M15 6l-6 6 6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </button>
              {editingTitle ? (
                <input
                  autoFocus
                  value={titleDraft}
                  maxLength={150}
                  onChange={(event) => setTitleDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') { event.preventDefault(); commitTitle(); }
                    if (event.key === 'Escape') { event.preventDefault(); cancelTitle(); }
                  }}
                  onBlur={commitTitle}
                  aria-label="Venue type name" placeholder="e.g. Convention Hall"
                  className="h-9 w-full rounded-lg border border-venflo-border bg-white px-2.5 text-lg font-bold text-venflo-text outline-none focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/20"
                />
              ) : (
                <h2 className="truncate text-lg font-bold text-venflo-text">{name || 'Untitled venue type'}</h2>
              )}
              {!editingTitle && (
                <button type="button" onClick={beginTitleEdit} aria-label="Edit venue type name" title="Edit name" className="rounded p-1 text-venflo-text-soft opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-venflo-navy-tint hover:text-venflo-blue focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3zM13.5 7.5l3 3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative" data-tour="venue-capacity">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-venflo-text-soft"><circle cx="9" cy="8" r="2.5" stroke="currentColor" strokeWidth="1.6"/><path d="M4 19c0-2.8 2.2-5 5-5s5 2.2 5 5M16 7.5a2 2 0 0 1 0 4M17 19c0-2-.7-3.7-1.8-4.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>
              <input
                type="number"
                min="1"
                step="1"
                value={capacity}
                onChange={(event) => setCapacity(event.target.value)}
                aria-label="Maximum capacity (guests)"
                placeholder="Optional"
                className="h-9 w-[150px] rounded-lg border border-venflo-border bg-white pl-8 pr-14 text-sm text-venflo-text outline-none focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/20"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-venflo-text-soft">guests</span>
            </div>
            {planSummary && <p className="text-[12px] text-venflo-text-soft">{planSummary}</p>}
          </div>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2" data-tour="venue-header-actions">
          <span className={`flex items-center gap-1.5 text-[11.5px] font-semibold ${changed ? 'text-venflo-accent' : 'text-venflo-green'}`}>
            <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${changed ? 'bg-venflo-accent' : 'bg-venflo-green'}`} />
            {changed ? 'Unsaved changes' : 'All changes saved'}
          </span>
          <button type="button" onClick={close} disabled={saving} className="h-9 rounded-lg border border-venflo-border px-4 text-[12.5px] font-semibold text-venflo-text transition-colors hover:bg-[#F7F8FC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue disabled:opacity-50">Cancel</button>
          <button type="button" onClick={save} disabled={!canSave || !changed} className="h-9 rounded-lg bg-venflo-blue px-4 text-[12.5px] font-semibold text-white transition-colors hover:bg-venflo-blue-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50">{saving ? 'Saving…' : isEdit ? 'Save changes' : 'Save template'}</button>
        </div>
      </header>

      {(saveError || !capacityValid) && <div role="alert" className="shrink-0 border-b border-red-200 bg-red-50 px-5 py-2 text-sm text-red-700">{saveError || 'Maximum capacity must be a positive whole number.'}</div>}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="relative min-h-[340px] min-w-0 flex-1 overflow-hidden" ref={containerRef} tabIndex={0} aria-label="Venue template canvas" data-tour="venue-canvas" onPointerDownCapture={view.onPointerDownCapture}
          onDragOver={(event) => { if (event.dataTransfer.types.includes('application/venflo-room')) event.preventDefault(); }} onDrop={dropRoom}
          style={{ backgroundColor: '#F5F7FA', ...(gridVisible ? { backgroundImage: 'linear-gradient(#DDE4EB 1px, transparent 1px), linear-gradient(90deg, #DDE4EB 1px, transparent 1px)', backgroundSize: `${grid}px ${grid}px`, backgroundPosition: `${view.view.x}px ${view.view.y}px` } : {}), cursor: view.isPanning ? 'grabbing' : handActive ? 'grab' : venue.drawing ? 'crosshair' : 'default' }}>
          {size.w > 0 && size.h > 0 && <Stage ref={stageRef} width={size.w} height={size.h} x={view.view.x} y={view.view.y} scaleX={zoom / 100} scaleY={zoom / 100}
            onClick={venue.click} onTap={(event) => venue.click({ ...event, evt: { ...event.evt, button: 0 } })} onMouseMove={venue.pointerMove}>
            <Layer>{venue.scene}</Layer>
          </Stage>}
          {!venue.compiled && <div role="status" className="absolute left-5 top-5 rounded-lg border border-venflo-border bg-white px-3 py-2 text-sm shadow-sm">{venue.error || 'Preparing venue canvas…'}</div>}
          {venue.overlays}
          <div className="absolute bottom-6 left-1/2 flex -translate-x-1/2 flex-col items-end gap-2">
            {venue.tour?.prompt&&<VenueTourPrompt onStart={venue.tour.start} onDismiss={venue.tour.dismissPrompt} />}
            <div data-canvas-ui data-tour="venue-toolbar" className="flex items-center gap-1 rounded-full border border-venflo-blue bg-white px-1.5 py-1 shadow-lg">
            <div className="flex items-center">
              <button type="button" onClick={venue.undo} disabled={!venue.canUndo} title="Undo (Ctrl/Cmd+Z)" aria-label="Undo venue edit" className={TOOLBAR_BUTTON}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9 7L4 12l5 5M4 12h11a5 5 0 010 10h-1" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </button>
              <button type="button" onClick={venue.redo} disabled={!venue.canRedo} title="Redo (Ctrl/Cmd+Shift+Z)" aria-label="Redo venue edit" className={TOOLBAR_BUTTON}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M15 7l5 5-5 5M20 12H9a5 5 0 000 10h1" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </button>
            </div>
            <span aria-hidden="true" className="mx-0.5 h-6 w-px bg-venflo-border" />
            <div className="flex items-center">
              <button type="button" onClick={() => view.zoomAt(zoom / 1.2)} title="Zoom out" aria-label="Zoom out" className={TOOLBAR_BUTTON}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.6"/><path d="M21 21l-4.3-4.3M8 11h6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>
              </button>
              <span className="w-11 text-center text-[11.5px] font-medium tabular-nums text-venflo-text-soft">{Math.round(zoom)}%</span>
              <button type="button" onClick={() => view.zoomAt(zoom * 1.2)} title="Zoom in" aria-label="Zoom in" className={TOOLBAR_BUTTON}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.6"/><path d="M21 21l-4.3-4.3M11 8v6M8 11h6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>
              </button>
            </div>
            <span aria-hidden="true" className="mx-0.5 h-6 w-px bg-venflo-border" />
            <div className="relative flex items-center rounded-full bg-venflo-bg p-0.5">
              <span aria-hidden="true" className={`pointer-events-none absolute bottom-0.5 left-0.5 top-0.5 w-9 rounded-full bg-venflo-blue-tint ring-1 ring-venflo-blue transition-[transform,opacity] duration-200 ease-out ${handMode ? 'translate-x-full' : 'translate-x-0'} ${handMode || venue.tool === 'select' ? 'opacity-100' : 'opacity-0'}`} />
              <button type="button" onClick={() => { setHandMode(false); venue.chooseTool('select'); }} aria-pressed={!handMode && venue.tool === 'select'} title="Select" aria-label="Select tool"
                className={`relative flex h-9 w-9 items-center justify-center rounded-full transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue ${!handMode && venue.tool === 'select' ? 'text-venflo-blue' : 'text-venflo-text hover:bg-venflo-navy-tint hover:text-venflo-blue'}`}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 4l12 7-5 1.7L10.4 18z" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </button>
              <button type="button" onClick={() => setHandMode(true)} aria-pressed={handMode} title="Pan" aria-label="Pan tool"
                className={`relative flex h-9 w-9 items-center justify-center rounded-full transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue ${handMode ? 'text-venflo-blue' : 'text-venflo-text hover:bg-venflo-navy-tint hover:text-venflo-blue'}`}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3v18M3 12h18M6 6l-3 3 3 3M18 6l3 3-3 3M6 18l-3-3 3-3M18 18l3-3-3-3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </button>
            </div>
            <span aria-hidden="true" className="mx-0.5 h-6 w-px bg-venflo-border" />
            <button type="button" onClick={() => setGridVisible(value => !value)} aria-pressed={gridVisible} title="Grid" aria-label="Toggle grid"
              className={`${TOOLBAR_BUTTON} ${gridVisible ? 'bg-venflo-blue-tint text-venflo-blue ring-1 ring-venflo-blue' : ''}`}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="1.5" stroke="currentColor" strokeWidth="1.6"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18" stroke="currentColor" strokeWidth="1.2"/></svg>
            </button>
            <span aria-hidden="true" className="mx-0.5 h-6 w-px bg-venflo-border" />
            <button type="button" onClick={fit} title="Fit" aria-label="Fit venue to view" className={TOOLBAR_BUTTON}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
            </button>
            <span aria-hidden="true" className="mx-0.5 h-6 w-px bg-venflo-border" />
            <button type="button" onClick={venue.tour?.start} data-tour-entry="" title="Take a tour" aria-label="Take a tour" className={TOOLBAR_BUTTON}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.6"/><path d="M9.7 9.4a2.4 2.4 0 1 1 3.4 2.2c-.7.3-1 .8-1 1.6M12 16.6h.01" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>
            </button>
            </div>
          </div>
        </div>
        <aside className="flex min-h-0 w-full shrink-0 flex-col border-t border-venflo-border bg-white lg:w-[340px] lg:border-l lg:border-t-0" aria-label="Venue structure inspector">
          {venue.panel}
        </aside>
      </div>

      {venue.tour?.node}
      {confirmLeave && <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/45 p-4" role="presentation">
        <div role="alertdialog" aria-modal="true" aria-labelledby="unsaved-venue-title" className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl">
          <h3 id="unsaved-venue-title" className="text-base font-bold">Discard unsaved changes?</h3>
          <p className="mt-2 text-sm text-venflo-text-soft">Your changes to this venue template have not been saved.</p>
          <div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => setConfirmLeave(false)} className="rounded-lg border border-venflo-border px-3 py-2 text-sm">Keep editing</button><button type="button" onClick={onCancel} className="rounded-lg bg-venflo-red px-3 py-2 text-sm font-semibold text-white">Discard changes</button></div>
        </div>
      </div>}
    </div>
  );
}
