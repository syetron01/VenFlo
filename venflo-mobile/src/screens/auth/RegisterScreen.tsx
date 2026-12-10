import { useRef, useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Switch, TextInput, View } from 'react-native';
import type { AuthStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { registerUser } from '../../store/authSlice';
import AuthShell from '../../components/AuthShell';
import FormField from '../../components/FormField';
import PrimaryButton from '../../components/PrimaryButton';
import AppText from '../../components/AppText';
import Banner from '../../components/Banner';
import LegalModal, { useLegalDocuments } from '../../components/LegalModal';
import { useTheme } from '../../theme/ThemeProvider';
import { getEmailValidationError, sanitizeEmailInput } from '../../utils/emailValidation';

type Props = NativeStackScreenProps<AuthStackParamList, 'Register'>;

const MIDDLE_INITIAL_RE = /^[A-Za-z]{1,2}\.?$/;
const SUFFIX_RE = /^[A-Za-z0-9.\- ]{1,10}$/;
const MIN_PASSWORD = 8;

function formatMiddleInitial(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return '';
  const letters = cleaned.replace(/\.+$/, '').toUpperCase();
  return letters ? `${letters}.` : '';
}

interface Values {
  firstName: string;
  middleInitial: string;
  lastName: string;
  suffix: string;
  email: string;
  password: string;
  confirm: string;
}

type Errors = Partial<Record<keyof Values | 'terms', string>>;

export default function RegisterScreen({ navigation }: Props) {
  const dispatch = useAppDispatch();
  const busy = useAppSelector((state) => state.auth.status) === 'loading';
  const { palette } = useTheme();

  const middleInitialRef = useRef<TextInput>(null);
  const lastNameRef = useRef<TextInput>(null);
  const suffixRef = useRef<TextInput>(null);
  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const confirmRef = useRef<TextInput>(null);

  const [values, setValues] = useState<Values>({
    firstName: '',
    middleInitial: '',
    lastName: '',
    suffix: '',
    email: '',
    password: '',
    confirm: '',
  });
  const [agreed, setAgreed] = useState(false);
  const [legalDoc, setLegalDoc] = useState<'terms' | 'privacy' | null>(null);
  const { termsVersion } = useLegalDocuments();
  const [errors, setErrors] = useState<Errors>({});
  const [emailTouched, setEmailTouched] = useState(false);
  const [serverError, setServerError] = useState('');

  const validate = (v: Values, consent: boolean): Errors => {
    const next: Errors = {};
    if (!v.firstName.trim()) next.firstName = 'Required.';
    if (!v.lastName.trim()) next.lastName = 'Required.';
    const mi = v.middleInitial.trim();
    if (mi && !MIDDLE_INITIAL_RE.test(mi)) next.middleInitial = 'Use 1–2 letters.';
    const suf = v.suffix.trim();
    if (suf && !SUFFIX_RE.test(suf)) next.suffix = 'Use letters or numerals.';
    const emailError = getEmailValidationError(v.email);
    if (emailError) next.email = emailError;
    if (!v.password) next.password = 'Choose a password.';
    else if (v.password.length < MIN_PASSWORD) next.password = `Use at least ${MIN_PASSWORD} characters.`;
    if (!v.confirm) next.confirm = 'Type the password again.';
    else if (v.confirm !== v.password) next.confirm = 'The two passwords do not match.';
    if (!consent) next.terms = 'Agree to the terms to create an account.';
    return next;
  };

  const set = (key: keyof Values) => (text: string) => {
    const value = key === 'email' ? sanitizeEmailInput(text) : text;
    setValues((prev) => ({ ...prev, [key]: value }));
    if (serverError) setServerError('');
    if (key === 'email' && emailTouched) {
      setErrors((prev) => ({ ...prev, email: getEmailValidationError(value) ?? undefined }));
    } else if (errors[key]) {
      setErrors((prev) => ({ ...prev, [key]: undefined }));
    }
  };

  const handleEmailBlur = () => {
    setEmailTouched(true);
    setErrors((prev) => ({ ...prev, email: getEmailValidationError(values.email) ?? undefined }));
  };

  const handleSubmit = async () => {
    setServerError('');
    const found = validate(values, agreed);
    setErrors(found);
    if (Object.keys(found).length) return;

    try {
      const formattedMi = formatMiddleInitial(values.middleInitial);
      const firstNameWithMi = formattedMi
        ? `${values.firstName.trim()} ${formattedMi}`
        : values.firstName.trim();
      const trimmedSuffix = values.suffix.trim();
      const lastNameWithSuffix = trimmedSuffix
        ? `${values.lastName.trim()} ${trimmedSuffix}`
        : values.lastName.trim();
      await dispatch(
        registerUser({
          firstName: firstNameWithMi,
          lastName: lastNameWithSuffix,
          email: values.email.trim(),
          password: values.password,
          termsVersion,
        })
      ).unwrap();
      navigation.navigate('Login', { registeredEmail: values.email.trim() });
    } catch (err) {
      const message = typeof err === 'string' ? err : err instanceof Error && err.message ? err.message : 'We could not create the account. Try again.';
      setServerError(message);
      if (/already exists|already registered/i.test(message)) {
        setErrors((prev) => ({ ...prev, email: message }));
      }
    }
  };

  const passwordValid = values.password.length >= MIN_PASSWORD;
  const matches = values.confirm.length > 0 && values.confirm === values.password;

  return (
    <AuthShell
      title="Create your account"
      subtitle="Start capturing venues and checking RA 9514 safety in minutes."
      onBack={() => navigation.navigate('Landing')}
      actionLabel="Log in"
      onActionPress={() => navigation.navigate('Login')}
    >
      {serverError ? <Banner tone="error" message={serverError} onDismiss={() => setServerError('')} /> : null}

      <View className="flex-row gap-3">
        <View className="flex-1">
          <FormField
            label="First name"
            autoComplete="given-name"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => lastNameRef.current?.focus()}
            value={values.firstName}
            onChangeText={set('firstName')}
            error={errors.firstName}
          />
        </View>
        <View className="flex-1">
          <FormField
            ref={lastNameRef}
            label="Last name"
            autoComplete="family-name"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => middleInitialRef.current?.focus()}
            value={values.lastName}
            onChangeText={set('lastName')}
            error={errors.lastName}
          />
        </View>
      </View>

      <View className="flex-row gap-3">
        <View className="flex-1">
          <FormField
            ref={middleInitialRef}
            label="M.I"
            accessibilityLabel="Middle initial"
            autoCapitalize="characters"
            autoComplete="additional-name"
            maxLength={3}
            placeholder="Optional (e.g. A.)"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => suffixRef.current?.focus()}
            value={values.middleInitial}
            onChangeText={set('middleInitial')}
            error={errors.middleInitial}
          />
        </View>
        <View className="flex-1">
          <FormField
            ref={suffixRef}
            label="Suffix"
            autoCapitalize="words"
            autoComplete="honorific-suffix"
            maxLength={10}
            placeholder="Optional (e.g. Jr.)"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => emailRef.current?.focus()}
            value={values.suffix}
            onChangeText={set('suffix')}
            error={errors.suffix}
          />
        </View>
      </View>

      <FormField
        ref={emailRef}
        label="Work email"
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordRef.current?.focus()}
        placeholder="you@company.com"
        value={values.email}
        onChangeText={set('email')}
        onBlur={handleEmailBlur}
        error={errors.email}
      />
      <FormField
        ref={passwordRef}
        label="Password"
        secureTextEntry
        autoComplete="new-password"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => confirmRef.current?.focus()}
        placeholder={`${MIN_PASSWORD}+ characters`}
        value={values.password}
        onChangeText={set('password')}
        error={errors.password}
      />
      {passwordValid && !errors.password ? (
        <AppText tone="green" className="-mt-2 mb-3 text-[11.5px]">
          At least {MIN_PASSWORD} characters ✓
        </AppText>
      ) : null}

      <FormField
        ref={confirmRef}
        label="Confirm password"
        secureTextEntry
        autoComplete="new-password"
        returnKeyType="done"
        onSubmitEditing={handleSubmit}
        value={values.confirm}
        onChangeText={set('confirm')}
        error={errors.confirm}
      />
      {matches ? (
        <AppText tone="green" className="-mt-2 mb-3.5 text-[11.5px]">
          Passwords match ✓
        </AppText>
      ) : null}

      <View className="mb-2 flex-row items-center justify-between rounded-2xl border border-venflo-border bg-venflo-gray-50 px-3.5 py-3">
        <AppText className="mr-3 flex-1 text-[12.5px] leading-snug text-venflo-text">
          I agree to the{' '}
          <AppText
            variant="body-semibold"
            style={{ color: palette.blue, textDecorationLine: 'underline' }}
            onPress={() => setLegalDoc('terms')}
          >
            Terms &amp; Conditions
          </AppText>{' '}
          and{' '}
          <AppText
            variant="body-semibold"
            style={{ color: palette.blue, textDecorationLine: 'underline' }}
            onPress={() => setLegalDoc('privacy')}
          >
            Privacy Policy
          </AppText>
          .
        </AppText>
        <Switch
          value={agreed}
          onValueChange={(next) => {
            setAgreed(next);
            if (next && errors.terms) setErrors((prev) => ({ ...prev, terms: undefined }));
          }}
          trackColor={{ true: palette.blue, false: '#CDD1DC' }}
        />
      </View>
      {errors.terms ? (
        <AppText tone="red" className="mb-3.5 text-[12px]">
          {errors.terms}
        </AppText>
      ) : (
        <View className="mb-3.5" />
      )}

      <PrimaryButton label="Create account" busy={busy} onPress={handleSubmit} className="h-[52px] rounded-2xl" />
      <LegalModal doc={legalDoc} onClose={() => setLegalDoc(null)} />
    </AuthShell>
  );
}
