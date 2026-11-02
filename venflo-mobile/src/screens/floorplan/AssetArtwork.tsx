import { useMemo } from 'react';
import { Platform } from 'react-native';
import { Image, parse, Rect, SvgAst } from 'react-native-svg';
import catalog from '../../data/assetArtwork.json';
import aliases from '../../data/assetArtworkAliases.json';
import { stripSvgFilters } from '../../utils/stripSvgFilters';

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
  const normalizedName = (name || '').trim().replace(/\s+/g, ' ').toLowerCase();
  const alias = (aliases as Record<string, string>)[normalizedName];
  const item = artworkKey ? byKey.get(artworkKey) : byName.get(normalizedName) ?? byKey.get(alias);
  const isPng = artworkImage?.startsWith('data:image/png;base64,');
  const svg = customSvg ?? (isPng ? null : item?.svg);
  const ast = useMemo(() => {
    if (!svg) return null;
    try {
      return parse(svg, Platform.OS === 'android' ? stripSvgFilters : undefined);
    } catch {
      // Malformed uploaded artwork gets the footprint fallback below.
      return null;
    }
  }, [svg]);
  if (ast) return <SvgAst ast={ast} override={{ width, height }} />;
  if (isPng && artworkImage) {
    return <Image width={width} height={height} href={{ uri: artworkImage }} preserveAspectRatio="xMidYMid meet" />;
  }
  return <Rect width={width} height={height} fill={color} fillOpacity={0.12}
    stroke="#536274" strokeWidth={1} rx={2} />;
}
