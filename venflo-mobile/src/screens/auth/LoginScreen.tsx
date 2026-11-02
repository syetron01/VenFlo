import { useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { TouchableOpacity, View } from 'react-native';
import type { AuthStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { loginUser } from '../../store/authSlice';
import AuthShell from '../../components/AuthShell';
import FormField from '../../components/FormField';
import PrimaryButton from '../../components/PrimaryButton';
import AppText from '../../components/AppText';
import Banner from '../../components/Banner';
import { useTheme } from '../../theme/ThemeProvider';

type Props = NativeStackScreenProps<AuthStackParamList, 'Login'>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const FACTS = [
  { term: 'Governing code', value: 'RA 9514 · RIRR 2019' },
  { term: 'Sheet', value: 'A-01 / ACCESS', sheet: true },
];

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
    <AuthShell
      eyebrow="Sign in"
      sheet="Access"
      title="Pick up where the review left off."
      deck="Your floor plans, their open violations, and every simulation run are on the sheet exactly as you left them."
      facts={FACTS}
      onBrandPress={() => navigation.navigate('Landing')}
    >
      <AppText variant="display" className="text-[20px] text-venflo-text">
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

        <View className="mt-6 rounded-2xl border border-venflo-border bg-venflo-gray-50 p-4">
          <AppText className="text-[9px] font-semibold uppercase tracking-[0.14em] text-venflo-text-soft">
            Demo access
          </AppText>
          <AppText tone="soft" className="mb-3 mt-1 text-[10.5px]">
            Dev build · password is not verified
          </AppText>
          {DEMO.map((account) => {
            const selected = email === account.email;
            return (
              <TouchableOpacity
                key={account.email}
                onPress={() => fillDemo(account)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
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
        </View>
    </AuthShell>
  );
}
