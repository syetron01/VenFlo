import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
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
import PlannerAvatar, { plannerAvatars, findPlannerAvatar } from '../../components/PlannerAvatar';
import { useTheme } from '../../theme/ThemeProvider';

export default function ProfileScreen() {
  const dispatch = useAppDispatch();
  const currentUser = useAppSelector((state) => state.auth.currentUser);
  const prefs = useDateTimePrefs();
  const { palette } = useTheme();
  const [avatarId, setAvatarId] = useState(findPlannerAvatar(currentUser?.User_Avatar)?.id || plannerAvatars[0].id);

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
          User_Avatar: avatarId,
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

        <Card className="mb-5 p-4">
          <View className="mb-4 flex-row items-center gap-3">
            <PlannerAvatar avatarId={avatarId} size={64} />
            <View className="flex-1">
              <AppText variant="body-bold">Choose your planner avatar</AppText>
              <AppText tone="soft" className="mt-1 text-[12px]">{findPlannerAvatar(avatarId)?.name}</AppText>
            </View>
          </View>
          <View accessibilityRole="list" className="flex-row flex-wrap justify-between gap-y-3">
            {plannerAvatars.map((avatar) => <Pressable key={avatar.id} accessibilityRole="button"
              accessibilityLabel={`Choose ${avatar.name}`} accessibilityState={{ selected: avatarId === avatar.id, disabled: saving }}
              disabled={saving} onPress={() => { setAvatarId(avatar.id); setSaved(false); }}
              style={{ width: '24%', borderWidth: 2, borderColor: avatarId === avatar.id ? palette.blue : 'transparent',
                borderRadius: 12, alignItems: 'center', paddingVertical: 8, backgroundColor: avatarId === avatar.id ? palette.blueTint : 'transparent' }}>
              <PlannerAvatar avatarId={avatar.id} size={48} />
              <AppText className="mt-2 text-center text-[10px]" variant="body-semibold">{avatar.name}</AppText>
              {avatarId === avatar.id ? <AppText style={{ color: palette.blue }} className="text-[10px]">Selected</AppText> : null}
            </Pressable>)}
          </View>
          <AppText tone="soft" className="mt-3 text-[11px]">Save changes to use your avatar on web and mobile.</AppText>
        </Card>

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
