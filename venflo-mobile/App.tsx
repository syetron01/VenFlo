import './global.css';
import { ActivityIndicator, LogBox, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Provider } from 'react-redux';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { store } from './src/store';
import RootNavigator from './src/navigation/RootNavigator';
import UpdatePrompt from './src/components/UpdatePrompt';
import ErrorBoundary from './src/components/ErrorBoundary';
import AppUpdateProvider from './src/utils/AppUpdateProvider';
import { useAppFonts } from './src/theme/fonts';
import { ThemeProvider } from './src/theme/ThemeProvider';

// Expo Go shows this warning as a white toast over the bottom nav. It is a
// dev-only Redux middleware timing notice, not an app error, so hide the toast
// without affecting production.
LogBox.ignoreLogs(['SerializableStateInvariantMiddleware']);

export default function App() {
  const fontsLoaded = useAppFonts();

  if (!fontsLoaded) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F5F6FA' }}>
        <ActivityIndicator size="large" color="#1A2B6D" />
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <Provider store={store}>
          <ThemeProvider>
            <AppUpdateProvider>
              <ErrorBoundary>
                <RootNavigator />
              </ErrorBoundary>
              <StatusBar style="auto" />
              <UpdatePrompt />
            </AppUpdateProvider>
          </ThemeProvider>
        </Provider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
