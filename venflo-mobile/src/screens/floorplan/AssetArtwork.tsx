import { useMemo } from 'react';
import { Image, Rect, SvgXml } from 'react-native-svg';
import catalog from '../../data/assetArtwork.json';

const byKey = new Map(catalog.map(item => [item.key, item]));
const byName = new Map(catalog.map(item => [item.name.toLowerCase(), item]));

export default function AssetArtwork({ width, height, name, artworkKey, artworkImage, color }: {
  width: number; height: number; name?: string; artworkKey?: string | null;
  artworkImage?: string | null; color: string;
}) {
  const customSvg = useMemo(() => {
    if (!artworkImage?.startsWith('data:image/svg+xml;base64,')) return null;
    try {
      const bytes = atob(artworkImage.split(',')[1]);
      return decodeURIComponent(Array.from(bytes, char => `%${char.charCodeAt(0).toString(16).padStart(2, '0')}`).join(''));
    } catch { return null; }
  }, [artworkImage]);
  const item = artworkKey ? byKey.get(artworkKey) : byName.get((name || '').toLowerCase());
  if (customSvg) {
    return <SvgXml xml={customSvg} width={width} height={height} />;
  }
  if (artworkImage?.startsWith('data:image/png;base64,')) {
    return <Image width={width} height={height} href={{ uri: artworkImage }} preserveAspectRatio="xMidYMid meet" />;
  }
  if (item) return <SvgXml xml={item.svg} width={width} height={height} />;
  return <Rect width={width} height={height} fill={color} fillOpacity={0.12}
    stroke="#536274" strokeWidth={1} rx={2} />;
}
