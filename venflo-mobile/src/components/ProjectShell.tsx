import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { setStatusBarHidden } from 'expo-status-bar';
import { type WorkflowKey } from './ProjectOptionsPanel';
import RotateIntroOverlay from './RotateIntroOverlay';
import { isLandscape, lockLandscape } from '../utils/orientation';
import ProjectLive from './ProjectLive';
import WorkflowLoadingOverlay from './WorkflowLoadingOverlay';

interface ProjectShellProps {
  projectId: number;
  active: WorkflowKey;
  loading?: boolean;
  loadingLabel?: string;
  children: ReactNode;
}

/**
 * Landscape workspace shell shared by every project screen.
 *
 * - Locks the device to landscape (via the rotate intro when still portrait).
 * - Hides the status bar while focused.
 * - The persistent navbar is mounted once by the project stack above this
 *   content, so the page starts directly below the bar.
 */
export default function ProjectShell({ projectId, loading = false, loadingLabel, children }: ProjectShellProps) {
  const isFocused = useIsFocused();
  const [intro, setIntro] = useState(false);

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
      <View style={{ flex: 1 }}>
        <View
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          style={{ height: 0, overflow: 'hidden' }}
        >
          <ProjectLive projectId={projectId} focused={isFocused} />
        </View>
        {children}
        <WorkflowLoadingOverlay visible={loading} label={loadingLabel} />
      </View>

      {intro ? <RotateIntroOverlay onFinished={() => setIntro(false)} /> : null}
    </View>
  );
}
