import { useEffect } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { ActivityIndicator, View } from 'react-native';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { fetchProfile, logout, setBootstrapped } from '../store/authSlice';
import { getToken, setUnauthorizedHandler } from '../api/client';
import AuthStack from './AuthStack';
import AppTabs from './AppTabs';

export default function RootNavigator() {
  const dispatch = useAppDispatch();
  const { isAuthenticated, bootstrapped } = useAppSelector((state) => state.auth);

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
        <ActivityIndicator size="large" color="#1A2B6D" />
      </View>
    );
  }

  return <NavigationContainer>{isAuthenticated ? <AppTabs /> : <AuthStack />}</NavigationContainer>;
}
