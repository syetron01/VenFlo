import { useState } from 'react';
import { formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';

export default function AccountBlockedModal({ blockedInfo, onConfirm, mode = 'session' }) {
  const dtPrefs = useDateTimePrefs();
  const [copied, setCopied] = useState(false);

  if (!blockedInfo) return null;

  const isPermanent = Boolean(blockedInfo.isPermanent || !blockedInfo.blockedUntil);
  const untilLabel = isPermanent
    ? 'Permanent'
    : formatDateTime(blockedInfo.blockedUntil, dtPrefs);
  const blockedAtLabel = blockedInfo.blockedAt
    ? formatDateTime(blockedInfo.blockedAt, dtPrefs)
    : null;
  const reasonText = blockedInfo.reason || 'Access suspended by an administrator.';

  const appealSubject = encodeURIComponent('VenFlo Account Suspension Appeal');
  const appealBody = encodeURIComponent(
    [
      'Hello VenFlo Administrator,',
      '',
      'I would like to request a review of my account suspension:',
      `Reason: ${reasonText}`,
      `Duration: ${isPermanent ? 'Permanent' : `Until ${untilLabel}`}`,
      blockedAtLabel ? `Blocked On: ${blockedAtLabel}` : null,
      '',
      'Additional details from me:',
      '',
    ]
      .filter((line) => line !== null)
      .join('\n')
  );
  const appealHref = `mailto:admin@venflo.com?subject=${appealSubject}&body=${appealBody}`;

  const handleCopy = async () => {
    const summary = [
      'Account Suspended',
      `Reason: ${reasonText}`,
      `Duration: ${isPermanent ? 'Permanent' : `Until ${untilLabel}`}`,
      blockedAtLabel ? `Blocked On: ${blockedAtLabel}` : null,
      blockedInfo.notes ? `Notes: ${blockedInfo.notes}` : null,
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard?.writeText(summary);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* Clipboard may be unavailable in restricted contexts. */
    }
  };

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4"
      style={{ background: 'rgba(14, 23, 64, 0.72)', backdropFilter: 'blur(4px)' }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="account-blocked-title"
        className="w-full max-w-[480px] overflow-hidden rounded-[20px] border border-[#F3C9C9] bg-white shadow-2xl"
      >
        <div className="border-b border-[#F3C9C9] bg-venflo-red-tint px-6 py-5">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-venflo-red text-white">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
                <path d="M5.6 5.6l12.8 12.8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </span>
            <div>
              <h2
                id="account-blocked-title"
                className="text-[17px] font-bold text-venflo-red"
                style={{ fontFamily: "'Space Grotesk', sans-serif" }}
              >
                Account Suspended
              </h2>
              <p className="text-[12.5px] text-venflo-gray-700">
                {mode === 'login'
                  ? 'You cannot sign in while this suspension is active.'
                  : 'Your session has been suspended by a System Administrator.'}
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-3.5 px-6 py-5 text-[13px]">
          <div className="rounded-xl border border-venflo-border bg-venflo-gray-50 p-3.5">
            <p className="font-['IBM_Plex_Mono'] text-[10.5px] font-semibold uppercase tracking-[0.06em] text-venflo-text-soft">
              Reason
            </p>
            <p className="mt-1 font-semibold text-venflo-blue-dark">
              {reasonText}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-venflo-border bg-white p-3">
              <p className="font-['IBM_Plex_Mono'] text-[10.5px] font-semibold uppercase tracking-[0.06em] text-venflo-text-soft">
                Duration
              </p>
              <p className="mt-1 text-[13px] font-semibold text-venflo-gray-900">
                {isPermanent ? 'Permanent' : `Until ${untilLabel}`}
              </p>
            </div>
            {blockedAtLabel && (
              <div className="rounded-xl border border-venflo-border bg-white p-3">
                <p className="font-['IBM_Plex_Mono'] text-[10.5px] font-semibold uppercase tracking-[0.06em] text-venflo-text-soft">
                  Blocked On
                </p>
                <p className="mt-1 text-[13px] font-semibold text-venflo-gray-900">
                  {blockedAtLabel}
                </p>
              </div>
            )}
          </div>

          {blockedInfo.notes && (
            <div className="rounded-xl border border-venflo-border bg-venflo-blue-tint/50 p-3.5">
              <p className="font-['IBM_Plex_Mono'] text-[10.5px] font-semibold uppercase tracking-[0.06em] text-venflo-blue">
                Additional Notes
              </p>
              <p className="mt-1 text-[12.5px] leading-relaxed text-venflo-gray-800">
                {blockedInfo.notes}
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-venflo-border px-6 py-4">
          <div className="flex items-center gap-2">
            <a
              href={appealHref}
              className="inline-flex items-center rounded-lg border border-venflo-border bg-white px-3.5 py-2 text-[12px] font-semibold text-venflo-blue transition-colors hover:bg-venflo-blue-tint"
            >
              Request Review
            </a>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center rounded-lg border border-venflo-border bg-white px-3 py-2 text-[12px] font-semibold text-venflo-gray-700 transition-colors hover:bg-venflo-gray-50"
            >
              {copied ? 'Copied' : 'Copy Details'}
            </button>
          </div>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-lg bg-venflo-red px-4 py-2 text-[12.5px] font-bold text-white transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-red focus-visible:ring-offset-2"
          >
            {mode === 'login' ? 'Back to Sign In' : 'Sign Out & Return to Login'}
          </button>
        </div>
      </div>
    </div>
  );
}
