import { useEffect, useRef, useState } from 'react';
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
import { IconCheck } from '../../components/icons/Icons';
import { useTheme } from '../../theme/ThemeProvider';
import type { BlockedAccountInfo } from '../../api/types';

type Props = NativeStackScreenProps<AuthStackParamList, 'Login'>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const DEMO_ACCOUNTS = [
  { label: 'Maria Santos', tag: 'Premium', email: 'planner@venflo.com', password: 'password123' },
  { label: 'Juan Dela Cruz', tag: 'Free', email: 'free@venflo.com', password: 'password123' },
];

export default function LoginScreen({ navigation, route }: Props) {
  const dispatch = useAppDispatch();
  const busy = useAppSelector((state) => state.auth.status) === 'loading';
  const { palette } = useTheme();
  const passwordRef = useRef<TextInput>(null);
  const registeredEmail = route.params?.registeredEmail;

  const [email, setEmail] = useState(registeredEmail ?? '');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [serverError, setServerError] = useState('');
  const [registeredNotice, setRegisteredNotice] = useState(Boolean(registeredEmail));
  const [resetStatus, setResetStatus] = useState<{ tone: 'success' | 'info' | 'error'; message: string } | null>(null);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [loginBlockedInfo, setLoginBlockedInfo] = useState<BlockedAccountInfo | null>(null);

  useEffect(() => {
    if (registeredEmail) {
      setEmail(registeredEmail);
      setRegisteredNotice(true);
    }
  }, [registeredEmail]);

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
    setRegisteredNotice(false);
    setResetStatus(null);
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) return;

    try {
      await dispatch(loginUser({ email: email.trim(), password, remember })).unwrap();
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
    setResetStatus(null);
    const target = email.trim();
    if (!target || !EMAIL_RE.test(target)) {
      setErrors((prev) => ({ ...prev, email: 'Enter your email address first.' }));
      return;
    }
    if (!isFirebaseConfigured) {
      setResetStatus({
        tone: 'info',
        message: 'Password reset activates when EXPO_PUBLIC_FIREBASE_* is configured.',
      });
      return;
    }
    setResetBusy(true);
    try {
      await firebaseResetPassword(target);
      setResetStatus({
        tone: 'success',
        message: `If an account exists for ${target}, a password reset link has been sent.`,
      });
    } catch (err) {
      setResetStatus({
        tone: 'error',
        message: extractError(err, 'Could not send reset email.'),
      });
    } finally {
      setResetBusy(false);
    }
  };

  const applyDemo = (acct: (typeof DEMO_ACCOUNTS)[number]) => {
    setErrors({});
    setServerError('');
    setRegisteredNotice(false);
    setResetStatus(null);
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
      {registeredNotice && !serverError ? (
        <Banner
          tone="success"
          message="Account created! Sign in with your email and password to continue."
          onDismiss={() => setRegisteredNotice(false)}
        />
      ) : null}
      {serverError ? <Banner tone="error" message={serverError} onDismiss={() => setServerError('')} /> : null}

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
          if (resetStatus) setResetStatus(null);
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

      <View className="mb-5 flex-row items-center justify-between" style={{ gap: 10 }}>
        <TouchableOpacity
          onPress={() => setRemember((value) => !value)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: remember }}
          accessibilityLabel="Keep me signed in on this device"
          activeOpacity={0.8}
          className="flex-row items-center"
          style={{ gap: 10, flexShrink: 1 }}
        >
          <View
            style={{
              width: 20,
              height: 20,
              borderRadius: 5,
              borderWidth: remember ? 0 : 1.5,
              borderColor: '#CBD5E1',
              backgroundColor: remember ? palette.blue : '#FFFFFF',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {remember ? <IconCheck size={13} color="#FFFFFF" /> : null}
          </View>
          <AppText className="flex-1 text-[12.5px] leading-snug" style={{ color: '#334155' }}>
            Keep me signed in on this device
          </AppText>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => {
            setResetOpen((open) => !open);
            setResetStatus(null);
          }}
          accessibilityRole="button"
          accessibilityLabel="Forgot password?"
          accessibilityState={{ expanded: resetOpen }}
          hitSlop={8}
        >
          <AppText variant="body-semibold" tone="blue" className="text-[12.5px]">
            Forgot password?
          </AppText>
        </TouchableOpacity>
      </View>

      {/* Password reset opens from the link below, so the planner enters the
          email once and confirms with "Send Reset Email" - never by pressing
          Forgot Password a second time. Same flow as the web sign-in screen. */}
      {resetOpen ? (
        <View className="mb-3 rounded-xl border border-venflo-border bg-venflo-gray-50 p-3.5">
          {isFirebaseConfigured ? (
            <>
              <AppText className="text-[12px] leading-snug" style={{ color: '#334155' }}>
                Send a Firebase password reset link to the email address entered above.
              </AppText>
              <PrimaryButton
                variant="secondary"
                label={resetBusy ? 'Sending…' : 'Send Reset Email'}
                busy={resetBusy}
                onPress={handleResetPassword}
                className="mt-3 h-[46px] rounded-xl"
              />
              {resetStatus ? (
                <Banner
                  tone={resetStatus.tone}
                  message={resetStatus.message}
                  onDismiss={() => setResetStatus(null)}
                />
              ) : null}
            </>
          ) : (
            <AppText className="text-[12px] leading-snug" style={{ color: '#334155' }}>
              Self-service password reset activates when Firebase Mobile configuration is set.
              For local dev accounts, contact your VenFlo administrator.
            </AppText>
          )}
        </View>
      ) : null}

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
