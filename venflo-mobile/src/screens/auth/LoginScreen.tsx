import { useRef, useState } from 'react';
import { TextInput, TouchableOpacity, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { AuthStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { loginUser } from '../../store/authSlice';
import { firebaseResetPassword, isFirebaseConfigured } from '../../config/firebase';
import AuthShell from '../../components/AuthShell';
import FormField from '../../components/FormField';
import PrimaryButton from '../../components/PrimaryButton';
import AppText from '../../components/AppText';
import Banner from '../../components/Banner';
import AccountBlockedModal from '../../components/AccountBlockedModal';
import type { BlockedAccountInfo } from '../../api/types';

type Props = NativeStackScreenProps<AuthStackParamList, 'Login'>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const DEMO_ACCOUNTS = [
  { label: 'Maria Santos', tag: 'Premium', email: 'planner@venflo.com', password: 'password123' },
  { label: 'Juan Dela Cruz', tag: 'Free', email: 'free@venflo.com', password: 'password123' },
];

export default function LoginScreen({ navigation }: Props) {
  const dispatch = useAppDispatch();
  const busy = useAppSelector((state) => state.auth.status) === 'loading';
  const passwordRef = useRef<TextInput>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [serverError, setServerError] = useState('');
  const [resetMessage, setResetMessage] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [loginBlockedInfo, setLoginBlockedInfo] = useState<BlockedAccountInfo | null>(null);

  const validate = () => {
    const next: { email?: string; password?: string } = {};
    if (!email.trim()) next.email = 'Enter your email address.';
    else if (!EMAIL_RE.test(email.trim())) next.email = 'That is not a valid email address.';
    if (!password) next.password = 'Enter your password.';
    return next;
  };

  const extractError = (err: unknown, fallback: string) => {
    if (typeof err === 'string' && err) return err;
    if (err instanceof Error && err.message) return err.message;
    return fallback;
  };

  const handleSubmit = async () => {
    setServerError('');
    setResetMessage('');
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) return;

    try {
      await dispatch(loginUser({ email: email.trim(), password })).unwrap();
    } catch (err) {
      const blocked = (err as { blockedInfo?: BlockedAccountInfo } | null)?.blockedInfo;
      if (blocked) {
        setLoginBlockedInfo(blocked);
        return;
      }
      const message =
        typeof err === 'object' && err !== null && 'message' in err && typeof (err as { message?: unknown }).message === 'string'
          ? (err as { message: string }).message
          : extractError(err, 'We could not sign you in. Try again.');
      setServerError(message);
      if (/not a valid email/i.test(message)) {
        setErrors({ email: message });
      } else if (/incorrect email or password|wrong password|invalid credentials|too many sign-in/i.test(message)) {
        setErrors({ password: 'Check your password, or tap "Forgot password?" below.' });
      }
    }
  };

  const handleResetPassword = async () => {
    setServerError('');
    setResetMessage('');
    const target = email.trim();
    if (!target || !EMAIL_RE.test(target)) {
      setErrors((prev) => ({ ...prev, email: 'Enter your email address first.' }));
      return;
    }
    if (!isFirebaseConfigured) {
      setResetMessage('Password reset activates when EXPO_PUBLIC_FIREBASE_* is configured.');
      return;
    }
    setResetBusy(true);
    try {
      await firebaseResetPassword(target);
      setResetMessage(`If an account exists for ${target}, a password reset link has been sent.`);
    } catch (err) {
      setServerError(extractError(err, 'Could not send reset email.'));
    } finally {
      setResetBusy(false);
    }
  };

  const applyDemo = (acct: (typeof DEMO_ACCOUNTS)[number]) => {
    setErrors({});
    setServerError('');
    setResetMessage('');
    setEmail(acct.email);
    setPassword(acct.password);
  };

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to open your venues, floor plans, and safety checks."
      onBack={() => navigation.navigate('Landing')}
      actionLabel="Sign up"
      onActionPress={() => navigation.navigate('Register')}
    >
      {serverError ? <Banner tone="error" message={serverError} onDismiss={() => setServerError('')} /> : null}
      {resetMessage ? <Banner tone="info" message={resetMessage} onDismiss={() => setResetMessage('')} /> : null}

      <FormField
        label="Email"
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordRef.current?.focus()}
        placeholder="you@company.com"
        value={email}
        onChangeText={(text) => {
          setEmail(text);
          if (serverError) setServerError('');
          if (errors.email) setErrors((prev) => ({ ...prev, email: undefined }));
        }}
        error={errors.email}
      />

      <FormField
        ref={passwordRef}
        label="Password"
        secureTextEntry
        autoComplete="current-password"
        returnKeyType="done"
        onSubmitEditing={handleSubmit}
        placeholder="••••••••"
        value={password}
        onChangeText={(text) => {
          setPassword(text);
          if (serverError) setServerError('');
          if (errors.password) setErrors((prev) => ({ ...prev, password: undefined }));
        }}
        error={errors.password}
      />

      <View className="mb-4 items-end">
        <TouchableOpacity onPress={handleResetPassword} disabled={resetBusy} hitSlop={8}>
          <AppText variant="body-semibold" tone="blue" className="text-[12.5px]">
            {resetBusy ? 'Sending reset link…' : 'Forgot password?'}
          </AppText>
        </TouchableOpacity>
      </View>

      <PrimaryButton label="Log in" busy={busy} onPress={handleSubmit} className="h-[52px] rounded-2xl" />

      <View className="mt-6 border-t border-venflo-border pt-4">
        <AppText variant="mono" tone="soft" className="mb-2.5 text-[10px] uppercase tracking-wider">
          Quick demo sign-in
        </AppText>
        <View className="flex-row flex-wrap gap-2">
          {DEMO_ACCOUNTS.map((acct) => (
            <TouchableOpacity
              key={acct.email}
              onPress={() => applyDemo(acct)}
              className="flex-row items-center gap-1.5 rounded-full border border-venflo-border bg-venflo-gray-50 px-3.5 py-2"
            >
              <AppText variant="body-semibold" className="text-[12px] text-venflo-text">
                {acct.label}
              </AppText>
              <AppText variant="mono" tone="blue" className="text-[10px]">
                {acct.tag}
              </AppText>
            </TouchableOpacity>
          ))}
        </View>
      </View>
      <AccountBlockedModal
        blockedInfo={loginBlockedInfo}
        mode="login"
        onConfirm={() => setLoginBlockedInfo(null)}
      />
    </AuthShell>
  );
}
