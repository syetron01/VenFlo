// Shared capture-screen pieces. Extracted from UploadVenue so the guided flow
// components share one tap surface, one image loader and one set of controls
// instead of drifting apart.

import { useEffect, useState } from 'react';
import { apiObjectUrl } from '../../api/client';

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

export function PhotoCanvas({ src, points, onTap, max, shape, tone = 'accent', onLoad, children }) {
  const stroke = tone === 'green' ? 'var(--color-venflo-green)' : 'var(--color-venflo-accent)';
  const fill = tone === 'green' ? 'rgba(30,142,90,0.18)' : 'rgba(224,168,46,0.18)';

  return (
    <div className="relative rounded-[--radius-md] overflow-hidden border border-venflo-border bg-venflo-gray-100">
      <div className="relative mx-auto w-fit max-w-full cursor-crosshair" onClick={onTap}>
        <img src={src || undefined} alt="" className="block max-w-full max-h-[26rem] select-none"
          draggable={false} onLoad={onLoad} />
        <svg className="absolute inset-0 w-full h-full pointer-events-none"
          viewBox="0 0 1 1" preserveAspectRatio="none">
          {shape === 'polygon' && points.length >= 2 && (
            <polygon points={points.map((p) => `${p.x},${p.y}`).join(' ')}
              fill={fill} stroke={stroke} strokeWidth="0.004"
              vectorEffect="non-scaling-stroke" />
          )}
          {shape === 'line' && points.length === 2 && (
            <line x1={points[0].x} y1={points[0].y} x2={points[1].x} y2={points[1].y}
              stroke={stroke} strokeWidth="0.006" vectorEffect="non-scaling-stroke" />
          )}
        </svg>
        {points.map((p, i) => (
          <span key={i} style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
            className="absolute w-3.5 h-3.5 -ml-[7px] -mt-[7px] rounded-full ring-2 ring-white pointer-events-none"
            data-tone={tone}>
            <span className="block w-full h-full rounded-full"
              style={{ background: stroke }} />
          </span>
        ))}
      </div>
      <div className="flex items-center gap-3 px-3 py-2 bg-white border-t border-venflo-border">
        <span className="font-mono text-[11px] tracking-wider text-venflo-gray-500">
          {points.length}/{max}
        </span>
        {children}
      </div>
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

export function Btn({ variant = 'primary', className = '', ...props }) {
  const styles = {
    primary: 'bg-venflo-blue text-white hover:bg-venflo-blue-light',
    accent: 'bg-venflo-accent text-venflo-blue hover:brightness-95',
    ghost: 'border border-venflo-border text-venflo-gray-700 hover:bg-venflo-gray-50 bg-white',
  }[variant];
  return (
    <button
      className={`px-4 py-2 rounded-[--radius-sm] text-[13px] font-semibold
        motion-safe:transition disabled:opacity-40 disabled:cursor-not-allowed
        focus-visible:outline-2 focus-visible:outline-offset-2
        focus-visible:outline-venflo-accent ${styles} ${className}`}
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
    <div className={`rounded-[--radius-sm] border px-3.5 py-3 ${tones}`}>
      {title && <p className="text-[13px] font-semibold">{title}</p>}
      {children && <div className="text-[12.5px] leading-relaxed mt-0.5">{children}</div>}
    </div>
  );
}
