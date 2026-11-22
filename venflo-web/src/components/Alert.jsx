import { useEffect, useState } from 'react';

const ALERT_VARIANTS = {
  success: {
    container: 'border-venflo-green/25 bg-venflo-green-tint/70 text-venflo-gray-900',
    rail: 'bg-venflo-green',
    badge: 'bg-venflo-green text-white',
    bar: 'bg-venflo-green',
    role: 'status',
    icon: (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M20 6L9 17l-5-5"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="venflo-check-draw"
        />
      </svg>
    ),
  },
  error: {
    container: 'border-venflo-red/25 bg-venflo-red-tint/75 text-venflo-gray-900',
    rail: 'bg-venflo-red',
    badge: 'bg-venflo-red text-white',
    bar: 'bg-venflo-red',
    role: 'alert',
    icon: (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M12 8v5M12 16.5h.01" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    ),
  },
  warning: {
    container: 'border-venflo-accent/35 bg-venflo-accent-light/75 text-venflo-gray-900',
    rail: 'bg-venflo-accent',
    badge: 'bg-venflo-accent text-white',
    bar: 'bg-venflo-accent',
    role: 'alert',
    icon: (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M12 8v5M12 16.5h.01" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    ),
  },
  info: {
    container: 'border-venflo-blue/20 bg-venflo-blue-tint/70 text-venflo-gray-900',
    rail: 'bg-venflo-blue',
    badge: 'bg-venflo-blue text-white',
    bar: 'bg-venflo-blue',
    role: 'status',
    icon: (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M12 11v5M12 8h.01" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    ),
  },
};

export default function Alert({
  variant = 'info',
  title,
  children,
  onDismiss,
  dismissible = true,
  autoDismiss = 0,
  className = '',
}) {
  const [hidden, setHidden] = useState(false);
  const meta = ALERT_VARIANTS[variant] || ALERT_VARIANTS.info;

  useEffect(() => {
    setHidden(false);
  }, [children, title, variant]);

  useEffect(() => {
    if (!autoDismiss || autoDismiss <= 0 || hidden) return undefined;
    const timer = setTimeout(() => {
      if (onDismiss) onDismiss();
      else setHidden(true);
    }, autoDismiss);
    return () => clearTimeout(timer);
  }, [autoDismiss, hidden, onDismiss, children, title]);

  if (hidden || (!children && !title)) return null;

  const handleClose = () => {
    if (onDismiss) onDismiss();
    else setHidden(true);
  };

  return (
    <div
      role={meta.role}
      className={`venflo-toast-enter relative overflow-hidden rounded-xl border ${meta.container} ${className}`}
    >
      <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 ${meta.rail}`} />
      <div className="flex items-start gap-2.5 py-2.5 pl-3.5 pr-2.5">
        <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md ${meta.badge}`}>
          {meta.icon}
        </span>
        <div className="min-w-0 flex-1 text-[12.5px] font-medium leading-snug">
          {title && <p className="font-display font-bold">{title}</p>}
          {children}
        </div>
        {dismissible && (
          <button
            type="button"
            onClick={handleClose}
            aria-label="Dismiss alert"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-venflo-text-soft transition-colors hover:bg-black/5 hover:text-venflo-gray-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-venflo-blue"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          </button>
        )}
      </div>
      {autoDismiss > 0 && (
        <div className="h-[2px] w-full bg-black/5">
          <div
            className={`venflo-toast-progress h-full w-full ${meta.bar}`}
            style={{ animationDuration: `${autoDismiss}ms` }}
          />
        </div>
      )}
    </div>
  );
}
