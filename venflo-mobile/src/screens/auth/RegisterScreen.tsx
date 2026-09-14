import { useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { KeyboardAvoidingView, Platform, ScrollView, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { AuthStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { registerUser } from '../../store/authSlice';
import FormField from '../../components/FormField';
import PrimaryButton from '../../components/PrimaryButton';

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
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView className="flex-1 px-5" contentContainerStyle={{ paddingTop: 24, paddingBottom: 40 }}>
          <Text className="text-[22px] font-bold text-venflo-text">Create your account</Text>
          <Text className="mt-1 mb-6 text-[13px] text-venflo-text-soft">
            Already registered?{' '}
            <Text className="font-semibold text-venflo-blue" onPress={() => navigation.navigate('Login')}>
              Log in
            </Text>
          </Text>

          {serverError ? (
            <View className="mb-4 rounded-lg border border-venflo-red/25 bg-venflo-red-tint p-3">
              <Text className="text-[13px] font-semibold text-venflo-red">{serverError}</Text>
            </View>
          ) : null}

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
          {matches ? <Text className="-mt-3 mb-4 text-[12px] text-venflo-green">Both entries match.</Text> : null}

          <View className="mb-2 flex-row items-center justify-between rounded-lg border border-venflo-border bg-white px-3.5 py-3">
            <Text className="mr-3 flex-1 text-[12.5px] text-venflo-text">
              I agree to the Terms of Service and Privacy Policy.
            </Text>
            <Switch value={agreed} onValueChange={setAgreed} />
          </View>
          {errors.terms ? <Text className="mb-4 text-[12px] text-venflo-red">{errors.terms}</Text> : <View className="mb-4" />}

          <PrimaryButton label="Create account" busy={busy} onPress={handleSubmit} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
