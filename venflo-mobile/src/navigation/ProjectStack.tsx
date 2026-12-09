import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { InteractionManager, View } from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ProjectStackParamList } from './types';
import ProjectListScreen from '../screens/dashboard/ProjectListScreen';
import FloorPlanViewerScreen from '../screens/floorplan/FloorPlanViewerScreen';
import ComplianceReportScreen from '../screens/compliance/ComplianceReportScreen';
import SimulationScreen from '../screens/simulation/SimulationScreen';
import FlowAnalyticsScreen from '../screens/simulation/FlowAnalyticsScreen';
import ShareProjectScreen from '../screens/share/ShareProjectScreen';
import ReportsScreen from '../screens/reports/ReportsScreen';
import ProjectOptionsPanel, { type WorkflowKey } from '../components/ProjectOptionsPanel';
import WorkflowLoadingOverlay from '../components/WorkflowLoadingOverlay';
import { useTheme } from '../theme/ThemeProvider';

const Stack = createNativeStackNavigator<ProjectStackParamList>();

const ROUTE_WORKFLOW: Partial<Record<keyof ProjectStackParamList, WorkflowKey>> = {
  FloorPlanViewer: 'layout',
  ComplianceReport: 'compliance',
  Simulation: 'simulation',
  FlowAnalytics: 'flow',
  ShareProject: 'share',
  Reports: 'reports',
};

function ProjectWorkspace({
  active,
  projectId,
  navigation,
  children,
}: {
  active: WorkflowKey;
  projectId: number;
  navigation: NativeStackNavigationProp<ProjectStackParamList>;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [switchingTo, setSwitchingTo] = useState<{ key: WorkflowKey; label: string } | null>(null);
  const navTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleSelectWorkflow = useCallback(
    (item: { key: WorkflowKey; label: string; route: keyof ProjectStackParamList }) => {
      if (navTimerRef.current) clearTimeout(navTimerRef.current);
      setSwitchingTo({ key: item.key, label: item.label });
      // Let the UI thread start the Reanimated spinner + pill glide before
      // mounting the heavier destination screen.
      requestAnimationFrame(() => {
        navTimerRef.current = setTimeout(() => {
          navigation.navigate(item.route, { projectId } as never);
        }, 16);
      });
    },
    [navigation, projectId]
  );

  useEffect(() => {
    if (!switchingTo || active !== switchingTo.key) return undefined;
    let cancelled = false;
    const handle = InteractionManager.runAfterInteractions(() => {
      setTimeout(() => {
        if (!cancelled) setSwitchingTo(null);
      }, 140);
    });
    const fallback = setTimeout(() => {
      if (!cancelled) setSwitchingTo(null);
    }, 650);
    return () => {
      cancelled = true;
      handle.cancel();
      clearTimeout(fallback);
    };
  }, [active, switchingTo]);

  useEffect(() => {
    return () => {
      if (navTimerRef.current) clearTimeout(navTimerRef.current);
    };
  }, []);

  return (
    <View style={{ flex: 1, width: '100%' }}>
      <ProjectOptionsPanel
        projectId={projectId}
        active={active}
        pendingKey={switchingTo?.key ?? null}
        open={open}
        onToggle={() => setOpen((value) => !value)}
        onSelectWorkflow={handleSelectWorkflow}
        topInset={insets.top}
        navigation={navigation}
      />
      <View style={{ flex: 1, minHeight: 0 }}>
        {children}
        <WorkflowLoadingOverlay
          visible={Boolean(switchingTo)}
          label={switchingTo ? `Opening ${switchingTo.label}…` : 'Loading workflow…'}
        />
      </View>
    </View>
  );
}

export default function ProjectStack() {
  const { palette } = useTheme();

  return (
    <Stack.Navigator
      screenOptions={{ headerTintColor: palette.blue }}
      layout={({ state, navigation, children }) => {
        const route = state.routes[state.index];
        const active = ROUTE_WORKFLOW[route.name as keyof ProjectStackParamList];
        const projectId = (route.params as { projectId?: number } | undefined)?.projectId;

        if (!active || projectId == null) return <>{children}</>;

        return (
          <ProjectWorkspace
            active={active}
            projectId={projectId}
            navigation={navigation as unknown as NativeStackNavigationProp<ProjectStackParamList>}
          >
            {children}
          </ProjectWorkspace>
        );
      }}
    >
      <Stack.Screen name="ProjectList" component={ProjectListScreen} options={{ headerShown: false }} />
      <Stack.Screen
        name="FloorPlanViewer"
        component={FloorPlanViewerScreen}
        options={{ headerShown: false, animation: 'fade', animationDuration: 200 }}
      />
      <Stack.Screen
        name="ComplianceReport"
        component={ComplianceReportScreen}
        options={{ headerShown: false, animation: 'fade', animationDuration: 200 }}
      />
      <Stack.Screen
        name="Simulation"
        component={SimulationScreen}
        options={{ headerShown: false, animation: 'fade', animationDuration: 200 }}
      />
      <Stack.Screen
        name="FlowAnalytics"
        component={FlowAnalyticsScreen}
        options={{ headerShown: false, animation: 'fade', animationDuration: 200 }}
      />
      <Stack.Screen
        name="ShareProject"
        component={ShareProjectScreen}
        options={{ headerShown: false, animation: 'fade', animationDuration: 200 }}
      />
      <Stack.Screen
        name="Reports"
        component={ReportsScreen}
        options={{ headerShown: false, animation: 'fade', animationDuration: 200 }}
      />
    </Stack.Navigator>
  );
}
