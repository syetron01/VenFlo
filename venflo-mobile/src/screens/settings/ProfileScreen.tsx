import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { updateProfileAsync } from '../../store/authSlice';
import AppText from '../../components/AppText';
import Banner from '../../components/Banner';
import Card from '../../components/Card';
import FormField from '../../components/FormField';
import PrimaryButton from '../../components/PrimaryButton';
import SectionHeader from '../../components/SectionHeader';
import { formatDate } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';

export default function ProfileScreen() {
  const dispatch = useAppDispatch();
  const currentUser = useAppSelector((state) => state.auth.currentUser);
  const prefs = useDateTimePrefs();

  const [firstName, setFirstName] = useState(currentUser?.User_FirstName ?? '');
  const [lastName, setLastName] = useState(currentUser?.User_LastName ?? '');
  const [email, setEmail] = useState(currentUser?.User_Email ?? '');
  const [company, setCompany] = useState(currentUser?.User_Company ?? '');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  const isPremium = currentUser?.User_Tier === 'premium';

  const handleSave = async () => {
    setSaving(true);
    setSaved(false);
    setError('');
    try {
      await dispatch(
        updateProfileAsync({
          User_FirstName: firstName.trim(),
          User_LastName: lastName.trim(),
          User_Email: email.trim(),
          User_Company: company.trim(),
        })
      ).unwrap();
      setSaved(true);
    } catch (err) {
      setError(typeof err === 'string' ? err : 'Could not save your profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-venflo-bg" edges={['bottom']}>
      <ScrollView className="flex-1" contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
        {saved ? <Banner tone="success" message="Profile saved." onDismiss={() => setSaved(false)} /> : null}
        {error ? <Banner tone="error" message={error} onDismiss={() => setError('')} /> : null}

        <FormField label="First name" value={firstName} onChangeText={setFirstName} autoComplete="given-name" />
        <FormField label="Last name" value={lastName} onChangeText={setLastName} autoComplete="family-name" />
        <FormField
          label="Email"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
        />
        <FormField label="Company" value={company} onChangeText={setCompany} autoComplete="organization" />

        <PrimaryButton label="Save changes" busy={saving} onPress={handleSave} />

        <SectionHeader title="Account" />
        <Card className="p-4">
          <InfoRow label="Role" value={currentUser?.User_Type ?? '—'} />
          <InfoRow label="Plan" value={isPremium ? 'Premium' : 'Free tier'} />
          <InfoRow label="Member since" value={formatDate(currentUser?.User_CreatedAt, prefs)} />
          <InfoRow label="Last login" value={formatDate(currentUser?.User_LastLogin, prefs)} last />
        </Card>

        <View className="mt-4">
          <AppText tone="soft" className="text-[11px] leading-relaxed">
            Profile details are shared with venflo-web. Password and two-factor settings are managed there.
          </AppText>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function InfoRow({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <View className={`flex-row items-center justify-between py-2.5 ${last ? '' : 'border-b border-venflo-border'}`}>
      <AppText tone="soft" className="text-[12px]">
        {label}
      </AppText>
      <AppText variant="body-semibold" className="text-[12.5px] capitalize">
        {value}
      </AppText>
    </View>
  );
}
