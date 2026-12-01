import { useEffect } from 'react';
import { IconSearch, IconX } from '../../components/icons/Icons';

/* ─────────────────────────────────────────────────────────────
   Shared vocabulary for the Regulations section.

   Both pages read as one marked-up document: a sheet per chapter
   or stage, hairline-divided rows, a measured plate on the left
   and a status margin outside it. The mono face carries every
   figure and citation — the two things in this section that are
   quoted rather than written.
   ───────────────────────────────────────────────────────────── */

export const STATUS_COLOR = {
  pass: '#1E8E5A',
  warn: '#E0A82E',
  fail: '#D33B3B',
  done: '#1E8E5A',
  open: 'transparent',
};

/* `/` jumps to search, the way it does in every reference tool a
   planner already uses. Ignored while they are typing somewhere else. */
export function useSlashFocus(ref) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target;
      if (!t) return;
      const tag = t.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable) return;
      e.preventDefault();
      ref.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ref]);
}

/* ───────── Page header ───────── */
export function PageHeader({ eyebrow, title, lede, aside }) {
  // Same breakpoint as the body grid, so the header and the columns below it
  // change shape together.
  return (
    <header className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-5">
      <div className="flex-1 min-w-0">
        <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.18em] text-venflo-blue">
          {eyebrow}
        </p>
        <h1 className="font-display text-[26px] font-bold text-venflo-gray-900 leading-[1.15] mt-2">
          {title}
        </h1>
        <p className="text-[13px] text-venflo-text-soft mt-2 max-w-[64ch] leading-relaxed">{lede}</p>
      </div>
      {aside && <div className="flex-shrink-0">{aside}</div>}
    </header>
  );
}

/* ───────── Search ───────── */
export function SearchField({ inputRef, value, onChange, label, placeholder, hint }) {
  return (
    <div>
      <div className="bg-white rounded-lg border border-venflo-border flex items-center gap-2.5 px-3.5 h-11 focus-within:border-venflo-blue focus-within:ring-2 focus-within:ring-venflo-blue/10 transition-colors">
        <IconSearch size={15} className="text-venflo-text-soft flex-shrink-0" />
        <input
          ref={inputRef}
          type="search"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={label}
          placeholder={placeholder}
          className="flex-1 min-w-0 outline-none text-[13px] text-venflo-text placeholder:text-venflo-text-soft bg-transparent"
        />
        {value ? (
          <button
            onClick={() => onChange('')}
            aria-label="Clear search"
            className="text-venflo-text-soft hover:text-venflo-text rounded p-0.5 -m-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue"
          >
            <IconX size={14} />
          </button>
        ) : (
          <kbd className="hidden sm:block font-mono text-[10px] text-venflo-text-soft border border-venflo-border rounded px-1.5 py-0.5 leading-none">
            /
          </kbd>
        )}
      </div>
      {hint && (
        <p className="font-mono text-[10.5px] text-venflo-text-soft mt-2 tabular-nums" aria-live="polite">
          {hint}
        </p>
      )}
    </div>
  );
}

/* ───────── Tab strip ─────────
   Chapters and filters read as the tabbed dividers of a code book,
   not as a tray of loose pills. */
