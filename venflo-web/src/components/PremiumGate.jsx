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
      <div className="max-w-md rounded-xl border border-venflo-blue/20 bg-venflo-navy-tint p-8 text-center">
        <div className="mb-3 text-[28px] leading-none">🔒</div>
        <h1 className="text-[17px] font-bold text-venflo-text">{title}</h1>
        <p className="mt-2 text-[13px] leading-relaxed text-venflo-text-soft">{children}</p>
        <Link
          to="/planner/settings/billing/checkout"
          className="mt-5 inline-block rounded-lg bg-venflo-accent px-5 py-2.5 text-[13px] font-bold text-venflo-blue-dark transition-colors hover:bg-venflo-accent-light"
        >
          Upgrade to Premium
        </Link>
      </div>
    </div>
  );
}
