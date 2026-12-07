import { useState, type ComponentType } from 'react';
import { Alert, ScrollView, Share, TouchableOpacity, View } from 'react-native';
import * as Updates from 'expo-updates';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { logout } from '../../store/authSlice';
import AppText from '../../components/AppText';
import LegalModal from '../../components/LegalModal';
import PrimaryButton from '../../components/PrimaryButton';
import {
  IconArrowLeft,
  IconChevronRight,
  IconLogout,
  IconRefresh,
  IconSliders,
  IconUserProfile,
} from '../../components/icons/Icons';
import type { IconProps } from '../../components/icons/Icons';
import PlannerAvatar, { findPlannerAvatar } from '../../components/PlannerAvatar';
import { useAppUpdate } from '../../utils/useAppUpdate';
import { useTheme } from '../../theme/ThemeProvider';
import type { RootStackParamList, SettingsStackParamList } from '../../navigation/types';

const PAGE_BG = '#F3F5FA';
const TEXT_PRIMARY = '#0F172A';
const TEXT_SECONDARY = '#475569';
const DIVIDER = '#EEF1F6';
const ICON_TILE_BG = '#E4E9FA';

const CARD_STYLE = {
  backgroundColor: '#FFFFFF',
  borderRadius: 18,
  shadowColor: '#0F172A',
  shadowOpacity: 0.06,
  shadowRadius: 2,
  shadowOffset: { width: 0, height: 1 },
  elevation: 1,
} as const;

function SectionLabel({ label }: { label: string }) {
  return (
    <AppText
      variant="body-semibold"
      style={{
        marginLeft: 4,
        marginTop: 6,
        fontSize: 12,
        letterSpacing: 0.96,
        color: TEXT_SECONDARY,
        textTransform: 'uppercase',
      }}
    >
      {label}
    </AppText>
  );
}

function SettingRow({
  Icon,
  title,
  description,
  onPress,
  disabled,
  iconColor,
}: {
  Icon: ComponentType<IconProps>;
  title: string;
  description: string;
  onPress: () => void;
  disabled?: boolean;
  iconColor: string;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      style={{
        minHeight: 64,
        paddingVertical: 14,
        paddingHorizontal: 16,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        opacity: disabled ? 0.6 : 1,
      }}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: 12,
          backgroundColor: ICON_TILE_BG,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon size={20} color={iconColor} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="body-semibold" style={{ fontSize: 15, color: TEXT_PRIMARY }}>
          {title}
        </AppText>
        <AppText style={{ marginTop: 2, fontSize: 13, lineHeight: 18, color: TEXT_SECONDARY }} numberOfLines={2}>
          {description}
        </AppText>
      </View>
      <View accessible={false} importantForAccessibility="no-hide-descendants">
        <IconChevronRight size={18} color={TEXT_SECONDARY} />
      </View>
    </TouchableOpacity>
  );
}

