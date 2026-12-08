// Shared capture-screen pieces. Extracted from UploadVenue so the guided flow
// components share one tap surface, one image loader and one set of controls
// instead of drifting apart.

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiObjectUrl } from '../../api/client';

/**
 * Measures a stage and returns the largest box, of the image's aspect, that
 * fits inside it. Used so an image and any point/outline overlay always share
 * exactly the visible picture area — never the empty letterbox around it.
 */
export function useContainBox(natural) {
  const stageRef = useRef(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const measure = useCallback(() => {
    const el = stageRef.current;
    if (!el) return;
    const cw = el.clientWidth || 0;
    const ch = el.clientHeight || 0;
    const { width: nw, height: nh } = natural.current || {};
    if (!nw || !nh || !cw) return;
    const scale = ch > 0 ? Math.min(cw / nw, ch / nh) : cw / nw;
    setBox({ w: Math.round(nw * scale), h: Math.round(nh * scale) });
  }, [natural]);
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);
  return [stageRef, box, measure];
}

/**
 * Capture photos are ownership-checked server-side, and the browser will not
 * attach the Authorization header to <img src>. So the bytes come through
 * fetch and reach the element as a blob: URL, revoked when the source
 * changes or the screen unmounts.
 */
export function useMediaUrl(url) {
  const [media, setMedia] = useState(null);
  useEffect(() => {
    if (!url) return undefined;
    let revoked = false;
    let current = null;
    apiObjectUrl(url)
      .then((next) => {
        if (revoked) { URL.revokeObjectURL(next); return; }
        current = next;
        setMedia({ url, objectUrl: next });
      })
      .catch(() => { if (!revoked) setMedia(null); });
    return () => {
      revoked = true;
      if (current) URL.revokeObjectURL(current);
    };
  }, [url]);
  return media && media.url === url ? media.objectUrl : null;
}

export function CaptureImg({ url, ...rest }) {
  const src = useMediaUrl(url);
  if (!src) return <div className="h-full w-full bg-venflo-gray-100" />;
  return <img src={src} alt="" {...rest} />;
}

/**
 * A reference the AI found, drawn over its photo.
 *
 * A detected object arrives as a traced outline; an estimated one arrives as
 * the two ends of the length being judged. Two points is a measurement line,
 * not a shape, so it is drawn as one with its endpoints marked — an endpoint
 * placed a little off is a scale error across the whole venue, so it is the
 * thing the planner most needs to see.
 */
export function Overlay({ polygon, width, height }) {
  if (!polygon?.length || !width || !height) return null;
  const unit = Math.max(width, height);
  return (
    <svg className="absolute inset-0 w-full h-full pointer-events-none"
      viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
      {polygon.length === 2 ? (
        <>
          <line x1={polygon[0][0]} y1={polygon[0][1]}
            x2={polygon[1][0]} y2={polygon[1][1]}
            stroke="#E0A82E" strokeWidth={unit * 0.008} />
          {polygon.map(([cx, cy], i) => (
            <circle key={i} cx={cx} cy={cy} r={unit * 0.014} fill="#E0A82E" />
          ))}
        </>
      ) : (
        <polygon points={polygon.map((p) => p.join(',')).join(' ')}
          fill="rgba(224,168,46,0.25)" stroke="#E0A82E" strokeWidth={unit * 0.005} />
      )}
    </svg>
  );
}

// ---------------------------------------------------------------------------
// One tap surface, used by both manual paths. The gesture is the same whether
// the planner is measuring a door or outlining a wall, so it is one component
// with one set of affordances rather than two that drift apart.
// ---------------------------------------------------------------------------

