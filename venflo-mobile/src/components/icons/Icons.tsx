/**
 * VenFlo icon set — 1:1 port of venflo-web's inline SVGs (Icons.jsx plus the
 * layout rail, canvas toolbar, and assistant glyphs) to react-native-svg.
 * Path data is copied verbatim; `currentColor` becomes the `color` prop.
 */
import { Image, type ImageStyle, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Path, Polygon, Rect } from 'react-native-svg';

const brandLogoAsset = require('../../../assets/logo.png');

export interface IconProps {
  size?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
}

const DEFAULT_COLOR = '#1B1D29';

/* ------------------------------------------------------------------ */
/* Brand + shield family                                               */
/* ------------------------------------------------------------------ */

export function BrandLogo({ size = 24, style }: IconProps) {
  return (
    <Image
      source={brandLogoAsset}
      resizeMode="contain"
      accessibilityElementsHidden
      style={[{ width: size, height: size }, style as StyleProp<ImageStyle>]}
    />
  );
}

export function IconShieldCheck({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M12 2L3 7v6c0 5 4 8.5 9 9 5-.5 9-4 9-9V7l-9-5z" stroke={color} strokeWidth={1.6} />
      <Path d="M9 12l2 2 4-4" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconShield({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M12 3l7 3v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z" stroke={color} strokeWidth={1.6} />
    </Svg>
  );
}

/* ------------------------------------------------------------------ */
/* Core set (venflo-web/src/components/icons/Icons.jsx)                */
/* ------------------------------------------------------------------ */

export function IconGrid({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Rect x={4} y={4} width={16} height={16} rx={2} stroke={color} strokeWidth={1.6} />
      <Path d="M8 9h8M8 13h8M8 17h5" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
    </Svg>
  );
}

export function IconDocument({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M4 6h16M4 12h16M4 18h16" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
    </Svg>
  );
}

export function IconBell({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path
        d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9"
        stroke={color}
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path d="M13.7 21a2 2 0 01-3.4 0" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
    </Svg>
  );
}

export function IconBox({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Rect x={3} y={4} width={18} height={14} rx={2} stroke={color} strokeWidth={1.6} />
      <Path d="M3 9h18" stroke={color} strokeWidth={1.6} />
    </Svg>
  );
}

export function IconCamera({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path
        d="M4 7.5h3l1.4-2h7.2L17 7.5h3A1.5 1.5 0 0121.5 9v9A1.5 1.5 0 0120 19.5H4A1.5 1.5 0 012.5 18V9A1.5 1.5 0 014 7.5z"
        stroke={color}
        strokeWidth={1.6}
        strokeLinejoin="round"
      />
      <Circle cx={12} cy={13} r={3.5} stroke={color} strokeWidth={1.6} />
      <Circle cx={18.5} cy={10} r={0.8} fill={color} />
    </Svg>
  );
}

export function IconChart({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Circle cx={12} cy={12} r={8} stroke={color} strokeWidth={1.6} />
      <Path d="M12 12l4-3" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
    </Svg>
  );
}

export function IconPlay({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Polygon points="6,4 20,12 6,20" fill={color} />
    </Svg>
  );
}

export function IconPause({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Rect x={6} y={5} width={4} height={14} rx={1} fill={color} />
      <Rect x={14} y={5} width={4} height={14} rx={1} fill={color} />
    </Svg>
  );
}

export function IconStop({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Rect x={6} y={6} width={12} height={12} rx={1.5} fill={color} />
    </Svg>
  );
}

export function IconSettings({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Circle cx={12} cy={12} r={3} stroke={color} strokeWidth={1.6} />
      <Path
        d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 01-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"
        stroke={color}
        strokeWidth={1.6}
      />
    </Svg>
  );
}

export function IconSearch({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Circle cx={11} cy={11} r={7} stroke={color} strokeWidth={1.6} />
      <Path d="M16.5 16.5L21 21" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
    </Svg>
  );
}

export function IconUser({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Circle cx={12} cy={8} r={4} stroke={color} strokeWidth={1.6} />
      <Path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
    </Svg>
  );
}

export function IconPlus({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M12 5v14M5 12h14" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

export function IconChevronDown({ size = 10, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size / 2} viewBox="0 0 10 6" fill="none" style={style}>
      <Path d="M1 1l4 4 4-4" stroke={color} strokeWidth={1.4} />
    </Svg>
  );
}

export function IconChevronRight({ size = 14, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M9 5l7 7-7 7" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconChevronUp({ size = 14, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M5 15l7-7 7 7" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconArrowRight({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M5 12h14M13 6l6 6-6 6" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconArrowLeft({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M19 12H5M11 18l-6-6 6-6" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconWarning({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M12 3l9 16H3l9-16z" stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
      <Path d="M12 10v4" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
      <Circle cx={12} cy={17} r={0.8} fill={color} />
    </Svg>
  );
}

export function IconCheck({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Circle cx={12} cy={12} r={10} stroke={color} strokeWidth={1.4} />
      <Path d="M8 12l3 3 5-5" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconX({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M18 6L6 18M6 6l12 12" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
    </Svg>
  );
}

export function IconFilter({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M4 5h16M7 12h10M10 19h4" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

export function IconExport({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M12 3v12M8 8l4-5 4 5" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M4 16v3a2 2 0 002 2h12a2 2 0 002-2v-3" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
    </Svg>
  );
}

export function IconThunder({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
    </Svg>
  );
}

export function IconMenu({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M4 6h16M4 12h16M4 18h16" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

/** Vertical three-dot "additional options" glyph. */
export function IconDots({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Circle cx={12} cy={5} r={1.7} fill={color} />
      <Circle cx={12} cy={12} r={1.7} fill={color} />
      <Circle cx={12} cy={19} r={1.7} fill={color} />
    </Svg>
  );
}

export function IconCompass({ size = 24, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Circle cx={12} cy={12} r={10} stroke={color} strokeWidth={1.6} />
      <Path d="M16.5 7.5l-6.5 2.5-2.5 6.5 6.5-2.5 2.5-6.5z" stroke={color} strokeWidth={1.3} strokeLinejoin="round" />
      <Path d="M12 2v2M12 20v2M2 12h2M20 12h2" stroke={color} strokeWidth={1.2} strokeLinecap="round" />
    </Svg>
  );
}

export function IconInfo({ size = 17, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Circle cx={12} cy={12} r={10} stroke={color} strokeWidth={1.5} />
      <Path d="M12 11v5" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
      <Circle cx={12} cy={7.5} r={0.8} fill={color} />
    </Svg>
  );
}

export function IconLock({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Rect x={5} y={10} width={14} height={11} rx={2} stroke={color} strokeWidth={1.6} />
      <Path d="M8 10V7a4 4 0 018 0v3" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
    </Svg>
  );
}

export function IconUnlock({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Rect x={5} y={10} width={14} height={11} rx={2} stroke={color} strokeWidth={1.6} />
      <Path d="M8 10V7a4 4 0 017.5-2" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
    </Svg>
  );
}

export function IconMonitor({ size = 17, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Rect x={2} y={3} width={20} height={13} rx={2} stroke={color} strokeWidth={1.6} />
      <Path d="M8 21h8" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
      <Path d="M12 16v5" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
    </Svg>
  );
}

export function IconSmartphone({ size = 17, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Rect x={5} y={2} width={14} height={20} rx={3} stroke={color} strokeWidth={1.6} />
      <Path d="M11 18h2" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
    </Svg>
  );
}

export function IconUpload({ size = 13, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M12 16V4" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
      <Path d="M8 8l4-4 4 4" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M4 18v2a2 2 0 002 2h12a2 2 0 002-2v-2" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
    </Svg>
  );
}

export function IconBuilding({ size = 18, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Rect x={4} y={2} width={16} height={20} rx={2} stroke={color} strokeWidth={1.6} />
      <Path
        d="M9 6h2M13 6h2M9 10h2M13 10h2M9 14h2M13 14h2M9 18h6"
        stroke={color}
        strokeWidth={1.3}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function IconDoor({ size = 18, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M4 3h16v18H4z" stroke={color} strokeWidth={1.4} />
      <Path d="M16 3v18" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
      <Path d="M4 12h4" stroke={color} strokeWidth={1.4} />
      <Path d="M2 12h1" stroke={color} strokeWidth={1.4} />
    </Svg>
  );
}

export function IconFireExtinguisher({ size = 18, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Rect x={7} y={5} width={10} height={16} rx={2} stroke={color} strokeWidth={1.5} />
      <Rect x={9} y={1} width={6} height={4} rx={1} stroke={color} strokeWidth={1.3} />
      <Path d="M9 9h6M9 13h4" stroke={color} strokeWidth={1.3} strokeLinecap="round" />
    </Svg>
  );
}

export function IconDownload({ size = 14, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M12 3v12" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
      <Path d="M8 11l4 4 4-4" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M4 18v2a2 2 0 002 2h12a2 2 0 002-2v-2" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
    </Svg>
  );
}

export function IconAward({ size = 14, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Circle cx={12} cy={10} r={6} stroke={color} strokeWidth={1.6} />
      <Path d="M9 14l-3 8 6-3 6 3-3-8" stroke={color} strokeWidth={1.4} strokeLinejoin="round" />
    </Svg>
  );
}

export function IconTrash({ size = 13, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M4 6h16" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
      <Path d="M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2" stroke={color} strokeWidth={1.4} />
      <Path d="M9 10v8M15 10v8" stroke={color} strokeWidth={1.4} strokeLinecap="round" />
    </Svg>
  );
}

export function IconAlertCircle({ size = 13, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Circle cx={12} cy={12} r={10} stroke={color} strokeWidth={1.5} />
      <Path d="M12 7v5" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
      <Circle cx={12} cy={16} r={0.8} fill={color} />
    </Svg>
  );
}

export function IconEye({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M2 12s4-8 10-8 10 8 10 8-4 8-10 8-10-8-10-8z" stroke={color} strokeWidth={1.6} />
      <Circle cx={12} cy={12} r={3} stroke={color} strokeWidth={1.6} />
    </Svg>
  );
}

/* ------------------------------------------------------------------ */
/* Layout rail (venflo-web/src/layouts/PlannerLayout.jsx)              */
/* ------------------------------------------------------------------ */

export function IconProjects({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path
        d="M3 7.5A2.5 2.5 0 015.5 5h3.2c.7 0 1.35.28 1.83.77L12 7.2h6.5A2.5 2.5 0 0121 9.7v7.8a2.5 2.5 0 01-2.5 2.5h-13A2.5 2.5 0 013 17.5v-10z"
        stroke={color}
        strokeWidth={1.7}
        strokeLinejoin="round"
      />
      <Path d="M3 10h18" stroke={color} strokeWidth={1.7} />
    </Svg>
  );
}

export function IconBook({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path
        d="M4 5.5A1.5 1.5 0 015.5 4H10a2 2 0 012 2v14a2 2 0 00-2-2H4V5.5z"
        stroke={color}
        strokeWidth={1.7}
        strokeLinejoin="round"
      />
      <Path
        d="M20 5.5A1.5 1.5 0 0018.5 4H14a2 2 0 00-2 2v14a2 2 0 012-2h6V5.5z"
        stroke={color}
        strokeWidth={1.7}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function IconLayout({ size = 20, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Rect x={3} y={4} width={18} height={14} rx={2} stroke={color} strokeWidth={1.6} />
      <Path d="M3 9h18" stroke={color} strokeWidth={1.6} />
    </Svg>
  );
}

export function IconCompliance({ size = 20, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M12 3l7 3v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z" stroke={color} strokeWidth={1.6} />
    </Svg>
  );
}

export function IconAnalytics({ size = 20, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Circle cx={12} cy={12} r={8} stroke={color} strokeWidth={1.6} />
      <Path d="M12 12l4-3" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
    </Svg>
  );
}

export function IconSim({ size = 20, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Polygon points="6,4 20,12 6,20" fill={color} />
    </Svg>
  );
}

export function IconFlame({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path
        d="M12 2c1 3-1 4-1 6a3 3 0 006 0c1.5 2 2 4.5 2 6.5A7.5 7.5 0 0112 22a7.5 7.5 0 01-7-9.5C5.5 9 8 7 8 4.5 9 6 9.5 7 9.5 7 10 5 11 3 12 2z"
        stroke={color}
        strokeWidth={1.6}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function IconClipboard({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Rect x={6} y={3} width={12} height={18} rx={2} stroke={color} strokeWidth={1.6} />
      <Path d="M9 3V2h6v1" stroke={color} strokeWidth={1.4} strokeLinecap="round" />
      <Path d="M9 9h6M9 13h6M9 17h3" stroke={color} strokeWidth={1.4} strokeLinecap="round" />
    </Svg>
  );
}

export function IconUserProfile({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Circle cx={12} cy={8} r={3.5} stroke={color} strokeWidth={1.6} />
      <Path d="M5 20c1.2-3.5 4-5.5 7-5.5s5.8 2 7 5.5" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
    </Svg>
  );
}

export function IconSliders({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M4 6h10M4 12h16M4 18h7" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
      <Circle cx={16} cy={6} r={2} stroke={color} strokeWidth={1.4} />
      <Circle cx={9} cy={18} r={2} stroke={color} strokeWidth={1.4} />
    </Svg>
  );
}

export function IconCpu({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Rect x={7} y={7} width={10} height={10} rx={1.5} stroke={color} strokeWidth={1.6} />
      <Path
        d="M12 3v3M12 18v3M3 12h3M18 12h3M5.5 5.5l2 2M16.5 16.5l2 2M5.5 18.5l2-2M16.5 7.5l2-2"
        stroke={color}
        strokeWidth={1.4}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function IconHome({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M4 10.5L12 4l8 6.5" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M6 9.5V20h12V9.5" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M10 20v-5h4v5" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconGear({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Circle cx={12} cy={12} r={7.1} stroke={color} strokeWidth={1.5} />
      <Circle cx={12} cy={12} r={2.6} stroke={color} strokeWidth={1.5} />
      <Path
        d="M18.2 12h2.4M3.4 12h2.4M12 18.2v2.4M12 3.4v2.4M16.4 16.4l1.7 1.7M5.9 5.9l1.7 1.7M16.4 7.6l1.7-1.7M5.9 18.1l1.7-1.7"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function IconShare({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Rect x={3} y={3} width={7} height={7} rx={1.5} stroke={color} strokeWidth={1.6} />
      <Rect x={14} y={3} width={7} height={7} rx={1.5} stroke={color} strokeWidth={1.6} />
      <Rect x={3} y={14} width={7} height={7} rx={1.5} stroke={color} strokeWidth={1.6} />
      <Path d="M14 14h3v3h-3zM19 19h2M17 21h-3" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
    </Svg>
  );
}

/* ------------------------------------------------------------------ */
/* Canvas toolbar (venflo-web/src/features/canvas/LayoutEditor.jsx)    */
/* ------------------------------------------------------------------ */

export function IconUndo({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path
        d="M9 7L4 12l5 5M4 12h11a5 5 0 010 10h-1"
        stroke={color}
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function IconRedo({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path
        d="M15 7l5 5-5 5M20 12H9a5 5 0 000 10h1"
        stroke={color}
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function IconZoomOut({ size = 14, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Circle cx={11} cy={11} r={7} stroke={color} strokeWidth={1.6} />
      <Path d="M21 21l-4.3-4.3M8 11h6" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
    </Svg>
  );
}

export function IconZoomIn({ size = 14, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Circle cx={11} cy={11} r={7} stroke={color} strokeWidth={1.6} />
      <Path d="M21 21l-4.3-4.3M11 8v6M8 11h6" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
    </Svg>
  );
}

export function IconFit({ size = 14, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path
        d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"
        stroke={color}
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function IconPan({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path
        d="M12 3v18M3 12h18M6 6l-3 3 3 3M18 6l3 3-3 3M6 18l-3-3 3-3M18 18l3-3-3-3"
        stroke={color}
        strokeWidth={1.3}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function IconGridLines({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Rect x={3} y={3} width={18} height={18} rx={1.5} stroke={color} strokeWidth={1.6} />
      <Path d="M9 3v18M15 3v18M3 9h18M3 15h18" stroke={color} strokeWidth={1.2} />
    </Svg>
  );
}

export function IconDrag({ size = 12, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Circle cx={8} cy={6} r={1.4} fill={color} />
      <Circle cx={8} cy={12} r={1.4} fill={color} />
      <Circle cx={8} cy={18} r={1.4} fill={color} />
      <Circle cx={16} cy={6} r={1.4} fill={color} />
      <Circle cx={16} cy={12} r={1.4} fill={color} />
      <Circle cx={16} cy={18} r={1.4} fill={color} />
    </Svg>
  );
}

/* ------------------------------------------------------------------ */
/* Assistant glyphs (venflo-web/src/features/assistant)                */
/* ------------------------------------------------------------------ */

export function IconSpark({ size = 15, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z" stroke={color} strokeWidth={1.5} strokeLinejoin="round" />
      <Path d="M19 16l.9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9L19 16z" fill={color} />
    </Svg>
  );
}

export function IconTarget({ size = 13, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Circle cx={12} cy={12} r={7} stroke={color} strokeWidth={1.6} />
      <Path d="M12 2v3M12 19v3M2 12h3M19 12h3" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
      <Circle cx={12} cy={12} r={1.6} fill={color} />
    </Svg>
  );
}

export function IconMinimize({ size = 13, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M5 12h14" stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

/* ------------------------------------------------------------------ */
/* Utility glyphs (same stroke language, used by mobile-only surfaces) */
/* ------------------------------------------------------------------ */

export function IconSend({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M21 3L10 14" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M21 3l-7 18-4-7-7-4 18-7z" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconRefresh({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M20 11a8 8 0 10-2.3 5.7" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
      <Path d="M20 4v7h-7" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconClock({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Circle cx={12} cy={12} r={9} stroke={color} strokeWidth={1.6} />
      <Path d="M12 7v5l3 2" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconCalendar({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Rect x={3} y={5} width={18} height={16} rx={2} stroke={color} strokeWidth={1.6} />
      <Path d="M3 10h18M8 3v4M16 3v4" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
    </Svg>
  );
}

export function IconGlobe({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Circle cx={12} cy={12} r={9} stroke={color} strokeWidth={1.6} />
      <Path d="M3 12h18M12 3c2.5 2.5 3.8 5.6 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.6-3.8-9S9.5 5.5 12 3z" stroke={color} strokeWidth={1.4} />
    </Svg>
  );
}

export function IconScale({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M12 4v16M7 20h10M5 7h14" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
      <Path d="M5 7l-2.5 6a3 3 0 005 0L5 7zM19 7l-2.5 6a3 3 0 005 0L19 7z" stroke={color} strokeWidth={1.3} strokeLinejoin="round" />
    </Svg>
  );
}

export function IconBookmark({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M6 3h12v18l-6-4.5L6 21V3z" stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
    </Svg>
  );
}

export function IconLayers({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M12 3l9 5-9 5-9-5 9-5z" stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
      <Path d="M3 13l9 5 9-5" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconPin({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 1113 0c0 5.4-6.5 11-6.5 11z" stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
      <Circle cx={12} cy={10} r={2.2} stroke={color} strokeWidth={1.5} />
    </Svg>
  );
}

export function IconEdit({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M4 20h4L20 8l-4-4L4 16v4z" stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
      <Path d="M14 6l4 4" stroke={color} strokeWidth={1.6} />
    </Svg>
  );
}

export function IconMail({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Rect x={3} y={5} width={18} height={14} rx={2} stroke={color} strokeWidth={1.6} />
      <Path d="M3 7l9 6 9-6" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconLogout({ size = 16, color = DEFAULT_COLOR, style }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path d="M9 21H6a2 2 0 01-2-2V5a2 2 0 012-2h3" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
      <Path d="M16 17l5-5-5-5M21 12H9" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
