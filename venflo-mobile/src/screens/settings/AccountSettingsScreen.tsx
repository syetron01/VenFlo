import { useState } from 'react';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { AppTabParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { logout, updateProfileAsync, upgradeTierAsync } from '../../store/authSlice';
import FormField from '../../components/FormField';
import PrimaryButton from '../../components/PrimaryButton';

type Props = BottomTabScreenProps<AppTabParamList, 'SettingsTab'>;

export default function AccountSettingsScreen(_props: Props) {
  const dispatch = useAppDispatch();
  const currentUser = useAppSelector((state) => state.auth.currentUser);

  const [firstName, setFirstName] = useState(currentUser?.User_FirstName ?? '');
  const [lastName, setLastName] = useState(currentUser?.User_LastName ?? '');
  const [company, setCompany] = useState(currentUser?.User_Company ?? '');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [upgrading, setUpgrading] = useState(false);

  const isPremium = currentUser?.User_Tier === 'premium';

  const handleSave = async () => {
    setSaving(true);
    setSaved(false);
    try {
      await dispatch(updateProfileAsync({ User_FirstName: firstName, User_LastName: lastName, User_Company: company })).unwrap();
      setSaved(true);
    } finally {
      setSaving(false);
    }
  };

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
      <ScrollView className="flex-1 px-5" contentContainerStyle={{ paddingTop: 20, paddingBottom: 40 }}>
        <Text className="mb-5 text-[20px] font-bold text-venflo-text">Account Settings</Text>

        <View className="mb-5 flex-row items-center justify-between rounded-xl border border-venflo-border bg-white p-4">
          <View>
            <Text className="text-[13px] font-bold text-venflo-text">{currentUser?.User_Email}</Text>
            <Text className={`mt-1 text-[11px] font-bold uppercase tracking-wide ${isPremium ? 'text-venflo-green' : 'text-venflo-text-soft'}`}>
              {isPremium ? 'Premium' : 'Free tier'}
            </Text>
          </View>
          {!isPremium ? (
            <PrimaryButton label={upgrading ? 'Upgrading…' : 'Upgrade'} busy={upgrading} onPress={handleUpgrade} className="px-4 py-2.5" />
          ) : null}
        </View>

        <FormField label="First name" value={firstName} onChangeText={setFirstName} />
        <FormField label="Last name" value={lastName} onChangeText={setLastName} />
        <FormField label="Company" value={company} onChangeText={setCompany} />

        {saved ? <Text className="mb-3 text-[12px] font-semibold text-venflo-green">Saved.</Text> : null}
        <PrimaryButton label="Save changes" busy={saving} onPress={handleSave} />

        <View className="mt-6 rounded-xl border border-venflo-border bg-white p-4">
          <Text className="text-[13px] font-semibold text-venflo-text">Two-factor authentication</Text>
          <Text className="mt-1 text-[11.5px] text-venflo-text-soft">Coming soon.</Text>
        </View>

        <PrimaryButton label="Log out" variant="secondary" className="mt-8" onPress={() => dispatch(logout())} />
      </ScrollView>
    </SafeAreaView>
  );
}
