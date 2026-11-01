import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { setStatusBarHidden } from 'expo-status-bar';
import ProjectOptionsPanel, { PANEL_TAB_HEIGHT, type WorkflowKey } from './ProjectOptionsPanel';
import RotateIntroOverlay from './RotateIntroOverlay';
import { isLandscape, lockLandscape } from '../utils/orientation';
import ProjectLive from './ProjectLive';

interface ProjectShellProps {
  projectId: number;
  active: WorkflowKey;
  children: ReactNode;
}

/**
 * Landscape workspace shell shared by every project screen.
 *
 * - Locks the device to landscape (via the rotate intro when still portrait).
 * - Hides the status bar while focused.
 * - Provides the notch tab + slidable top options panel; all other chrome lives
 *   inside that panel so the canvas gets the full screen.
 */
export default function ProjectShell({ projectId, active, children }: ProjectShellProps) {
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const [intro, setIntro] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const landscape = await isLandscape();
      if (cancelled) return;
      if (landscape) lockLandscape();
      else setIntro(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setStatusBarHidden(isFocused, 'fade');
  }, [isFocused]);

  return (
    <View className="flex-1 bg-venflo-bg">
      {/* Top strip reserved for the notch tab so content never sits under it. */}
      <View style={{ flex: 1, paddingTop: insets.top + PANEL_TAB_HEIGHT }}>
        <ProjectLive projectId={projectId} focused={isFocused} />
        {children}
      </View>

      <ProjectOptionsPanel
        projectId={projectId}
        active={active}
        open={panelOpen}
        onToggle={() => setPanelOpen((prev) => !prev)}
        topInset={insets.top}
      />

      {intro ? <RotateIntroOverlay onFinished={() => setIntro(false)} /> : null}
    </View>
  );
}
