import { useMemo } from 'react';
import { Platform } from 'react-native';
import { Circle, Ellipse, G, Image, parse, Rect, SvgAst } from 'react-native-svg';
import catalog from '../../data/assetArtwork.json';
import aliases from '../../data/assetArtworkAliases.json';
import { stripSvgFilters } from '../../utils/stripSvgFilters';
import { computeDynamicLayout, getDynamicAssetSpec, normalizeDynamicConfig, type DynamicAssetConfig } from './dynamicAssets';

const byKey = new Map(catalog.map(item => [item.key, item]));
const byName = new Map(catalog.map(item => [item.name.toLowerCase(), item]));

export default function AssetArtwork({ width, height, name, artworkKey, artworkImage, color, config }: {
  width: number; height: number; name?: string; artworkKey?: string | null;
  artworkImage?: string | null; color: string; config?: DynamicAssetConfig | null;
}) {
  const dynSpec = getDynamicAssetSpec(artworkKey);
  const dynLayout = useMemo(() => {
    if (!dynSpec) return null;
    const normalized = normalizeDynamicConfig(artworkKey, config);
    return computeDynamicLayout(dynSpec.kind, width, height, normalized || {});
  }, [dynSpec, artworkKey, width, height, config]);

  if (dynLayout) {
    const { table, chairs } = dynLayout;
    const strokeW = Math.max(0.8, Math.min(width, height) * 0.015);
    const innerInset = Math.max(2, Math.min(table.w, table.h) * 0.07);
    const isRound = table.kind === 'round' || table.kind === 'oval';
    const rx = Math.max(1, table.rx - innerInset);
    const ry = Math.max(1, table.ry - innerInset);
    return (
      <G>
        {chairs.map((c, idx) => {
          const backH = Math.max(1.5, c.h * 0.28);
          return (
            <G key={idx} transform={`translate(${c.x} ${c.y}) rotate(${c.rotation})`}>
              <Rect
                x={-c.w / 2}
                y={-c.h / 2}
                width={c.w}
                height={c.h}
                rx={Math.max(1, c.w * 0.22)}
                fill="#FFFFFF"
                stroke="#3B4859"
                strokeWidth={Math.max(0.7, strokeW * 0.75)}
              />
              <Rect
                x={-c.w / 2 + 0.5}
                y={c.h / 2 - backH}
                width={Math.max(1, c.w - 1)}
                height={backH}
                rx={Math.max(0.6, backH * 0.45)}
                fill="#5A6B7C"
              />
            </G>
          );
        })}
        {isRound ? (
          <>
            <Ellipse
              cx={table.cx}
              cy={table.cy}
              rx={table.rx}
              ry={table.ry}
              fill="#EFE4D6"
              stroke="#7A4F2B"
              strokeWidth={strokeW}
            />
            <Ellipse
              cx={table.cx}
              cy={table.cy}
              rx={rx}
              ry={ry}
              fill="none"
              stroke="#C9A882"
              strokeWidth={Math.max(0.6, strokeW * 0.55)}
            />
          </>
        ) : (
          <>
            <Rect
              x={table.x}
              y={table.y}
              width={table.w}
              height={table.h}
              rx={Math.max(2, Math.min(table.w, table.h) * 0.06)}
              fill="#EFE4D6"
              stroke="#7A4F2B"
              strokeWidth={strokeW}
            />
            <Rect
              x={table.x + innerInset}
              y={table.y + innerInset}
              width={Math.max(1, table.w - innerInset * 2)}
              height={Math.max(1, table.h - innerInset * 2)}
              rx={Math.max(1, Math.min(table.w, table.h) * 0.03)}
              fill="none"
              stroke="#C9A882"
              strokeWidth={Math.max(0.6, strokeW * 0.55)}
            />
          </>
        )}
      </G>
    );
  }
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
