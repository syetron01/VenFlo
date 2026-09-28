import { useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { KeyboardAvoidingView, Platform, ScrollView, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { AuthStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { loginUser } from '../../store/authSlice';
import FormField from '../../components/FormField';
import PrimaryButton from '../../components/PrimaryButton';
import AppText from '../../components/AppText';
import Banner from '../../components/Banner';
import Card from '../../components/Card';
import SectionHeader from '../../components/SectionHeader';
import { BrandLogo } from '../../components/icons/Icons';
import { useTheme } from '../../theme/ThemeProvider';

type Props = NativeStackScreenProps<AuthStackParamList, 'Login'>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Seeded accounts from backend/migrations/002_seed_data.sql — one tap fills the form. */
const DEMO = [
  { email: 'planner@venflo.com', name: 'Maria Santos', role: 'Planner · Premium' },
  { email: 'free@venflo.com', name: 'Juan Dela Cruz', role: 'Planner · Free' },
  { email: 'admin@venflo.com', name: 'Carlos Reyes', role: 'Admin' },
];

export default function LoginScreen({ navigation }: Props) {
  const dispatch = useAppDispatch();
  const busy = useAppSelector((state) => state.auth.status) === 'loading';
  const { palette } = useTheme();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [serverError, setServerError] = useState('');

  const validate = () => {
    const next: { email?: string; password?: string } = {};
    if (!email.trim()) next.email = 'Enter your email address.';
    else if (!EMAIL_RE.test(email.trim())) next.email = 'That is not a valid email address.';
    if (!password) next.password = 'Enter your password.';
    return next;
  };

  const fillDemo = (account: (typeof DEMO)[number]) => {
    setEmail(account.email);
    setPassword('venflo-demo');
    setErrors({});
    setServerError('');
  };

  const handleSubmit = async () => {
    setServerError('');
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) return;

    try {
      await dispatch(loginUser({ email: email.trim() })).unwrap();
      // RootNavigator switches to the App tabs automatically once
      // isAuthenticated flips true — nothing to navigate to here.
    } catch (err) {
      setServerError(typeof err === 'string' ? err : 'We could not sign you in. Try again.');
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-venflo-bg" edges={['top', 'bottom']}>
      <View style={{ backgroundColor: palette.blue }} className="px-5 pb-8 pt-7">
        <View className="flex-row items-center gap-2.5">
          <BrandLogo size={28} color="#FFFFFF" />
          <AppText variant="display" className="text-[20px] text-white">
            VenFlo
          </AppText>
        </View>
        <AppText className="mt-2 text-[12.5px] leading-snug" style={{ color: palette.blueTint }}>
          Safety-compliant event floor planning, in your pocket.
        </AppText>
      </View>

      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView className="flex-1" contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
          <AppText variant="display" className="text-[19px]">
            Log in
          </AppText>
          <AppText tone="soft" className="mb-5 mt-1 text-[12.5px]">
            No account yet?{' '}
            <AppText variant="body-semibold" tone="blue" onPress={() => navigation.navigate('Register')}>
              Create one
            </AppText>
          </AppText>

          {serverError ? <Banner tone="error" message={serverError} onDismiss={() => setServerError('')} /> : null}

          <FormField
            label="Email"
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            placeholder="you@company.com"
            value={email}
            onChangeText={setEmail}
            error={errors.email}
          />
          <FormField
            label="Password"
            secureTextEntry
            autoComplete="current-password"
            placeholder="••••••••"
            value={password}
            onChangeText={setPassword}
            error={errors.password}
          />

          <PrimaryButton label="Log in" busy={busy} onPress={handleSubmit} className="mt-1" />

          <Card className="mt-8 p-4">
            <SectionHeader title="Demo access" />
            <AppText tone="soft" className="mb-3 text-[10.5px]">
              Dev build · password is not verified
            </AppText>
            {DEMO.map((account) => {
              const selected = email === account.email;
              return (
                <TouchableOpacity
                  key={account.email}
                  onPress={() => fillDemo(account)}
                  style={selected ? { borderColor: palette.blue, backgroundColor: palette.blueTint } : undefined}
                  className={`mb-2 rounded-xl border px-3.5 py-2.5 ${selected ? '' : 'border-venflo-border bg-white'}`}
                >
                  <AppText variant="body-bold" className="text-[13px]">
                    {account.name}
                  </AppText>
                  <AppText tone="soft" className="text-[11.5px]">
                    {account.role}
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
