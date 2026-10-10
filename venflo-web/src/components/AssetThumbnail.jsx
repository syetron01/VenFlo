import { resolveArtwork } from '../utils/assetArtwork';

export default function AssetThumbnail({ asset, className = '', style }) {
  const artwork = resolveArtwork(asset);
  return (
    <span className={`inline-flex items-center justify-center flex-shrink-0 ${className}`} style={style}>
      {artwork ? <img src={artwork.src} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} draggable={false} />
        : <span className="w-3/4 h-3/4 rounded-sm" style={{ backgroundColor: asset?.Asset_Color || '#888888' }} />}
    </span>
  );
}
