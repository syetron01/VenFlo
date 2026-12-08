import { Link } from 'react-router-dom';

/**
 * Full-screen stand-in for a Premium-only screen.
 *
 * The KB feature matrix puts AI venue capture, the heuristic solver, AI
 * auto-fix, crowd simulation, flow analytics and the preliminary RA 9514 report export behind
 * the Premium tier. The backend enforces all of them with a 402, so this is
 * not the access control — it exists so a free planner is told what the
 * feature is and where to enable it, instead of walking into a failed request.
 *
 * Screens that only have one premium control disable that control in place
 * rather than rendering this; use this when the whole screen is the feature.
 */
export default function PremiumGate({ title, children }) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div className="relative w-full max-w-lg overflow-hidden rounded-[24px] bg-white p-8 text-center shadow-[0_28px_70px_-32px_color-mix(in_srgb,var(--color-venflo-blue)_55%,transparent)] ring-1 ring-venflo-border sm:p-10">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-1.5"
          style={{ backgroundImage: 'linear-gradient(90deg, var(--color-venflo-blue), var(--color-venflo-accent))' }}
        />

        <span className="inline-flex items-center gap-1.5 rounded-full bg-venflo-accent-light px-3 py-1 text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#9A5B00] ring-1 ring-venflo-accent/40">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9L12 3z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
          </svg>
          Premium feature
        </span>

        <div className="mx-auto mt-5 flex h-16 w-16 items-center justify-center rounded-full bg-venflo-navy-tint ring-8 ring-venflo-navy-tint/60">
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" stroke="var(--color-venflo-blue)" strokeWidth="1.8" />
            <path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7" stroke="var(--color-venflo-blue)" strokeWidth="1.8" strokeLinecap="round" />
            <circle cx="12" cy="15.4" r="1.3" fill="var(--color-venflo-blue)" />
          </svg>
        </div>

        <h1 className="mt-5 text-[20px] font-bold leading-tight text-venflo-blue-dark">{title}</h1>
        <p className="mx-auto mt-2.5 max-w-sm text-[13px] leading-relaxed text-venflo-text-soft">{children}</p>

        <Link
          to="/planner/settings/billing"
          className="mt-6 inline-flex items-center justify-center gap-2 rounded-full bg-venflo-blue px-6 py-3 text-[13px] font-bold text-white shadow-[0_12px_26px_-12px_color-mix(in_srgb,var(--color-venflo-blue)_70%,transparent)] transition-colors hover:bg-venflo-blue-light focus:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue focus-visible:ring-offset-2"
        >
          Upgrade to Premium
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M5 12h13M12 6l6 6-6 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </Link>
        <p className="mt-3 text-[11.5px] text-venflo-text-soft">Your current layouts and compliance checks stay untouched.</p>
      </div>
    </div>
  );
}
