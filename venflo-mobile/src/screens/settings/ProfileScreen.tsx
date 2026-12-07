import { useEffect, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
  type TextInputProps,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { updateProfileAsync } from '../../store/authSlice';
import AppText from '../../components/AppText';
import Banner from '../../components/Banner';
import LegalModal from '../../components/LegalModal';
import PlannerAvatar, { plannerAvatars, findPlannerAvatar } from '../../components/PlannerAvatar';
import { IconArrowLeft, IconCheck } from '../../components/icons/Icons';
import { formatDate } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import { useTheme } from '../../theme/ThemeProvider';
import type { SettingsStackParamList } from '../../navigation/types';

const PAGE_BG = '#F3F5FA';
const TEXT_PRIMARY = '#0F172A';
const TEXT_SECONDARY = '#475569';
const DIVIDER = '#EEF1F6';
const INPUT_BORDER = '#CBD5E1';

const CARD_STYLE = {
  backgroundColor: '#FFFFFF',
  borderRadius: 18,
  shadowColor: '#0F172A',
  shadowOpacity: 0.06,
  shadowRadius: 2,
  shadowOffset: { width: 0, height: 1 },
  elevation: 1,
} as const;

function Field({
  label,
  value,
  onChangeText,
  keyboardType,
  autoCapitalize,
  autoComplete,
  autoCorrect,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  keyboardType?: TextInputProps['keyboardType'];
  autoCapitalize?: TextInputProps['autoCapitalize'];
  autoComplete?: TextInputProps['autoComplete'];
  autoCorrect?: boolean;
}) {
  const { palette } = useTheme();
  const [focused, setFocused] = useState(false);

  return (
    <View style={{ gap: 6 }}>
      <AppText variant="body-semibold" style={{ fontSize: 13, color: '#334155' }}>
        {label}
      </AppText>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        autoComplete={autoComplete}
        autoCorrect={autoCorrect}
        style={{
          height: 48,
          borderRadius: 12,
          borderWidth: focused ? 2 : 1,
          borderColor: focused ? palette.blue : INPUT_BORDER,
          backgroundColor: '#FFFFFF',
          paddingHorizontal: 14,
          fontFamily: 'Inter_400Regular',
          fontSize: 15,
          color: TEXT_PRIMARY,
        }}
      />
    </View>
  );
}

function InfoRow({
  label,
  first,
  children,
}: {
  label: string;
  first?: boolean;
  children: ReactNode;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        paddingVertical: 14,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: DIVIDER,
      }}
    >
      <AppText style={{ fontSize: 14, color: TEXT_SECONDARY }}>{label}</AppText>
      <View style={{ flexShrink: 0 }}>{children}</View>
    </View>
  );
}

