import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Text } from 'react-native';
import type { AppTabParamList } from './types';
import ProjectStack from './ProjectStack';
import NotificationsScreen from '../screens/notifications/NotificationsScreen';
import AccountSettingsScreen from '../screens/settings/AccountSettingsScreen';
import { useAppSelector } from '../store/hooks';

const Tab = createBottomTabNavigator<AppTabParamList>();

const ICONS: Record<string, string> = {
  DashboardTab: '🗂️',
  NotificationsTab: '🔔',
  SettingsTab: '⚙️',
};

export default function AppTabs() {
  const unreadCount = useAppSelector((state) => state.notifications.notifications.filter((n) => !n.Notif_ReadFlag).length);

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: '#1A2B6D',
        tabBarInactiveTintColor: '#6B7280',
        tabBarIcon: () => <Text style={{ fontSize: 18 }}>{ICONS[route.name]}</Text>,
      })}
    >
      <Tab.Screen name="DashboardTab" component={ProjectStack} options={{ title: 'Dashboard' }} />
      <Tab.Screen
        name="NotificationsTab"
        component={NotificationsScreen}
        options={{ title: 'Notifications', tabBarBadge: unreadCount > 0 ? unreadCount : undefined }}
      />
      <Tab.Screen name="SettingsTab" component={AccountSettingsScreen} options={{ title: 'Settings' }} />
    </Tab.Navigator>
  );
}