export function PhotoCanvas({ src, points, onTap, onDragPoint, max, shape, tone = 'accent', onLoad, children, fill = false }) {
  const stroke = tone === 'green' ? 'var(--color-venflo-green)' : 'var(--color-venflo-accent)';
  const fillColor = tone === 'green' ? 'rgba(30,142,90,0.18)' : 'rgba(224,168,46,0.18)';
  const natural = useRef({ width: 0, height: 0 });
  const surfaceRef = useRef(null);
  const draggingIdx = useRef(null);
  const [stageRef, box, measure] = useContainBox(natural);

  const relativePoint = (clientX, clientY) => {
    const el = surfaceRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
    };
  };

  return (
    <div className={`flex flex-col overflow-hidden rounded-md bg-venflo-gray-100 ${fill ? 'h-full min-h-0' : ''}`}>
      <div ref={stageRef}
        className={`relative flex items-center justify-center overflow-hidden ${fill ? 'min-h-[45vh] flex-1 lg:min-h-0' : 'w-full'}`}>
        <div ref={surfaceRef} className="relative cursor-crosshair"
          style={box.w ? { width: box.w, height: box.h } : undefined}
          onClick={onTap}>
          <img src={src || undefined} alt="" className="block h-full w-full select-none object-contain"
            draggable={false}
            onLoad={(event) => {
              natural.current = {
                width: event.currentTarget.naturalWidth,
                height: event.currentTarget.naturalHeight,
              };
              measure();
              onLoad?.(event);
            }} />
          <svg className="absolute inset-0 w-full h-full pointer-events-none"
            viewBox="0 0 1 1" preserveAspectRatio="none">
            {shape === 'polygon' && points.length >= 2 && (
              <polygon points={points.map((p) => `${p.x},${p.y}`).join(' ')}
                fill={fillColor} stroke={stroke} strokeWidth="0.004"
                vectorEffect="non-scaling-stroke" />
            )}
            {shape === 'line' && points.length === 2 && (
              <line x1={points[0].x} y1={points[0].y} x2={points[1].x} y2={points[1].y}
                stroke={stroke} strokeWidth="0.006" vectorEffect="non-scaling-stroke" />
            )}
          </svg>
          {points.map((p, i) => (
            <span key={i} style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
              className={`absolute rounded-full ring-2 ring-white ${
                onDragPoint
                  ? 'h-4 w-4 -ml-2 -mt-2 cursor-grab active:cursor-grabbing touch-none'
                  : 'pointer-events-none h-3.5 w-3.5 -ml-[7px] -mt-[7px]'
              }`}
              data-tone={tone}
              onClick={onDragPoint ? (e) => e.stopPropagation() : undefined}
              onPointerDown={onDragPoint ? (e) => {
                e.stopPropagation();
                draggingIdx.current = i;
                e.currentTarget.setPointerCapture?.(e.pointerId);
              } : undefined}
              onPointerMove={onDragPoint ? (e) => {
                if (draggingIdx.current !== i) return;
                const pt = relativePoint(e.clientX, e.clientY);
                if (pt) onDragPoint(i, pt);
              } : undefined}
              onPointerUp={onDragPoint ? (e) => {
                if (draggingIdx.current === i) {
                  draggingIdx.current = null;
                  e.currentTarget.releasePointerCapture?.(e.pointerId);
                }
              } : undefined}>
              <span className="block w-full h-full rounded-full"
                style={{ background: stroke }} />
            </span>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-3 px-3 py-2 bg-white">
        <span className="font-mono text-[11px] tracking-wider text-venflo-gray-500">
          {points.length}/{max}
        </span>
        {children}
      </div>
    </div>
  );
}

/**
 * The four walls as one segmented pill control. Each segment carries its
 * saved/add-photo state, replacing the separate wall list.
 */
export function SegmentedWalls({ walls, photos = {}, active, busy, onPick, className = '' }) {
  return (
    <div role="group" aria-label="Wall photos"
      className={`flex w-full items-center gap-1 rounded-full bg-venflo-navy-tint p-1 ${className}`}>
      {walls.map(({ key, label }) => {
        const photo = photos[key];
        const needsRetake = photo?.quality?.usable === false;
        const status = needsRetake ? 'Retake advised' : photo ? 'Saved' : 'Add photo';
        const selected = key === active;
        return (
          <button key={key} type="button" onClick={() => onPick(key)} disabled={!!busy}
            aria-pressed={selected} aria-label={`${label}, ${status.toLowerCase()}`}
            className={`flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full px-2 py-2 text-[12px] font-bold
              motion-safe:transition vf-lift focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue
              disabled:cursor-not-allowed ${selected ? 'bg-white text-venflo-blue shadow-sm' : 'text-venflo-gray-500 hover:text-venflo-blue'}`}>
            <span aria-hidden className={`size-2 shrink-0 rounded-full ${photo ? 'bg-venflo-green' : 'border border-venflo-gray-300 bg-white'}`} />
            <span className="truncate">{label}</span>
          </button>
        );
      })}
    </div>
  );
}

// --- small shared pieces ---------------------------------------------------

export function Eyebrow({ children }) {
  return (
    <p className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-venflo-gray-500">
      {children}
    </p>
  );
}

export function Btn({ variant = 'primary', pill = false, className = '', ...props }) {
  const styles = {
    primary: 'bg-venflo-blue text-white hover:bg-venflo-blue-light',
    secondary: 'border border-venflo-border bg-white text-venflo-blue hover:bg-venflo-navy-tint',
    accent: 'bg-venflo-accent text-venflo-blue hover:brightness-95',
    ghost: 'border border-venflo-border text-venflo-gray-700 hover:bg-venflo-gray-50 bg-white',
  }[variant];
  return (
    <button
      className={`${pill ? 'rounded-full' : 'rounded-md'} px-4 py-2 text-[13px] font-semibold
        motion-safe:transition disabled:opacity-40 disabled:cursor-not-allowed
        focus-visible:outline-2 focus-visible:outline-offset-2
        focus-visible:outline-venflo-accent vf-lift ${styles} ${className}`}
      {...props} />
  );
}

/**
 * A wide, white card with a thin border, very rounded corners and the shared
 * soft navy-tinted shadow used across the redesigned capture pages.
 */
export function Card({ className = '', as: Tag = 'div', ...props }) {
  return (
    <Tag
      className={`rounded-md bg-white vf-card-shadow ${className}`}
      {...props} />
  );
}

/**
 * The shared capture header pill: navy fill + white text when active,
 * white + thin border + navy text otherwise. Used for the source switch and
 * for primary/secondary actions on the redesigned pages.
 */
export function Pill({ active = false, variant, className = '', ...props }) {
  const solid = active || variant === 'primary';
  const styles = solid
    ? 'bg-venflo-blue text-white hover:bg-venflo-blue-light'
    : 'border border-venflo-border bg-white text-venflo-blue hover:bg-venflo-navy-tint';
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5
        text-[13.5px] font-semibold motion-safe:transition vf-lift
        disabled:cursor-not-allowed disabled:opacity-40
        focus-visible:outline-2 focus-visible:outline-offset-2
        focus-visible:outline-venflo-blue ${styles} ${className}`}
      {...props} />
  );
}

export function Notice({ tone = 'amber', title, children }) {
  const tones = {
    amber: 'bg-venflo-accent-light border-venflo-accent/40 text-[#7A5410]',
    red: 'bg-venflo-red-tint border-venflo-red/30 text-venflo-red',
    green: 'bg-venflo-green-tint border-venflo-green/30 text-venflo-green',
  }[tone];
  return (
    <div className={`rounded-md border px-3.5 py-3 ${tones}`}>
      {title && <p className="text-[13px] font-semibold">{title}</p>}
      {children && <div className="text-[12.5px] leading-relaxed mt-0.5">{children}</div>}
    </div>
  );
}
