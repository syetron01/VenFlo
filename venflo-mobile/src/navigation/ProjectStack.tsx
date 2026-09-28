import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { ProjectStackParamList } from './types';
import ProjectListScreen from '../screens/dashboard/ProjectListScreen';
import FloorPlanViewerScreen from '../screens/floorplan/FloorPlanViewerScreen';
import ComplianceReportScreen from '../screens/compliance/ComplianceReportScreen';
import SimulationScreen from '../screens/simulation/SimulationScreen';
import FlowAnalyticsScreen from '../screens/simulation/FlowAnalyticsScreen';
import ShareProjectScreen from '../screens/share/ShareProjectScreen';
import ProjectStatsScreen from '../screens/stats/ProjectStatsScreen';
import { useTheme } from '../theme/ThemeProvider';

const Stack = createNativeStackNavigator<ProjectStackParamList>();

export default function ProjectStack() {
  const { palette } = useTheme();

  return (
    <Stack.Navigator screenOptions={{ headerTintColor: palette.blue }}>
      <Stack.Screen name="ProjectList" component={ProjectListScreen} options={{ headerShown: false }} />
      <Stack.Screen name="FloorPlanViewer" component={FloorPlanViewerScreen} options={{ headerShown: false }} />
      <Stack.Screen name="ComplianceReport" component={ComplianceReportScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Simulation" component={SimulationScreen} options={{ headerShown: false }} />
      <Stack.Screen name="FlowAnalytics" component={FlowAnalyticsScreen} options={{ headerShown: false }} />
      <Stack.Screen name="ShareProject" component={ShareProjectScreen} options={{ headerShown: false }} />
      <Stack.Screen name="ProjectStats" component={ProjectStatsScreen} options={{ headerShown: false }} />
    </Stack.Navigator>
  );
}
