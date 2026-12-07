import { memo } from 'react';
import { Group } from 'react-konva';
import AssetSprite from './AssetSprite';
import AssetLabel from './AssetLabel';

// Read-only/review views use the same edited footprint and horizontal label
// as the editor. The caller positions the top-left corner in canvas pixels.
function AssetFootprint({ asset, width, height, config = null, rotation = 0, label = '', selected = false,
  muted = false, showLabel = true, children }) {
  return <>
    <Group x={width / 2} y={height / 2} offsetX={width / 2} offsetY={height / 2} rotation={rotation}>
      <AssetSprite asset={asset} width={width} height={height} config={config} selected={selected} muted={muted} showLabel={false} stretchArtwork />
      {children}
    </Group>
    <AssetLabel placement={{ AsstP_X: 0, AsstP_Y: 0, AsstP_Rotation: rotation }}
      size={{ w: width, h: height }} text={label} scale={1} visible={showLabel && Boolean(label)} />
  </>;
}

export default memo(AssetFootprint);
