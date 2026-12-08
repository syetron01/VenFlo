import { memo, useEffect, useState } from 'react';
import { Group, Image as KonvaImage, Rect, Text } from 'react-konva';
import { loadArtwork, resolveArtwork } from '../../utils/assetArtwork';
import { isDynamicAsset } from './dynamicAssets';
import DynamicAssetSprite from './DynamicAssetSprite';

/** Draw inside the parent's existing rotation/drag group. Units are pixels.
 * The hit area and selected outline always use the physical footprint.
 */
function AssetSprite({ asset, width, height, config = null, selected = false, invalid = false, hovered = false, label = '', showLabel = true, muted = false, stretchArtwork = false }) {
  const dynamic = isDynamicAsset(asset);
  const artwork = dynamic ? null : resolveArtwork(asset);
  const src = artwork?.src;
  const [loaded, setLoaded] = useState(null);
  useEffect(() => {
    let active = true;
    loadArtwork(src).then(image => { if (active) setLoaded({ src, image }); });
    return () => { active = false; };
  }, [src]);
  const img = loaded && loaded.src === src ? loaded.image : null;
  const color = config?.assetColor || asset?.Asset_Color || '#888888';
  const blockFill = config?.insideColor || color + '1F';
  const blockStroke = config?.outlineColor || '#536274';
  const factor = img ? Math.min(width / img.width, height / img.height) : 1;
  const iw = img ? (stretchArtwork ? width : img.width * factor) : 0;
  const ih = img ? (stretchArtwork ? height : img.height * factor) : 0;
  const hasLabel = showLabel && label && width >= 38 && height >= 18;
  return (
    <Group>
      <Rect width={width} height={height} fill="transparent" perfectDrawEnabled={false} />
      {dynamic ? <DynamicAssetSprite asset={asset} width={width} height={height} config={config} muted={muted} />
        : img ? <KonvaImage image={img} x={(width - iw) / 2} y={(height - ih) / 2}
        width={iw} height={ih} opacity={muted ? 0.7 : 1} perfectDrawEnabled={false} listening={false} />
        : <Rect width={width} height={height} fill={blockFill} stroke={blockStroke} strokeWidth={1} cornerRadius={2} perfectDrawEnabled={false} listening={false} />}
      {hovered && !selected && !invalid && <Rect width={width} height={height} stroke="#3366D7" strokeWidth={1.5} opacity={0.75} perfectDrawEnabled={false} listening={false} />}
      {selected && !invalid && <Rect width={width} height={height} stroke="#1A2B6D" strokeWidth={2}
        dash={[4, 2]} perfectDrawEnabled={false} listening={false} />}
      {invalid && <Rect width={width} height={height} fill="rgba(211,59,59,0.12)" stroke="#D33B3B" strokeWidth={2}
        dash={[4, 2]} perfectDrawEnabled={false} listening={false} />}
      {hasLabel && <Group y={height + 2} listening={false}>
        <Rect width={width} height={12} fill="white" opacity={0.9} cornerRadius={2} perfectDrawEnabled={false} />
        <Text text={label} fontSize={9} fill="#253246" width={width} height={12}
          align="center" verticalAlign="middle" wrap="none" ellipsis />
      </Group>}
    </Group>
  );
}

export default memo(AssetSprite);
