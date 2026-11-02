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
import TabBarIcon from '../components/TabBarIcon';
import { IconBell, IconBook, IconGear, IconHome, IconProjects } from '../components/icons/Icons';
import { useTheme } from '../theme/ThemeProvider';

const Tab = createBottomTabNavigator<AppTabParamList>();

const TAB_ICONS = {
  HomeTab: IconHome,
  ProjectsTab: IconProjects,
  RegulationsTab: IconBook,
  NotificationsTab: IconBell,
  SettingsTab: IconGear,
} as const;

export default function AppTabs() {
  const unreadCount = useAppSelector((state) => state.notifications.notifications.filter((n) => !n.Notif_ReadFlag).length);
  const { palette } = useTheme();

  const solidBarStyle = {
    backgroundColor: palette.blue,
    borderTopWidth: 0,
    elevation: 0,
    shadowOpacity: 0,
  };

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: '#FFFFFF',
        tabBarInactiveTintColor: 'rgba(255,255,255,0.62)',
        tabBarLabelStyle: { fontSize: 10.5, fontWeight: '600' },
        tabBarStyle: solidBarStyle,
        tabBarIcon: ({ color, focused }) => {
          const Icon = TAB_ICONS[route.name as keyof typeof TAB_ICONS];
          return <TabBarIcon icon={Icon} color={color} focused={focused} />;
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
            tabBarStyle: inWorkspace ? { display: 'none' } : solidBarStyle,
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
