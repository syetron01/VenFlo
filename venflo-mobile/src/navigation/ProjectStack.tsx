import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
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

  return (
    <View style={{ flex: 1, width: '100%' }}>
      <ProjectOptionsPanel
        projectId={projectId}
        active={active}
        open={open}
        onToggle={() => setOpen((value) => !value)}
        topInset={insets.top}
        navigation={navigation}
      />
      <View style={{ flex: 1, minHeight: 0 }}>{children}</View>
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
