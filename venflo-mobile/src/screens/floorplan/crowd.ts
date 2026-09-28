/**
 * Crowd rendering helpers.
 *
 * A simulation frame is a flat `[x, y, …]` list of agent positions in metres.
 * Building one SVG path string per bucket (instead of hundreds of <Circle>
 * nodes) keeps playback to a single native node update per frame — the same
 * strategy web uses with Konva's sceneFunc.
 */
import type { ZoneAnchors } from '../../api/types';

const ZONE_RADIUS_M = 6;

/** Anchor centres in metres, in a stable order. */
export function anchorCentresOf(anchors?: ZoneAnchors | null): [number, number][] {
  if (!anchors) return [];
  const centres: [number, number][] = [];
  for (const key of ['food', 'comfort', 'registration', 'stage'] as const) {
    const point = anchors[key];
    if (point) centres.push(point);
  }
  return centres;
}

export interface CrowdPaths {
  /** Agents that are not near a zone centre. */
  normal: string;
  /** Agents within 6 m of a zone centre — drawn in the accent colour like web. */
  near: string;
}

function dot(x: number, y: number, radius: number): string {
  return `M${(x - radius).toFixed(1)} ${y.toFixed(1)}a${radius} ${radius} 0 1 0 ${radius * 2} 0a${radius} ${radius} 0 1 0 ${-radius * 2} 0`;
}

export function buildCrowdPaths(
  points: number[],
  scale: number,
  anchorCentres: [number, number][],
  radius = 3.2
): CrowdPaths {
  const normal: string[] = [];
  const near: string[] = [];

  for (let i = 0; i + 1 < points.length; i += 2) {
    const mx = points[i];
    const my = points[i + 1];
    const x = mx * scale;
    const y = my * scale;

    let isNear = false;
    for (const [ax, ay] of anchorCentres) {
      const dx = mx - ax;
      const dy = my - ay;
      if (dx * dx + dy * dy <= ZONE_RADIUS_M * ZONE_RADIUS_M) {
        isNear = true;
        break;
      }
    }

    (isNear ? near : normal).push(dot(x, y, radius));
  }

  return { normal: normal.join(' '), near: near.join(' ') };
}
