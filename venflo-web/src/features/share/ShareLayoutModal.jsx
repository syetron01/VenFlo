import { useEffect, useRef } from 'react';
import ShareBrief from './ShareBrief';

/**
 * Share Layout over the canvas, opened from the Layout Editor's project menu.
 *
 * Same publish / passcode / poster workflow as the standalone Share page, so a
 * planner can hand out the venue's view-only link without leaving the editor.
 */
export default function ShareLayoutModal({ onClose }) {
  const closeRef = useRef(null);
  // The parent re-renders while this is open (autosave status), so keep the
  // latest handler in a ref: re-running the effect would pull focus off the
  // passcode field every time the editor paints.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') onCloseRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-layout-modal-title"
        data-testid="share-layout-modal"
        className="relative z-10 flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-venflo-border px-6 py-4">
          <div>
            <h2 id="share-layout-modal-title" className="text-[16px] font-bold text-venflo-text">
              Share Layout
            </h2>
            <p className="mt-0.5 text-[12px] text-venflo-text-soft">
              Publish the view-only link and entrance poster without leaving the editor.
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close Share Layout"
            className="rounded p-1 text-venflo-text-soft hover:bg-venflo-gray-50 hover:text-venflo-text"
          >
            ✕
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <ShareBrief embedded />
        </div>
      </div>
    </div>
  );
}
