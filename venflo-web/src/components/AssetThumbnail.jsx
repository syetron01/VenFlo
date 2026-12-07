import { resolveArtwork } from '../utils/assetArtwork';
import { getDynamicAssetSpec } from '../features/canvas/dynamicAssets';

function DynamicTableIcon({ kind, color = '#8B5A2B' }) {
  const fill = '#F3E8D9';
  return (
    <svg viewBox="0 0 36 36" width="100%" height="100%" fill="none" aria-hidden="true">
      {kind === 'round' && <>
        <circle cx="18" cy="18" r="12" fill={fill} stroke={color} strokeWidth="2" />
        <circle cx="18" cy="18" r="9" stroke="#D4BCA0" strokeWidth="1" />
      </>}
      {kind === 'oval' && <>
        <ellipse cx="18" cy="18" rx="14" ry="9" fill={fill} stroke={color} strokeWidth="2" />
        <ellipse cx="18" cy="18" rx="11" ry="6.2" stroke="#D4BCA0" strokeWidth="1" />
      </>}
      {kind === 'rect' && <>
        <rect x="4" y="10" width="28" height="16" rx="3" fill={fill} stroke={color} strokeWidth="2" />
        <rect x="7" y="13" width="22" height="10" rx="1.5" stroke="#D4BCA0" strokeWidth="1" />
      </>}
      {kind === 'square' && <>
        <rect x="7" y="7" width="22" height="22" rx="3" fill={fill} stroke={color} strokeWidth="2" />
        <rect x="10" y="10" width="16" height="16" rx="1.5" stroke="#D4BCA0" strokeWidth="1" />
      </>}
    </svg>
  );
}

export default function AssetThumbnail({ asset, className = '', style }) {
  const dynamic = getDynamicAssetSpec(asset);
  const artwork = dynamic ? null : resolveArtwork(asset);
  return (
    <span className={`inline-flex items-center justify-center flex-shrink-0 ${className}`} style={style}>
      {dynamic ? <DynamicTableIcon kind={dynamic.kind} color={asset?.Asset_Color} />
        : artwork ? <img src={artwork.src} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} draggable={false} />
        : <span className="w-3/4 h-3/4 rounded-sm" style={{ backgroundColor: asset?.Asset_Color || '#888888' }} />}
    </span>
  );
}
