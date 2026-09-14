import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { ProjectStackParamList } from './types';
import DashboardScreen from '../screens/dashboard/DashboardScreen';
import ProjectDetailScreen from '../screens/dashboard/ProjectDetailScreen';
import FloorPlanViewerScreen from '../screens/floorplan/FloorPlanViewerScreen';
import ComplianceReportScreen from '../screens/compliance/ComplianceReportScreen';

const Stack = createNativeStackNavigator<ProjectStackParamList>();

export default function ProjectStack() {
  return (
    <Stack.Navigator screenOptions={{ headerTintColor: '#1A2B6D' }}>
      <Stack.Screen name="ProjectList" component={DashboardScreen} options={{ headerShown: false }} />
      <Stack.Screen name="ProjectDetail" component={ProjectDetailScreen} options={{ title: 'Project' }} />
      <Stack.Screen name="FloorPlanViewer" component={FloorPlanViewerScreen} options={{ title: 'Floor Plan' }} />
      <Stack.Screen name="ComplianceReport" component={ComplianceReportScreen} options={{ title: 'Compliance Report' }} />
    </Stack.Navigator>
  );
}
