/**
 * Screen-orientation helpers.
 *
 * The project workspace (floor plan, compliance, simulation, flow analytics,
 * share, stats) is landscape-only; the rest of the app stays portrait. The
 * route set below is the single source of truth for both the navigation-level
 * controller and the per-screen shells.
 */
import * as ScreenOrientation from 'expo-screen-orientation';

/** Project-stack routes that run in the landscape workspace. */
export const LANDSCAPE_ROUTES = new Set([
  'CaptureTab',
  'FloorPlanViewer',
  'ComplianceReport',
  'Simulation',
  'FlowAnalytics',
  'ShareProject',
  'ShareViewer',
  'Reports',
]);

export async function lockLandscape(): Promise<void> {
  try {
    await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);
  } catch {
    /* Orientation locking is unavailable (e.g. some simulators) — carry on. */
  }
}

export async function lockPortrait(): Promise<void> {
  try {
    await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
  } catch {
    /* See above. */
  }
}

export async function isLandscape(): Promise<boolean> {
  try {
    const orientation = await ScreenOrientation.getOrientationAsync();
    return (
      orientation === ScreenOrientation.Orientation.LANDSCAPE_LEFT ||
      orientation === ScreenOrientation.Orientation.LANDSCAPE_RIGHT
    );
  } catch {
    return false;
  }
}
