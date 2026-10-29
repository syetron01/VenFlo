import { memo } from 'react';
import { Group, Rect, Text } from 'react-konva';
import { assetLabelPosition } from './assetTransform';

// A sibling of the rotated footprint, so the name never inherits rotation or
// resize scaling and never contributes to the transformer's bounding box.
function AssetLabel({ ref, placement, size, text, visible = true, scale = 25 }) {
  const width = Math.min(180, Math.max(48, text.length * 5.5 + 12));
  const position = assetLabelPosition({ x: placement.AsstP_X, y: placement.AsstP_Y,
    w: size.w, h: size.h, rotation: placement.AsstP_Rotation }, scale);
  return <Group ref={ref} name="asset-name" {...position} offsetX={width / 2} rotation={0} visible={visible} listening={false}>
    <Rect width={width} height={16} fill="white" opacity={0.92} cornerRadius={3} listening={false} />
    <Text text={text} width={width} height={16} align="center" verticalAlign="middle"
      fontSize={10} fill="#253246" wrap="none" ellipsis listening={false} />
  </Group>;
}

export default memo(AssetLabel);
