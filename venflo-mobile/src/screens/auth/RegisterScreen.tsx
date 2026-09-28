import { useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { KeyboardAvoidingView, Platform, ScrollView, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { AuthStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { registerUser } from '../../store/authSlice';
import FormField from '../../components/FormField';
import PrimaryButton from '../../components/PrimaryButton';
import AppText from '../../components/AppText';
import Banner from '../../components/Banner';
import { BrandLogo } from '../../components/icons/Icons';
import { useTheme } from '../../theme/ThemeProvider';

type Props = NativeStackScreenProps<AuthStackParamList, 'Register'>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 8;

interface Values {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  confirm: string;
}

type Errors = Partial<Record<keyof Values | 'terms', string>>;

export default function RegisterScreen({ navigation }: Props) {
  const dispatch = useAppDispatch();
  const busy = useAppSelector((state) => state.auth.status) === 'loading';
  const { palette } = useTheme();

  const [values, setValues] = useState<Values>({ firstName: '', lastName: '', email: '', password: '', confirm: '' });
  const [agreed, setAgreed] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [serverError, setServerError] = useState('');

  const validate = (v: Values, consent: boolean): Errors => {
    const next: Errors = {};
    if (!v.firstName.trim()) next.firstName = 'Required.';
    if (!v.lastName.trim()) next.lastName = 'Required.';
    if (!v.email.trim()) next.email = 'Enter your email address.';
    else if (!EMAIL_RE.test(v.email.trim())) next.email = 'That is not a valid email address.';
    if (!v.password) next.password = 'Choose a password.';
    else if (v.password.length < MIN_PASSWORD) next.password = `Use at least ${MIN_PASSWORD} characters.`;
    if (!v.confirm) next.confirm = 'Type the password again.';
    else if (v.confirm !== v.password) next.confirm = 'The two passwords do not match.';
    if (!consent) next.terms = 'Agree to the terms to create an account.';
    return next;
  };

  const set = (key: keyof Values) => (text: string) => setValues((prev) => ({ ...prev, [key]: text }));

  const handleSubmit = async () => {
    setServerError('');
    const found = validate(values, agreed);
    setErrors(found);
    if (Object.keys(found).length) return;

    try {
      await dispatch(
        registerUser({
          firstName: values.firstName.trim(),
          lastName: values.lastName.trim(),
          email: values.email.trim(),
        })
      ).unwrap();
    } catch (err) {
      setServerError(typeof err === 'string' ? err : 'We could not create the account. Try again.');
    }
  };

  const matches = values.confirm.length > 0 && values.confirm === values.password;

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
          Create an account to design compliant, crowd-ready layouts.
        </AppText>
      </View>

      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView className="flex-1" contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
          <AppText variant="display" className="text-[19px]">
            Create your account
          </AppText>
          <AppText tone="soft" className="mb-5 mt-1 text-[12.5px]">
            Already registered?{' '}
            <AppText variant="body-semibold" tone="blue" onPress={() => navigation.navigate('Login')}>
              Log in
            </AppText>
          </AppText>

          {serverError ? <Banner tone="error" message={serverError} onDismiss={() => setServerError('')} /> : null}

          <View className="flex-row gap-3">
            <View className="flex-1">
              <FormField
                label="First name"
                autoComplete="given-name"
                value={values.firstName}
                onChangeText={set('firstName')}
                error={errors.firstName}
              />
            </View>
            <View className="flex-1">
              <FormField
                label="Last name"
                autoComplete="family-name"
                value={values.lastName}
                onChangeText={set('lastName')}
                error={errors.lastName}
              />
            </View>
          </View>

          <FormField
            label="Work email"
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            placeholder="you@company.com"
            value={values.email}
            onChangeText={set('email')}
            error={errors.email}
          />
          <FormField
            label="Password"
            secureTextEntry
            autoComplete="new-password"
            placeholder={`${MIN_PASSWORD} characters or more`}
            value={values.password}
            onChangeText={set('password')}
            error={errors.password}
          />
          <FormField
            label="Confirm password"
            secureTextEntry
            autoComplete="new-password"
            value={values.confirm}
            onChangeText={set('confirm')}
            error={errors.confirm}
          />
          {matches ? (
            <AppText tone="green" className="-mt-3 mb-4 text-[12px]">
              Both entries match.
            </AppText>
          ) : null}

          <View className="mb-2 flex-row items-center justify-between rounded-xl border border-venflo-border bg-white px-3.5 py-3">
            <AppText className="mr-3 flex-1 text-[12.5px] leading-snug">
              I agree to the Terms of Service and Privacy Policy.
            </AppText>
            <Switch value={agreed} onValueChange={setAgreed} trackColor={{ true: palette.blue, false: '#CDD1DC' }} />
          </View>
          {errors.terms ? (
            <AppText tone="red" className="mb-4 text-[12px]">
              {errors.terms}
            </AppText>
          ) : (
            <View className="mb-4" />
          )}

          <PrimaryButton label="Create account" busy={busy} onPress={handleSubmit} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
