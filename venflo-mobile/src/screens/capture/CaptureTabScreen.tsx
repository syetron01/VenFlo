import type { ComponentType } from 'react';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppText from '../../components/AppText';
import { IconCamera, IconX } from '../../components/icons/Icons';
import type { AppTabParamList } from '../../navigation/types';
import { useTheme } from '../../theme/ThemeProvider';

type Props = BottomTabScreenProps<AppTabParamList, 'CaptureTab'>;
type CaptureScreenComponent = ComponentType<Props>;

// Installed preview APKs may predate the expo-camera native module. Check for
// the native module before requiring the capture screen so older builds can
// still start and show an upgrade message instead of crashing on launch.
const cameraNativeModule = requireOptionalNativeModule('ExpoCamera');

export default function CaptureTabScreen(props: Props) {
  if (!cameraNativeModule) {
    return <CaptureUnavailable navigation={props.navigation} />;
  }

  const CaptureScreen = require('./CaptureScreen').default as CaptureScreenComponent;
  return <CaptureScreen {...props} />;
}

function CaptureUnavailable({ navigation }: Pick<Props, 'navigation'>) {
  const insets = useSafeAreaInsets();
  const { palette } = useTheme();

  return (
    <View style={[styles.page, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 20 }]}>
      <View className="w-full flex-row">
        <Pressable
          onPress={() => navigation.navigate('HomeTab')}
          accessibilityRole="button"
          accessibilityLabel="Close capture"
          hitSlop={8}
          className="h-11 w-11 items-center justify-center rounded-full"
          style={{ backgroundColor: 'rgba(255,255,255,0.1)' }}
        >
          <IconX size={20} color="#FFFFFF" />
        </Pressable>
      </View>

      <View className="flex-1 items-center justify-center px-8">
        <View
          className="h-16 w-16 items-center justify-center rounded-full"
          style={{ backgroundColor: 'rgba(255,255,255,0.1)' }}
        >
          <IconCamera size={30} color="#FFFFFF" />
        </View>
        <AppText variant="display-semibold" className="mt-5 text-center text-[20px] text-white">
          Camera update required
        </AppText>
        <AppText
          className="mt-2 text-center text-[13px] leading-5"
          style={{ color: 'rgba(255,255,255,0.72)' }}
        >
          This VenFlo build does not include camera support yet. Install the latest preview APK to
          capture venue walls, then try again.
        </AppText>

        <Pressable
          onPress={() => navigation.navigate('HomeTab')}
          accessibilityRole="button"
          className="mt-6 h-12 w-full max-w-[320px] items-center justify-center rounded-[14px] bg-white"
        >
          <AppText variant="body-semibold" className="text-[15px]" style={{ color: palette.blue }}>
            Back to home
          </AppText>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: '#060A16',
  },
});
