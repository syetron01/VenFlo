import { useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { AuthStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { loginUser } from '../../store/authSlice';
import AuthShell from '../../components/AuthShell';
import FormField from '../../components/FormField';
import PrimaryButton from '../../components/PrimaryButton';
import AppText from '../../components/AppText';
import Banner from '../../components/Banner';

type Props = NativeStackScreenProps<AuthStackParamList, 'Login'>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const FACTS = [
  { term: 'Governing code', value: 'RA 9514 · RIRR 2019' },
  { term: 'Sheet', value: 'A-01 / ACCESS', sheet: true },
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

  const handleSubmit = async () => {
    setServerError('');
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) return;

    try {
      await dispatch(loginUser({ email: email.trim(), password })).unwrap();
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
    </AuthShell>
  );
}
