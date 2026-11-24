import { useEffect, useRef, useState } from 'react';
import { toast, useToasts } from '../utils/toast';

const VARIANT_META = {
  success: {
    rail: 'bg-venflo-green',
    badge: 'bg-venflo-green-tint text-venflo-green',
    bar: 'bg-venflo-green',
    titleColor: 'text-venflo-green',
    role: 'status',
    live: 'polite',
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M20 6L9 17l-5-5"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="venflo-check-draw"
        />
      </svg>
    ),
  },
  error: {
    rail: 'bg-venflo-red',
    badge: 'bg-venflo-red-tint text-venflo-red',
    bar: 'bg-venflo-red',
    titleColor: 'text-venflo-red',
    role: 'alert',
    live: 'assertive',
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
        <path d="M12 8v5M12 16.5h.01" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    ),
  },
  warning: {
    rail: 'bg-venflo-accent',
    badge: 'bg-venflo-accent-light text-[#8A6413]',
    bar: 'bg-venflo-accent',
    titleColor: 'text-[#8A6413]',
    role: 'status',
    live: 'polite',
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M12 3.5L2.5 20h19L12 3.5z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
        <path d="M12 10v4.5M12 17.5h.01" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    ),
  },
  info: {
    rail: 'bg-venflo-blue',
    badge: 'bg-venflo-blue-tint text-venflo-blue',
    bar: 'bg-venflo-blue',
    titleColor: 'text-venflo-blue',
    role: 'status',
    live: 'polite',
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
        <path d="M12 11v5M12 8h.01" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    ),
  },
};

function ToastItem({ item }) {
  const meta = VARIANT_META[item.variant] || VARIANT_META.info;
  const [paused, setPaused] = useState(false);
  const remainingRef = useRef(item.duration);
  const startedAtRef = useRef(Date.now());
  const timerRef = useRef(null);

  const hasTimer = Number.isFinite(item.duration) && item.duration > 0;

  useEffect(() => {
    remainingRef.current = item.duration;
  }, [item.id, item.createdAt, item.duration]);

  useEffect(() => {
    if (!hasTimer || paused) return undefined;
    startedAtRef.current = Date.now();
    timerRef.current = setTimeout(() => {
      toast.dismiss(item.id);
    }, Math.max(0, remainingRef.current));

    return () => {
      clearTimeout(timerRef.current);
      const elapsed = Date.now() - startedAtRef.current;
      remainingRef.current = Math.max(0, remainingRef.current - elapsed);
    };
  }, [hasTimer, paused, item.id, item.createdAt]);

  return (
    <div
      role={meta.role}
      aria-live={meta.live}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="venflo-toast-enter pointer-events-auto relative mb-3 overflow-hidden rounded-lg border border-venflo-border bg-white p-3 text-sm shadow-[0_16px_36px_-8px_rgba(14,23,64,0.18),0_4px_12px_-2px_rgba(14,23,64,0.08)]"
    >
      <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 ${meta.rail}`} />

      <div className="flex items-start gap-3 pl-1.5">
        <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${meta.badge}`}>
          {meta.icon}
        </span>

        <div className="min-w-0 flex-1 pt-0.5">
          {item.title && (
            <p className={`font-display text-[12px] font-bold tracking-tight ${meta.titleColor}`}>
              {item.title}
            </p>
          )}
          {item.message && (
            <p className="font-medium leading-snug text-venflo-gray-900">
              {item.message}
            </p>
          )}
          {item.action?.label && (
            <button
              type="button"
              onClick={() => {
                item.action.onClick?.();
                toast.dismiss(item.id);
              }}
              className="mt-1.5 inline-flex items-center text-[12px] font-bold text-venflo-blue hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue"
            >
              {item.action.label}
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => toast.dismiss(item.id)}
          aria-label="Dismiss notification"
          className="-mr-0.5 -mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-venflo-text-soft transition-colors hover:bg-venflo-gray-100 hover:text-venflo-gray-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-venflo-blue"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      {hasTimer && (
        <div className="-mx-3 -mb-3 mt-2.5 h-[2px] bg-venflo-gray-100">
          <div
            key={`${item.id}-${item.createdAt}`}
            className={`venflo-toast-progress h-full w-full ${meta.bar}`}
            style={{
              animationDuration: `${item.duration}ms`,
              animationPlayState: paused ? 'paused' : 'running',
            }}
          />
        </div>
      )}
    </div>
  );
}

export default function ToastViewport() {
  const items = useToasts();
  if (items.length === 0) return null;

  return (
    <div
      aria-label="Notifications"
      className="pointer-events-none fixed top-5 left-1/2 z-[70] flex w-[min(440px,calc(100vw-2rem))] -translate-x-1/2 flex-col"
    >
      {items.map((item) => (
        <ToastItem key={item.id} item={item} />
      ))}
    </div>
  );
}
