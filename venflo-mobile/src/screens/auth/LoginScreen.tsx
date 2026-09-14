import { useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { AuthStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { loginUser } from '../../store/authSlice';
import FormField from '../../components/FormField';
import PrimaryButton from '../../components/PrimaryButton';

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
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView className="flex-1 px-5" contentContainerStyle={{ paddingTop: 24, paddingBottom: 40 }}>
          <Text className="text-[22px] font-bold text-venflo-text">Log in</Text>
          <Text className="mt-1 mb-6 text-[13px] text-venflo-text-soft">
            No account yet?{' '}
            <Text className="font-semibold text-venflo-blue" onPress={() => navigation.navigate('Register')}>
              Start a floor plan
            </Text>
          </Text>

          {serverError ? (
            <View className="mb-4 rounded-lg border border-venflo-red/25 bg-venflo-red-tint p-3">
              <Text className="text-[13px] font-semibold text-venflo-red">{serverError}</Text>
            </View>
          ) : null}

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

          <TouchableOpacity className="mb-5 self-end" onPress={() => navigation.navigate('ForgotPassword')}>
            <Text className="text-[12.5px] font-semibold text-venflo-blue">Forgot password?</Text>
          </TouchableOpacity>

          <PrimaryButton label="Log in" busy={busy} onPress={handleSubmit} />

          <View className="mt-8 rounded-xl border border-venflo-border bg-white p-4">
            <View className="mb-3 flex-row items-center justify-between">
              <Text className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-venflo-text-soft">
                Demo access
              </Text>
              <Text className="text-[10.5px] text-venflo-text-soft">Dev build · password not checked</Text>
            </View>
            {DEMO.map((account) => (
              <TouchableOpacity
                key={account.email}
                onPress={() => fillDemo(account)}
                className={`mb-2 rounded-lg border px-3.5 py-2.5 ${
                  email === account.email ? 'border-venflo-blue bg-venflo-blue-tint' : 'border-venflo-border bg-white'
                }`}
              >
                <Text className="text-[13px] font-bold text-venflo-text">{account.name}</Text>
                <Text className="text-[11.5px] text-venflo-text-soft">{account.role}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
