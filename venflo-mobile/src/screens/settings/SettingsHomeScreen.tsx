import { useState } from 'react';
import { ScrollView, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { logout, upgradeTierAsync } from '../../store/authSlice';
import AppText from '../../components/AppText';
import Card from '../../components/Card';
import PrimaryButton from '../../components/PrimaryButton';
import SectionHeader from '../../components/SectionHeader';
import { IconChevronRight, IconLogout, IconSliders, IconUserProfile } from '../../components/icons/Icons';
import { useTheme } from '../../theme/ThemeProvider';
import type { SettingsStackParamList } from '../../navigation/types';

export default function SettingsHomeScreen() {
  const dispatch = useAppDispatch();
  const navigation = useNavigation<NavigationProp<SettingsStackParamList>>();
  const currentUser = useAppSelector((state) => state.auth.currentUser);
  const { palette } = useTheme();
  const [upgrading, setUpgrading] = useState(false);

  const isPremium = currentUser?.User_Tier === 'premium';
  const initials = `${currentUser?.User_FirstName?.[0] ?? ''}${currentUser?.User_LastName?.[0] ?? ''}`.toUpperCase() || 'V';

  const handleUpgrade = async () => {
    setUpgrading(true);
    try {
      await dispatch(upgradeTierAsync()).unwrap();
    } finally {
      setUpgrading(false);
    }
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

        {!isPremium ? (
          <>
            <SectionHeader title="Plan" />
            <Card className="p-4">
              <AppText variant="body-semibold" className="text-[13.5px]">
                Free tier limits
              </AppText>
              <AppText tone="soft" className="mt-1 text-[12px] leading-relaxed">
                2 active projects, standard assets, no simulation, no AI auto-fix, no BFP audit export. Upgrade to unlock the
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
        <View className="mt-3 flex-row items-center justify-center">
          <IconLogout size={13} color="#6B7280" />
          <AppText tone="soft" className="ml-1.5 text-[10.5px]">
            Signed in as {currentUser?.User_Type}
          </AppText>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
