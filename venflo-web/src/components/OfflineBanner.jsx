import { useEffect, useRef } from 'react';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { toast } from '../utils/toast';

/**
 * Displays a persistent, non-blocking banner whenever the browser or API
 * connection is offline, with a manual Retry action and reconnect toast.
 */
export default function OfflineBanner({ className = '', message }) {
  const { isOffline, checking, retry } = useNetworkStatus();
  const wasOfflineRef = useRef(false);

  useEffect(() => {
    if (isOffline) {
      wasOfflineRef.current = true;
      return;
    }
    if (wasOfflineRef.current) {
      wasOfflineRef.current = false;
      toast.success('Back online — connection restored.', { id: 'venflo-network-restored' });
    }
  }, [isOffline]);

  if (!isOffline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="offline-banner"
      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-[13px] text-amber-950 shadow-sm ${className}`.trim()}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          aria-hidden="true"
          className="inline-flex h-2.5 w-2.5 shrink-0 rounded-full bg-amber-500"
        />
        <p className="font-medium leading-snug">
          {message || 'You are offline. Changes and live checks that require internet are paused until your connection returns.'}
        </p>
      </div>
      <button
        type="button"
        onClick={() => { void retry(); }}
        disabled={checking}
        className="shrink-0 rounded-lg border border-amber-400 bg-white px-3 py-1 text-[12px] font-semibold text-amber-900 transition-colors hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {checking ? 'Checking…' : 'Retry'}
      </button>
    </div>
  );
}
