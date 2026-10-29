import type { XmlAST } from 'react-native-svg';

/**
 * Android's SVG filter renderer in the installed APK dereferences a null
 * background bitmap for nested artwork SVGs. Remove effects before React
 * elements/native views are created; keep geometry, gradients and clip paths.
 */
export function stripSvgFilters(node: XmlAST): XmlAST {
  delete node.props.filter;
  const style = node.props.style;
  if (style && typeof style === 'object') delete style.filter;
  if (node.style) delete node.style.filter;

  node.children = node.children.filter((child) => typeof child === 'string' || child.tag.toLowerCase() !== 'filter');
  for (const child of node.children) {
    if (typeof child !== 'string') stripSvgFilters(child);
  }
  return node;
}