export function TabStrip({ tabs, active, onSelect, ariaLabel }) {
  return (
    <div className="border-b border-venflo-border overflow-x-auto overflow-y-hidden" role="tablist" aria-label={ariaLabel}>
      <div className="flex gap-1 min-w-max">
        {tabs.map((tab) => {
          const isActive = tab.key === active;
          return (
            <button
              key={tab.key}
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelect(tab.key)}
              className={`relative px-3 pb-2.5 pt-1 text-[12.5px] font-semibold whitespace-nowrap border-b-2 -mb-px transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue rounded-t ${
                isActive
                  ? 'text-venflo-blue border-venflo-blue'
                  : 'text-venflo-text-soft border-transparent hover:text-venflo-text'
              }`}
            >
              {tab.label}
              {tab.count != null && (
                <span
                  className={`ml-1.5 font-mono text-[10.5px] tabular-nums ${
                    isActive ? 'text-venflo-blue/60' : 'text-venflo-gray-300'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ───────── Sheet ─────────
   One bordered surface per chapter or stage; rows inside are divided
   by hairlines rather than floated apart as separate cards. */
export function Sheet({ children, className = '' }) {
  return (
    <section className={`bg-white rounded-xl border border-venflo-border overflow-hidden ${className}`}>
      {children}
    </section>
  );
}

/* `tone="solid"` fills the bar with the primary navy instead of the hairline
   tint — used for the pinned shelf, which is a marker laid over the chapter
   sheets rather than a chapter itself. Default rendering is unchanged. */
export function SheetHead({ icon: Icon, title, meta, right, tone = 'default' }) {
  const solid = tone === 'solid';
  return (
    <div
      className={`flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b ${
        solid ? 'border-venflo-blue bg-venflo-blue' : 'border-venflo-border bg-[#FAFBFD]'
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {Icon && (
          <Icon size={14} className={`flex-shrink-0 ${solid ? 'text-white' : 'text-venflo-blue'}`} />
        )}
        <h2 className={`text-[12.5px] font-bold truncate ${solid ? 'text-white' : 'text-venflo-gray-900'}`}>
          {title}
        </h2>
        {meta && (
          <span
            className={`font-mono text-[10.5px] tabular-nums flex-shrink-0 ${
              solid ? 'text-white/60' : 'text-venflo-text-soft'
            }`}
          >
            {meta}
          </span>
        )}
      </div>
      {right}
    </div>
  );
}

/* ───────── The measured plate ─────────
   The figure the engine is enforcing, set large enough to scan down a whole
   chapter. Three states, and the difference between them is the difference
   between a covered rule and one nobody has looked at:

     figure  — the engine enforces this exact number
     checked — the engine enforces the rule, but the number is derived
               (exit count scales with occupant load, so there is no one figure)
     site    — VenFlo does not evaluate it at all

   A manual step must never read as covered, and a covered rule must never
   read as manual. */
export function Gauge({ operator, value, unit, state = 'figure' }) {
  if (state === 'site') {
    return (
      <div className="w-[74px] sm:w-[88px] flex-shrink-0 border-r border-dashed border-venflo-gray-300 px-2 py-3.5 flex flex-col items-center justify-center text-center">
        <span className="font-mono text-[18px] text-venflo-gray-300 leading-none" aria-hidden="true">—</span>
        <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-venflo-text-soft mt-1.5 leading-tight">
          site
          <br />
          check
        </span>
      </div>
    );
  }
  if (state === 'derived') {
    return (
      <div className="w-[74px] sm:w-[88px] flex-shrink-0 border-r border-venflo-border bg-[#FAFBFD] px-2 py-3.5 flex flex-col items-center justify-center text-center">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" className="text-venflo-blue" aria-hidden="true">
          <path d="M12 3l7 3v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z" stroke="currentColor" strokeWidth="1.5" />
          <path d="M9 12l2 2 4-4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-venflo-text-soft mt-1.5 leading-tight">
          checked
        </span>
      </div>
    );
  }
  return (
    <div className="w-[74px] sm:w-[88px] flex-shrink-0 border-r border-venflo-border bg-[#FAFBFD] px-2 py-3.5 flex flex-col items-center justify-center text-center">
      <span className="font-mono text-[15px] sm:text-[16px] font-semibold text-venflo-gray-900 tabular-nums leading-none whitespace-nowrap">
        {operator}
        {value}
      </span>
      <span className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-venflo-text-soft mt-1.5 leading-none">
        {unit}
      </span>
    </div>
  );
}

/* The margin stripe: where an inspector's pen would go. */
export function StatusMargin({ status }) {
  const color = STATUS_COLOR[status] || 'transparent';
  return (
    <span
      aria-hidden="true"
      className="absolute left-0 top-0 bottom-0 w-[3px]"
      style={{ backgroundColor: color }}
    />
  );
}

/* Provenance and obligation are context, not calls to action — a dot
   and a word, so the one filled pill on a row is always the verdict. */
export function DotLabel({ color, children, title }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-venflo-text-soft" title={title}>
      <span className="w-[6px] h-[6px] rounded-full flex-shrink-0" style={{ backgroundColor: color }} />
      {children}
    </span>
  );
}

export function Pill({ tone, children, title }) {
  const tones = {
    pass: 'bg-venflo-green-tint text-venflo-green',
    warn: 'bg-[#FDF3E0] text-[#B87A14]',
    fail: 'bg-venflo-red-tint text-venflo-red',
    neutral: 'bg-venflo-navy-tint text-venflo-blue',
    quiet: 'bg-venflo-bg text-venflo-text-soft border border-venflo-border',
  };
  return (
    <span
      title={title}
      className={`inline-flex items-center text-[10px] font-bold uppercase tracking-[0.08em] px-2 py-[3px] rounded-full whitespace-nowrap ${
        tones[tone] || tones.quiet
      }`}
    >
      {children}
    </span>
  );
}

export function Chevron({ open, size = 13 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="reg-chevron"
      style={{ transform: open ? 'rotate(180deg)' : 'none' }}
    >
      <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* ───────── Empty and loading ───────── */
export function Empty({ title, body, action }) {
  return (
    <div className="bg-white rounded-xl border border-dashed border-venflo-gray-300 px-5 py-12 text-center">
      <p className="text-[14px] font-bold text-venflo-gray-900">{title}</p>
      <p className="text-[12.5px] text-venflo-text-soft mt-2 max-w-[48ch] mx-auto leading-relaxed">{body}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function SheetSkeleton({ rows = 5 }) {
  return (
    <div className="bg-white rounded-xl border border-venflo-border overflow-hidden" aria-hidden="true">
      <div className="h-10 border-b border-venflo-border bg-[#FAFBFD]" />
      <div className="divide-y divide-venflo-border">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="px-4 py-4 space-y-2">
            <div className="h-3 bg-venflo-gray-100 rounded reg-pulse" style={{ width: `${52 + ((i * 13) % 30)}%` }} />
            <div className="h-2.5 bg-venflo-gray-100 rounded reg-pulse w-1/3" />
          </div>
        ))}
      </div>
    </div>
  );
}

/* A legend is reference material — available, not resident. */
export function Disclosure({ summary, children }) {
  return (
    <details className="bg-white rounded-xl border border-venflo-border group">
      <summary className="flex items-center justify-between gap-2 px-4 py-3 cursor-pointer list-none text-[12.5px] font-bold text-venflo-gray-900 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue">
        {summary}
        <span className="text-venflo-text-soft group-open:rotate-180 reg-chevron">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </summary>
      <div className="px-4 pb-4 pt-1 border-t border-venflo-border mt-1">{children}</div>
    </details>
  );
}
