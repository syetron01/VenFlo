import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { RegulationsStackParamList } from './types';
import RegulationsScreen from '../screens/regulations/RegulationsScreen';
import FireCodeArticleScreen from '../screens/regulations/FireCodeArticleScreen';
import { useTheme } from '../theme/ThemeProvider';

const Stack = createNativeStackNavigator<RegulationsStackParamList>();

export default function RegulationsStack() {
  const { palette } = useTheme();

  return (
    <Stack.Navigator screenOptions={{ headerTintColor: palette.blue }}>
      <Stack.Screen name="RegulationsHome" component={RegulationsScreen} options={{ headerShown: false }} />
      <Stack.Screen name="FireCodeArticle" component={FireCodeArticleScreen} options={{ title: '' }} />
    </Stack.Navigator>
  );
}
