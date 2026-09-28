import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { getFocusedRouteNameFromRoute } from '@react-navigation/native';
import type { AppTabParamList } from './types';
import HomeScreen from '../screens/dashboard/HomeScreen';
import ProjectStack from './ProjectStack';
import RegulationsStack from './RegulationsStack';
import NotificationsScreen from '../screens/notifications/NotificationsScreen';
import SettingsStack from './SettingsStack';
import { useAppSelector } from '../store/hooks';
import { LANDSCAPE_ROUTES } from '../utils/orientation';
import { useTheme } from '../theme/ThemeProvider';
import { IconBell, IconFlame, IconGear, IconHome, IconProjects } from '../components/icons/Icons';

const Tab = createBottomTabNavigator<AppTabParamList>();

const TAB_ICONS = {
  HomeTab: IconHome,
  ProjectsTab: IconProjects,
  RegulationsTab: IconFlame,
  NotificationsTab: IconBell,
  SettingsTab: IconGear,
} as const;

export default function AppTabs() {
  const unreadCount = useAppSelector((state) => state.notifications.notifications.filter((n) => !n.Notif_ReadFlag).length);
  const { palette } = useTheme();

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: palette.blue,
        tabBarInactiveTintColor: '#6B7280',
        tabBarIcon: ({ color, size }) => {
          const Icon = TAB_ICONS[route.name as keyof typeof TAB_ICONS];
          return <Icon size={size} color={color} />;
        },
      })}
    >
      <Tab.Screen name="HomeTab" component={HomeScreen} options={{ title: 'Home' }} />
      <Tab.Screen
        name="ProjectsTab"
        component={ProjectStack}
        options={({ route }) => {
          const inner = getFocusedRouteNameFromRoute(route);
          const inWorkspace = inner != null && LANDSCAPE_ROUTES.has(inner);
          return {
            title: 'Projects',
            // The landscape workspace hides the tab bar so the plan canvas owns
            // the full screen; everything is reachable from the top panel.
            tabBarStyle: inWorkspace ? { display: 'none' } : undefined,
          };
        }}
      />
      <Tab.Screen name="RegulationsTab" component={RegulationsStack} options={{ title: 'Codes' }} />
      <Tab.Screen
        name="NotificationsTab"
        component={NotificationsScreen}
        options={{ title: 'Alerts', tabBarBadge: unreadCount > 0 ? unreadCount : undefined }}
      />
      <Tab.Screen name="SettingsTab" component={SettingsStack} options={{ title: 'Settings' }} />
    </Tab.Navigator>
  );
}
