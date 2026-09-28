import { useEffect } from 'react';
import { DefaultTheme, NavigationContainer, useNavigationContainerRef } from '@react-navigation/native';
import { ActivityIndicator, View } from 'react-native';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { fetchProfile, logout, setBootstrapped } from '../store/authSlice';
import { getToken, setUnauthorizedHandler } from '../api/client';
import { LANDSCAPE_ROUTES, lockPortrait } from '../utils/orientation';
import { useTheme } from '../theme/ThemeProvider';
import AuthStack from './AuthStack';
import AppTabs from './AppTabs';

export default function RootNavigator() {
  const dispatch = useAppDispatch();
  const { isAuthenticated, bootstrapped } = useAppSelector((state) => state.auth);
  const { palette } = useTheme();
  const navigationRef = useNavigationContainerRef();

  useEffect(() => {
    setUnauthorizedHandler(() => dispatch(logout()));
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
      onReady={syncOrientation}
      onStateChange={syncOrientation}
    >
      {isAuthenticated ? <AppTabs /> : <AuthStack />}
    </NavigationContainer>
  );
}
