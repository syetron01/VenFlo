import { useState } from 'react';
import { Alert, ScrollView, Share, TouchableOpacity, View } from 'react-native';
import * as Updates from 'expo-updates';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { logout, upgradeTierAsync } from '../../store/authSlice';
import AppText from '../../components/AppText';
import Card from '../../components/Card';
import PrimaryButton from '../../components/PrimaryButton';
import SectionHeader from '../../components/SectionHeader';
import { IconChevronRight, IconRefresh, IconSliders, IconUserProfile } from '../../components/icons/Icons';
import { useAppUpdate } from '../../utils/useAppUpdate';
import { useTheme } from '../../theme/ThemeProvider';
import type { SettingsStackParamList } from '../../navigation/types';

export default function SettingsHomeScreen() {
  const dispatch = useAppDispatch();
  const navigation = useNavigation<NavigationProp<SettingsStackParamList>>();
  const currentUser = useAppSelector((state) => state.auth.currentUser);
  const { palette } = useTheme();
  const [upgrading, setUpgrading] = useState(false);
  // The app root owns the shared update controller and foreground checks.
  const update = useAppUpdate();

  const isPremium = currentUser?.User_Tier === 'premium';
  const initials = `${currentUser?.User_FirstName?.[0] ?? ''}${currentUser?.User_LastName?.[0] ?? ''}`.toUpperCase()
    || currentUser?.User_Email?.[0]?.toUpperCase() || '?';

  const handleUpgrade = async () => {
    setUpgrading(true);
    try {
      await dispatch(upgradeTierAsync()).unwrap();
    } finally {
      setUpgrading(false);
    }
  };

  const updateStatus = !update.enabled
    ? 'Available in the installed app'
    : update.isUpdatePending
      ? 'Update ready — restart to apply'
      : update.isChecking || update.isDownloading
        ? 'Checking for the latest version…'
        : update.error
          ? 'Update failed — tap to retry or open details'
          : update.isUpToDate
            ? 'You are on the latest version'
            : update.checkReason ?? 'Tap to check for the latest version';

  const showUpdateDetails = async () => {
    const details = [
      'Release: OTA repair · October 13, 2026',
      `Updates enabled: ${Updates.isEnabled}`,
      `Channel: ${Updates.channel ?? 'none'}`,
      `Runtime: ${Updates.runtimeVersion ?? 'none'}`,
      `Running bundle: ${Updates.isEmbeddedLaunch ? 'built into APK' : 'downloaded OTA'}`,
      `Update ID: ${Updates.updateId ?? 'none'}`,
      `Emergency launch: ${Updates.isEmergencyLaunch}`,
      `Check result: ${update.checkReason ?? 'none'}`,
      `Error: ${update.error ?? Updates.emergencyLaunchReason ?? 'none'}`,
    ];
    try {
      const logs = await Updates.readLogEntriesAsync();
      const failures = logs.filter((entry) => ['warn', 'error', 'fatal'].includes(entry.level)).slice(-5);
      details.push(...failures.map((entry) => `${entry.code}: ${entry.message}`));
    } catch {
      details.push('Native update logs unavailable.');
    }
    const report = details.join('\n').replace(/Bearer\s+[^\s"']+/gi, 'Bearer [redacted]');
    Alert.alert('Update details', report, [
      { text: 'Close', style: 'cancel' },
      { text: 'Share details', onPress: () => { void Share.share({ message: report }); } },
    ]);
  };

  const handleUpdatePress = () => {
    if (update.isUpdatePending) {
      update.restart();
      return;
    }
    update.checkNow();
  };

  return (
    <SafeAreaView className="flex-1 bg-venflo-bg" edges={['top', 'bottom']}>
      <ScrollView className="flex-1" contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
        <AppText variant="display" className="text-[20px]">
          Settings
        </AppText>
        <AppText tone="soft" className="mb-5 mt-0.5 text-[12.5px]">
          Manage your profile and app preferences.
        </AppText>

        <Card className="flex-row items-center p-4">
          <View style={{ backgroundColor: palette.blue }} className="h-12 w-12 items-center justify-center rounded-full">
            <AppText variant="display" className="text-[16px] text-white">
              {initials}
            </AppText>
          </View>
          <View className="ml-3.5 flex-1">
            <AppText variant="body-bold" className="text-[14.5px]" numberOfLines={1}>
              {currentUser?.User_FirstName} {currentUser?.User_LastName}
            </AppText>
            <AppText tone="soft" className="text-[12px]" numberOfLines={1}>
              {currentUser?.User_Email}
            </AppText>
          </View>
          <View
            style={{ backgroundColor: isPremium ? '#E7F5EE' : '#EEF0F4' }}
            className="rounded-full px-2.5 py-1"
          >
            <AppText variant="body-bold" tone={isPremium ? 'green' : 'soft'} className="text-[10px] uppercase tracking-wide">
              {isPremium ? 'Premium' : 'Free'}
            </AppText>
          </View>
        </Card>

        <SectionHeader title="Account" />
        <Card>
          <TouchableOpacity
            onPress={() => navigation.navigate('Profile')}
            className="flex-row items-center border-b border-venflo-border px-4 py-3.5"
          >
            <IconUserProfile size={17} color={palette.blue} />
            <View className="ml-3 flex-1">
              <AppText variant="body-semibold" className="text-[13.5px]">
                Profile
              </AppText>
              <AppText tone="soft" className="text-[11.5px]">
                View and update your details
              </AppText>
            </View>
            <IconChevronRight size={15} color="#9AA1B2" />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => navigation.navigate('Preferences')} className="flex-row items-center px-4 py-3.5">
            <IconSliders size={17} color={palette.blue} />
            <View className="ml-3 flex-1">
              <AppText variant="body-semibold" className="text-[13.5px]">
                Preferences
              </AppText>
              <AppText tone="soft" className="text-[11.5px]">
                Theme, timezone, date format, alerts
              </AppText>
            </View>
            <IconChevronRight size={15} color="#9AA1B2" />
          </TouchableOpacity>
        </Card>

        <SectionHeader title="App" />
        <Card>
          <TouchableOpacity
            onPress={handleUpdatePress}
            disabled={!update.enabled || update.isChecking || update.isDownloading}
            className={`flex-row items-center px-4 py-3.5 ${
              !update.enabled || update.isChecking || update.isDownloading ? 'opacity-60' : ''
            }`}
          >
            <IconRefresh size={17} color={palette.blue} />
            <View className="ml-3 flex-1">
              <AppText variant="body-semibold" className="text-[13.5px]">
                Check for updates
              </AppText>
              <AppText tone="soft" className="text-[11.5px]">
                {updateStatus}
              </AppText>
            </View>
            <IconChevronRight size={15} color="#9AA1B2" />
          </TouchableOpacity>
        </Card>

        <TouchableOpacity onPress={showUpdateDetails} className="mt-2 px-1 py-2">
          <AppText tone="soft" className="text-[11.5px]">
            {Updates.isEmbeddedLaunch ? 'Built-in version' : `OTA ${Updates.updateId?.slice(0, 8) ?? ''}`} · Update details
          </AppText>
        </TouchableOpacity>

        {!isPremium ? (
          <>
            <SectionHeader title="Plan" />
            <Card className="p-4">
              <AppText variant="body-semibold" className="text-[13.5px]">
                Free tier limits
              </AppText>
              <AppText tone="soft" className="mt-1 text-[12px] leading-relaxed">
                2 active projects, standard assets, no simulation, no AI auto-fix, no RA 9514 report export. Upgrade to unlock the
                full engine.
              </AppText>
              <PrimaryButton label={upgrading ? 'Upgrading…' : 'Upgrade to Premium'} busy={upgrading} onPress={handleUpgrade} className="mt-3" />
            </Card>
          </>
        ) : null}

        <PrimaryButton
          label="Log out"
          variant="secondary"
          className="mt-8"
          onPress={() => dispatch(logout())}
        />
      </ScrollView>
    </SafeAreaView>
  );
}
