import { useEffect } from 'react';
import { DefaultTheme, NavigationContainer, useNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ActivityIndicator, View } from 'react-native';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { clearAccountBlocked, fetchProfile, logout, setAccountBlocked, setBootstrapped } from '../store/authSlice';
import { getToken, setAccountBlockedHandler, setTokenProvider, setUnauthorizedHandler } from '../api/client';
import AccountBlockedModal from '../components/AccountBlockedModal';
import { getFreshFirebaseToken } from '../config/firebase';
import { LANDSCAPE_ROUTES, lockPortrait } from '../utils/orientation';
import { useTheme } from '../theme/ThemeProvider';
import AuthStack from './AuthStack';
import AppTabs from './AppTabs';
import SettingsStack from './SettingsStack';
import ShareViewerScreen from '../screens/share/ShareViewerScreen';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

/**
 * `venflo://r/<token>` opens the public Share Layout viewer, logged in or not —
 * the screen is registered beside the auth/app trees rather than inside them.
 */
const linking = {
  // React Navigation uses React Native's built-in Linking. Avoid loading
  // ExpoLinking, which is absent from older APKs receiving this OTA.
  prefixes: ['venflo://'],
  config: {
    screens: {
      ShareViewer: 'r/:token',
    },
  },
};

export default function RootNavigator() {
  const dispatch = useAppDispatch();
  const { isAuthenticated, bootstrapped, blockedInfo } = useAppSelector((state) => state.auth);
  const { palette } = useTheme();
  const navigationRef = useNavigationContainerRef();

  useEffect(() => {
    setTokenProvider(getFreshFirebaseToken);
    setUnauthorizedHandler(() => dispatch(logout()));
    setAccountBlockedHandler((info) => dispatch(setAccountBlocked(info)));
    return () => {
      setTokenProvider(null);
      setAccountBlockedHandler(null);
    };
  }, [dispatch]);

  useEffect(() => {
    (async () => {
      const token = await getToken();
      if (token) {
        dispatch(fetchProfile());
      } else {
        dispatch(setBootstrapped());
      }
    })();
  }, [dispatch]);

  if (!bootstrapped) {
    return (
      <View className="flex-1 items-center justify-center bg-venflo-bg">
        <ActivityIndicator size="large" color={palette.blue} />
      </View>
    );
  }

  const navTheme = {
    ...DefaultTheme,
    colors: { ...DefaultTheme.colors, primary: palette.blue, background: '#F5F6FA' },
  };

  // Project screens are landscape-only; every other route restores portrait.
  // The project shells own the landscape lock (so the rotate intro can finish
  // before the device turns), this listener only pulls the app back.
  const syncOrientation = () => {
    const route = navigationRef.getCurrentRoute();
    if (!route || LANDSCAPE_ROUTES.has(route.name)) return;
    lockPortrait();
  };

  return (
    <NavigationContainer
      ref={navigationRef}
      theme={navTheme}
      linking={linking}
      onReady={syncOrientation}
      onStateChange={syncOrientation}
    >
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {isAuthenticated ? (
          <>
            <Stack.Screen name="App" component={AppTabs} />
            {/* Settings is authenticated-only, so logging out while it is open
                removes the route and falls back to the Auth screen. */}
            <Stack.Screen name="Settings" component={SettingsStack} />
          </>
        ) : (
          <Stack.Screen name="Auth" component={AuthStack} />
        )}
        <Stack.Screen name="ShareViewer" component={ShareViewerScreen} />
      </Stack.Navigator>
      <AccountBlockedModal
        blockedInfo={blockedInfo}
        mode="session"
        onConfirm={() => {
          dispatch(clearAccountBlocked());
          dispatch(logout());
        }}
      />
    </NavigationContainer>
  );
}