export default function SettingsHomeScreen() {
  const dispatch = useAppDispatch();
  const navigation = useNavigation<NavigationProp<SettingsStackParamList>>();
  const currentUser = useAppSelector((state) => state.auth.currentUser);
  const { palette } = useTheme();
  const insets = useSafeAreaInsets();
  const [legalDoc, setLegalDoc] = useState<'terms' | 'privacy' | null>(null);
  // The app root owns the shared update controller and foreground checks.
  const update = useAppUpdate();

  const isPremium = currentUser?.User_Tier === 'premium';
  const fullName = `${currentUser?.User_FirstName ?? ''} ${currentUser?.User_LastName ?? ''}`.trim();
  const initials = `${currentUser?.User_FirstName?.[0] ?? ''}${currentUser?.User_LastName?.[0] ?? ''}`.toUpperCase();
  const avatar = findPlannerAvatar(currentUser?.User_Avatar);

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

  const goBackHome = () => {
    const parent = navigation.getParent<NavigationProp<RootStackParamList>>();
    if (parent?.canGoBack()) {
      parent.goBack();
    } else {
      parent?.navigate('App', { screen: 'HomeTab' });
    }
  };

  return (
    <SafeAreaView className="flex-1" style={{ backgroundColor: PAGE_BG }} edges={['top']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: 20 }}>
        <TouchableOpacity
          onPress={goBackHome}
          accessibilityRole="button"
          accessibilityLabel="Back to home"
          hitSlop={8}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -8 }}
        >
          <IconArrowLeft size={24} color={palette.blue} />
        </TouchableOpacity>
        <AppText variant="display" style={{ marginLeft: 6, fontSize: 24, color: TEXT_PRIMARY }}>
          Settings
        </AppText>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 20, paddingTop: 10, paddingBottom: insets.bottom + 16, gap: 14 }}
      >
        <AppText style={{ fontSize: 14, color: TEXT_SECONDARY }}>
          Manage your profile and app preferences.
        </AppText>

        <View style={[CARD_STYLE, { padding: 16 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <View
              accessible
              accessibilityLabel={fullName || 'User avatar'}
              style={{
                width: 56,
                height: 56,
                borderRadius: 28,
                backgroundColor: palette.blue,
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
              }}
            >
              {avatar ? (
                <PlannerAvatar avatarId={currentUser?.User_Avatar} size={56} />
              ) : (
                <AppText variant="display" style={{ fontSize: 20, color: '#FFFFFF' }}>
                  {initials || '?'}
                </AppText>
              )}
            </View>

            <View style={{ flex: 1, minWidth: 0 }}>
              <AppText variant="body-semibold" numberOfLines={1} style={{ fontSize: 17, color: TEXT_PRIMARY }}>
                {fullName || 'Planner'}
              </AppText>
              <AppText numberOfLines={1} style={{ marginTop: 2, fontSize: 13, color: TEXT_SECONDARY }}>
                {currentUser?.User_Email ?? ''}
              </AppText>
            </View>

            <View
              style={{
                flexShrink: 0,
                backgroundColor: isPremium ? '#DCFCE7' : '#E2E8F0',
                paddingVertical: 4,
                paddingHorizontal: 10,
                borderRadius: 999,
              }}
            >
              <AppText
                variant="body-bold"
                style={{
                  fontSize: 11,
                  letterSpacing: 0.55,
                  textTransform: 'uppercase',
                  color: isPremium ? '#166534' : '#334155',
                }}
              >
                {isPremium ? 'Premium' : 'Free'}
              </AppText>
            </View>
          </View>
        </View>

        <View style={{ gap: 10 }}>
          <SectionLabel label="Account" />
          <View style={[CARD_STYLE, { overflow: 'hidden' }]}>
            <SettingRow
              Icon={IconUserProfile}
              title="Profile"
              description="View and update your details"
              onPress={() => navigation.navigate('Profile')}
              iconColor={palette.blue}
            />
            <View style={{ height: 1, backgroundColor: DIVIDER, marginHorizontal: 16 }} />
            <SettingRow
              Icon={IconSliders}
              title="Preferences"
              description="Theme, timezone, date format, alerts"
              onPress={() => navigation.navigate('Preferences')}
              iconColor={palette.blue}
            />
            <View style={{ height: 1, backgroundColor: DIVIDER, marginHorizontal: 16 }} />
            <SettingRow
              Icon={IconUserProfile}
              title="Billing & Plan"
              description="Subscription status, billing account, payment history"
              onPress={() => navigation.navigate('BillingOverview')}
              iconColor={palette.blue}
            />
          </View>
        </View>

        <View style={{ gap: 10 }}>
          <SectionLabel label="App" />
          <View style={[CARD_STYLE, { overflow: 'hidden' }]}>
            <SettingRow
              Icon={IconRefresh}
              title="Check for updates"
              description={updateStatus}
              onPress={handleUpdatePress}
              disabled={!update.enabled || update.isChecking || update.isDownloading}
              iconColor={palette.blue}
            />
            <View style={{ height: 1, backgroundColor: DIVIDER, marginHorizontal: 16 }} />
            <SettingRow
              Icon={IconSliders}
              title="Terms & Conditions"
              description={
                currentUser?.User_TermsVersion
                  ? `Accepted ${currentUser.User_TermsVersion} · View policy & account rules`
                  : 'View platform policy, strike ladder, and billing terms'
              }
              onPress={() => setLegalDoc('terms')}
              iconColor={palette.blue}
            />
            <View style={{ height: 1, backgroundColor: DIVIDER, marginHorizontal: 16 }} />
            <SettingRow
              Icon={IconUserProfile}
              title="Privacy Policy"
              description="How VenFlo collects, uses, and protects your data"
              onPress={() => setLegalDoc('privacy')}
              iconColor={palette.blue}
            />
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginLeft: 4 }}>
            <AppText style={{ fontSize: 13, color: TEXT_SECONDARY }}>
              {Updates.isEmbeddedLaunch ? 'Built-in version' : `OTA ${Updates.updateId?.slice(0, 8) ?? ''}`} ·
            </AppText>
            <TouchableOpacity
              onPress={showUpdateDetails}
              accessibilityRole="button"
              accessibilityLabel="Update details"
              style={{ minHeight: 36, justifyContent: 'center', paddingHorizontal: 4 }}
            >
              <AppText variant="body-semibold" style={{ fontSize: 13, color: palette.blue }}>
                Update details
              </AppText>
            </TouchableOpacity>
          </View>
        </View>

        {!isPremium ? (
          <View style={{ gap: 10 }}>
            <SectionLabel label="Plan" />
            <View style={[CARD_STYLE, { padding: 16 }]}>
              <AppText variant="body-semibold" style={{ fontSize: 15, color: TEXT_PRIMARY }}>
                Free tier limits
              </AppText>
              <AppText style={{ marginTop: 4, fontSize: 13, lineHeight: 20, color: TEXT_SECONDARY }}>
                2 active projects, standard assets, no simulation, no AI auto-fix, no RA 9514 report export. Upgrade to unlock the
                full engine.
              </AppText>
              <PrimaryButton
                label="Upgrade to Premium"
                onPress={() => navigation.navigate('BillingCheckout')}
                className="mt-3"
              />
            </View>
          </View>
        ) : null}

        <TouchableOpacity
          onPress={() => dispatch(logout())}
          accessibilityRole="button"
          accessibilityLabel="Log out"
          style={{
            marginTop: 6,
            height: 52,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: '#FECACA',
            backgroundColor: '#FFFFFF',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
          }}
        >
          <IconLogout size={20} color="#B91C1C" />
          <AppText variant="body-semibold" style={{ fontSize: 15, color: '#B91C1C' }}>
            Log out
          </AppText>
        </TouchableOpacity>
      </ScrollView>
      <LegalModal doc={legalDoc} onClose={() => setLegalDoc(null)} />
    </SafeAreaView>
  );
}
