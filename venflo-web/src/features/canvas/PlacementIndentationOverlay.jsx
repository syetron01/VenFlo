import { memo } from 'react';
import { Group, Line, Rect } from 'react-konva';
import AssetSprite from './AssetSprite';

/**
 * PlacementIndentationOverlay — recessed target slot rendered on the canvas
 * while dragging an asset from the palette, showing the exact snapped/resolved
 * footprint where the asset will land.
 */
function PlacementIndentationOverlay({ placement, scale = 25 }) {
  if (!placement) return null;
  const { x, y, w, h, valid = true, asset } = placement;
  const px = x * scale;
  const py = y * scale;
  const pw = Math.max(4, w * scale);
  const ph = Math.max(4, h * scale);
  const tick = Math.min(8, pw * 0.25, ph * 0.25);
  const accent = valid ? '#3366D7' : '#EF4444';
  const cornerStroke = valid ? '#1A2B6D' : '#DC2626';
  const wellFill = valid ? 'rgba(51, 102, 215, 0.10)' : 'rgba(239, 68, 68, 0.12)';
  const innerShadow = valid ? 'rgba(26, 43, 109, 0.30)' : 'rgba(185, 28, 28, 0.30)';
  const cx = pw / 2;
  const cy = ph / 2;
  const cross = Math.min(5, pw * 0.2, ph * 0.2);

  return (
    <Group name="placement-indentation" x={px} y={py} listening={false}>
      {/* Recessed indentation well */}
      <Rect
        width={pw}
        height={ph}
        fill={wellFill}
        stroke={accent}
        strokeWidth={1.75}
        dash={[6, 4]}
        cornerRadius={4}
        perfectDrawEnabled={false}
      />

      {/* Inner bevel: top/left recessed shadow + bottom/right highlight */}
      {pw > 6 && ph > 6 && (
        <>
          <Line
            points={[1.5, ph - 1.5, 1.5, 1.5, pw - 1.5, 1.5]}
            stroke={innerShadow}
            strokeWidth={2}
            perfectDrawEnabled={false}
          />
          <Line
            points={[1.5, ph - 1.5, pw - 1.5, ph - 1.5, pw - 1.5, 1.5]}
            stroke="rgba(255, 255, 255, 0.72)"
            strokeWidth={1.5}
            perfectDrawEnabled={false}
          />
        </>
      )}

      {/* Ghost asset artwork inside the indented slot */}
      {asset && (
        <Group opacity={valid ? 0.5 : 0.32} listening={false}>
          <AssetSprite asset={asset} width={pw} height={ph} invalid={!valid} showLabel={false} stretchArtwork />
        </Group>
      )}

      {/* Corner L-bracket ticks */}
      <Line points={[0, tick, 0, 0, tick, 0]} stroke={cornerStroke} strokeWidth={2} perfectDrawEnabled={false} />
      <Line points={[pw - tick, 0, pw, 0, pw, tick]} stroke={cornerStroke} strokeWidth={2} perfectDrawEnabled={false} />
      <Line points={[0, ph - tick, 0, ph, tick, ph]} stroke={cornerStroke} strokeWidth={2} perfectDrawEnabled={false} />
      <Line points={[pw - tick, ph, pw, ph, pw, ph - tick]} stroke={cornerStroke} strokeWidth={2} perfectDrawEnabled={false} />

      {/* Center target crosshair */}
      {cross >= 2 && (
        <>
          <Line points={[cx - cross, cy, cx + cross, cy]} stroke={cornerStroke} strokeWidth={1.25} opacity={0.75} perfectDrawEnabled={false} />
          <Line points={[cx, cy - cross, cx, cy + cross]} stroke={cornerStroke} strokeWidth={1.25} opacity={0.75} perfectDrawEnabled={false} />
        </>
      )}
    </Group>
  );
}

export default memo(PlacementIndentationOverlay);