export default function ProfileScreen() {
  const dispatch = useAppDispatch();
  const navigation = useNavigation<NavigationProp<SettingsStackParamList>>();
  const currentUser = useAppSelector((state) => state.auth.currentUser);
  const prefs = useDateTimePrefs();
  const { palette } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  const [avatarId, setAvatarId] = useState(findPlannerAvatar(currentUser?.User_Avatar)?.id || plannerAvatars[0].id);
  const [firstName, setFirstName] = useState(currentUser?.User_FirstName ?? '');
  const [lastName, setLastName] = useState(currentUser?.User_LastName ?? '');
  const [email, setEmail] = useState(currentUser?.User_Email ?? '');
  const [company, setCompany] = useState(currentUser?.User_Company ?? '');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [legalDoc, setLegalDoc] = useState<'terms' | 'privacy' | null>(null);

  useEffect(() => {
    if (!currentUser) return;
    setAvatarId(findPlannerAvatar(currentUser.User_Avatar)?.id || plannerAvatars[0].id);
    setFirstName(currentUser.User_FirstName ?? '');
    setLastName(currentUser.User_LastName ?? '');
    setEmail(currentUser.User_Email ?? '');
    setCompany(currentUser.User_Company ?? '');
  }, [currentUser?.User_ID, currentUser?.User_Avatar, currentUser?.User_FirstName, currentUser?.User_LastName, currentUser?.User_Email, currentUser?.User_Company]);

  const isPremium = currentUser?.User_Tier === 'premium';
  const selectedAvatar = findPlannerAvatar(avatarId);
  const stackNames = width < 340;

  const gridWidth = width - 40 - 32;
  const cellWidth = (gridWidth - 3 * 4) / 4;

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
    <SafeAreaView className="flex-1" style={{ backgroundColor: PAGE_BG }} edges={['top']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: 20 }}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={8}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -8 }}
        >
          <IconArrowLeft size={24} color={palette.blue} />
        </TouchableOpacity>
        <AppText variant="display" style={{ marginLeft: 6, fontSize: 24, color: TEXT_PRIMARY }}>
          Profile
        </AppText>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 20, paddingTop: 14, paddingBottom: insets.bottom + 16, gap: 14 }}
        keyboardShouldPersistTaps="handled"
      >
        {saved ? <Banner tone="success" message="Profile saved." onDismiss={() => setSaved(false)} /> : null}
        {error ? <Banner tone="error" message={error} onDismiss={() => setError('')} /> : null}

        <View style={[CARD_STYLE, { padding: 16, gap: 14 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <View
              accessible={false}
              importantForAccessibility="no-hide-descendants"
              style={{ width: 64, height: 64, borderRadius: 32, overflow: 'hidden' }}
            >
              <PlannerAvatar avatarId={avatarId} size={64} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <AppText variant="body-semibold" style={{ fontSize: 16, color: TEXT_PRIMARY }}>
                Choose your planner avatar
              </AppText>
              <AppText style={{ marginTop: 2, fontSize: 13, color: TEXT_SECONDARY }}>
                {selectedAvatar?.name}
              </AppText>
            </View>
          </View>

          <View
            accessibilityRole="list"
            style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 4, rowGap: 6 }}
          >
            {plannerAvatars.map((avatar) => {
              const selected = avatarId === avatar.id;
              return (
                <Pressable
                  key={avatar.id}
                  accessibilityRole="button"
                  accessibilityLabel={avatar.name}
                  accessibilityState={{ selected, disabled: saving }}
                  disabled={saving}
                  onPress={() => {
                    setAvatarId(avatar.id);
                    setSaved(false);
                  }}
                  style={{
                    width: cellWidth,
                    minHeight: 96,
                    borderRadius: 14,
                    borderWidth: 2,
                    borderColor: selected ? palette.blue : 'transparent',
                    backgroundColor: selected ? '#EEF1FB' : 'transparent',
                    alignItems: 'center',
                    paddingVertical: 8,
                    paddingHorizontal: 2,
                    gap: 4,
                  }}
                >
                  <View
                    accessible={false}
                    importantForAccessibility="no-hide-descendants"
                    style={{ width: 52, height: 52, position: 'relative' }}
                  >
                    <View style={{ width: 52, height: 52, borderRadius: 26, overflow: 'hidden' }}>
                      <PlannerAvatar avatarId={avatar.id} size={52} />
                    </View>
                    {selected ? (
                      <View
                        style={{
                          position: 'absolute',
                          top: -6,
                          right: -6,
                          width: 20,
                          height: 20,
                          borderRadius: 10,
                          backgroundColor: palette.blue,
                          borderWidth: 2,
                          borderColor: '#FFFFFF',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <IconCheck size={12} color="#FFFFFF" />
                      </View>
                    ) : null}
                  </View>
                  <AppText
                    variant="body-semibold"
                    numberOfLines={2}
                    style={{ fontSize: 12, lineHeight: 15, textAlign: 'center', color: TEXT_PRIMARY }}
                  >
                    {avatar.name}
                  </AppText>
                  {selected ? (
                    <AppText variant="body-semibold" style={{ fontSize: 11, color: palette.blue }}>
                      Selected
                    </AppText>
                  ) : null}
                </Pressable>
              );
            })}
          </View>

          <AppText style={{ fontSize: 12, lineHeight: 17, color: TEXT_SECONDARY }}>
            Save changes to use your avatar on web and mobile.
          </AppText>
        </View>

        <View style={{ marginTop: 4, gap: 14 }}>
          <View style={{ flexDirection: stackNames ? 'column' : 'row', gap: 12 }}>
            <View style={stackNames ? undefined : { flex: 1, minWidth: 0 }}>
              <Field
                label="First name"
                value={firstName}
                onChangeText={setFirstName}
                autoComplete="given-name"
              />
            </View>
            <View style={stackNames ? undefined : { flex: 1, minWidth: 0 }}>
              <Field
                label="Last name"
                value={lastName}
                onChangeText={setLastName}
                autoComplete="family-name"
              />
            </View>
          </View>
          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
          />
          <Field
            label="Company"
            value={company}
            onChangeText={setCompany}
            autoComplete="off"
          />
        </View>

        <TouchableOpacity
          onPress={handleSave}
          disabled={saving}
          accessibilityRole="button"
          accessibilityLabel="Save changes"
          accessibilityState={{ disabled: saving, busy: saving }}
          style={{
            marginTop: 2,
            height: 52,
            borderRadius: 14,
            backgroundColor: palette.blue,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: saving ? 0.5 : 1,
          }}
        >
          {saving ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <AppText variant="body-semibold" style={{ fontSize: 15, color: '#FFFFFF' }}>
              Save changes
            </AppText>
          )}
        </TouchableOpacity>

        <View style={{ gap: 10 }}>
          <AppText
            variant="body-semibold"
            style={{
              marginLeft: 4,
              fontSize: 12,
              letterSpacing: 0.96,
              color: TEXT_SECONDARY,
              textTransform: 'uppercase',
            }}
          >
            Account
          </AppText>
          <View style={[CARD_STYLE, { paddingVertical: 2, paddingHorizontal: 16 }]}>
            <InfoRow label="Plan" first>
              <View
                style={{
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
                  {isPremium ? 'Premium' : 'Free tier'}
                </AppText>
              </View>
            </InfoRow>
            <InfoRow label="Member since">
              <AppText variant="body-semibold" style={{ fontSize: 14, color: TEXT_PRIMARY }}>
                {formatDate(currentUser?.User_CreatedAt, prefs)}
              </AppText>
            </InfoRow>
            <InfoRow label="Last login">
              <AppText variant="body-semibold" style={{ fontSize: 14, color: TEXT_PRIMARY }}>
                {formatDate(currentUser?.User_LastLogin, prefs)}
              </AppText>
            </InfoRow>
          </View>

          <View style={[CARD_STYLE, { padding: 16, gap: 12 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <AppText variant="body-semibold" style={{ fontSize: 14, color: TEXT_PRIMARY }}>
                Terms &amp; Policies
              </AppText>
              {currentUser?.User_TermsVersion ? (
                <AppText variant="mono" tone="soft" style={{ fontSize: 11 }}>
                  Accepted {currentUser.User_TermsVersion}
                </AppText>
              ) : null}
            </View>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <TouchableOpacity
                onPress={() => setLegalDoc('terms')}
                accessibilityRole="button"
                accessibilityLabel="Open Terms & Conditions"
                style={{
                  borderWidth: 1,
                  borderColor: '#E2E5EE',
                  backgroundColor: '#FFFFFF',
                  borderRadius: 8,
                  paddingHorizontal: 12,
                  paddingVertical: 7,
                }}
              >
                <AppText variant="body-semibold" style={{ fontSize: 12, color: '#0E1740' }}>
                  Terms &amp; Conditions
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setLegalDoc('privacy')}
                accessibilityRole="button"
                accessibilityLabel="Open Privacy Policy"
                style={{
                  borderWidth: 1,
                  borderColor: '#E2E5EE',
                  backgroundColor: '#FFFFFF',
                  borderRadius: 8,
                  paddingHorizontal: 12,
                  paddingVertical: 7,
                }}
              >
                <AppText variant="body-semibold" style={{ fontSize: 12, color: TEXT_SECONDARY }}>
                  Privacy Policy
                </AppText>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        <View style={{ marginHorizontal: 4 }}>
          <AppText style={{ fontSize: 13, lineHeight: 20, color: TEXT_SECONDARY }}>
            Profile details are shared with venflo-web. Password and two-factor settings are managed there.
          </AppText>
        </View>
      </ScrollView>

      <LegalModal doc={legalDoc} onClose={() => setLegalDoc(null)} />
    </SafeAreaView>
  );
}
