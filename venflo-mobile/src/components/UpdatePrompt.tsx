import { useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppText from './AppText';
import Card from './Card';
import PrimaryButton from './PrimaryButton';
import ProgressBar from './ProgressBar';
import { IconDownload } from './icons/Icons';
import { useAppUpdate } from '../utils/useAppUpdate';
import { useTheme } from '../theme/ThemeProvider';

/**
 * The "an update is ready" notice.
 *
 * Expo Updates already downloads new JS in the background on launch; this
 * just tells the planner it happened and offers the reload — without it the
 * update silently waits for the next cold start. Mounted once at the app root
 * (App.tsx) so it floats over every screen, and hidden entirely on Expo Go /
 * development builds where the update APIs are unavailable.
 */
export default function UpdatePrompt() {
  const { enabled, isDownloading, downloadProgress, isUpdatePending, restart, error } = useAppUpdate();
  const { palette } = useTheme();
  const insets = useSafeAreaInsets();
  const [dismissed, setDismissed] = useState(false);
  const [restarting, setRestarting] = useState(false);

  // "Later" hides the ready notice; a download in flight is still shown so the
  // planner sees progress if a later update arrives in the same session.
  const showReady = isUpdatePending && !dismissed;
  if (!enabled || (!showReady && !isDownloading)) return null;

  const percent = Math.round(Math.min(1, Math.max(0, downloadProgress ?? 0)) * 100);

  const handleRestart = async () => {
    setRestarting(true);
    // On success the JS runtime is torn down before this resolves; only a
    // failed reload leaves us here with a button to press again.
    const reloaded = await restart();
    if (!reloaded) setRestarting(false);
  };

  return (
    <View pointerEvents="box-none" style={[styles.host, { paddingBottom: insets.bottom + 12 }]}>
      <Card style={styles.card} className="p-4">
        {error && isUpdatePending ? <AppText tone="red" className="mb-2 text-[12px]">{error}</AppText> : null}
        <View className="flex-row items-start">
          <View style={{ backgroundColor: palette.blueTint }} className="h-9 w-9 items-center justify-center rounded-full">
            <IconDownload size={16} color={palette.blue} />
          </View>
          <View className="ml-3 flex-1">
            <AppText variant="body-bold" className="text-[14px]">
              {isUpdatePending ? 'Update ready' : 'Downloading update…'}
            </AppText>
            <AppText tone="soft" className="mt-0.5 text-[12px] leading-snug">
              {isUpdatePending
                ? 'Restart the app to use the latest version of VenFlo. It will also apply by itself next time you open the app.'
                : `Fetching the latest version (${percent}%).`}
            </AppText>
          </View>
        </View>

        {isDownloading ? (
          <View className="mt-3">
            <ProgressBar value={percent} />
          </View>
        ) : (
          <View className="mt-3 flex-row items-center">
            <PrimaryButton
              label={restarting ? 'Restarting…' : 'Restart now'}
              busy={restarting}
              onPress={handleRestart}
              className="flex-1"
            />
            <TouchableOpacity onPress={() => setDismissed(true)} hitSlop={8} className="ml-3 px-2 py-3">
              <AppText variant="body-semibold" tone="soft" className="text-[13px]">
                Later
              </AppText>
            </TouchableOpacity>
          </View>
        )}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    zIndex: 80,
  },
  card: {
    elevation: 8,
    shadowColor: '#0A0F28',
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
  },
});
