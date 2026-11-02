// Konva drag bounds receive absolute positions; openings live in venue pixels.
export function openingDragBound(position, parentTransform, wall, anchor) {
  const local = parentTransform.copy().invert().point(position);
  const horizontal = wall === 'top' || wall === 'bottom';
  return parentTransform.point(horizontal ? { x: local.x, y: anchor.y } : { x: anchor.x, y: local.y });
}
