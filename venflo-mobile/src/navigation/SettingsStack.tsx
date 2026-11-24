import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { SettingsStackParamList } from './types';
import SettingsHomeScreen from '../screens/settings/SettingsHomeScreen';
import ProfileScreen from '../screens/settings/ProfileScreen';
import PreferencesScreen from '../screens/settings/PreferencesScreen';
import BillingOverviewScreen from '../screens/settings/BillingOverviewScreen';
import BillingCheckoutScreen from '../screens/settings/BillingCheckoutScreen';
import { useTheme } from '../theme/ThemeProvider';

const Stack = createNativeStackNavigator<SettingsStackParamList>();

export default function SettingsStack() {
  const { palette } = useTheme();

  return (
    <Stack.Navigator screenOptions={{ headerTintColor: palette.blue }}>
      <Stack.Screen name="SettingsHome" component={SettingsHomeScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Profile" component={ProfileScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Preferences" component={PreferencesScreen} options={{ headerShown: false }} />
      <Stack.Screen name="BillingOverview" component={BillingOverviewScreen} options={{ title: 'Billing & Plan' }} />
      <Stack.Screen name="BillingCheckout" component={BillingCheckoutScreen} options={{ title: 'Purchase Premium' }} />
    </Stack.Navigator>
  );
}
