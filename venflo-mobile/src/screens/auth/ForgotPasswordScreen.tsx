import { useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { AuthStackParamList } from '../../navigation/types';
import FormField from '../../components/FormField';
import PrimaryButton from '../../components/PrimaryButton';

type Props = NativeStackScreenProps<AuthStackParamList, 'ForgotPassword'>;

/**
 * Honest stub, not a real flow: there is no password-reset endpoint anywhere
 * in the backend (Firebase-delegated, and Firebase isn't configured yet), and
 * venflo-web's own "Forgot password?" is the same static disclosure rather
 * than a working flow. Showing a fake "email sent" confirmation would imply
 * something happened server-side when nothing does.
 */
export default function ForgotPasswordScreen({ navigation }: Props) {
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);

  return (
    <SafeAreaView className="flex-1 bg-venflo-bg px-5" edges={['top', 'bottom']}>
      <Text className="mt-6 text-[22px] font-bold text-venflo-text">Reset your password</Text>

      {submitted ? (
        <View className="mt-6 rounded-lg border border-venflo-border bg-white p-4">
          <Text className="text-[13.5px] leading-relaxed text-venflo-text">
            Self-service reset is not in this build. Ask your VenFlo administrator to issue a new
            password from Manage Accounts.
          </Text>
        </View>
      ) : (
        <>
          <Text className="mt-2 mb-6 text-[13px] text-venflo-text-soft">
            Enter the email on your account and we’ll tell you what to do next.
          </Text>
          <FormField
            label="Email"
            keyboardType="email-address"
            autoCapitalize="none"
            placeholder="you@company.com"
            value={email}
            onChangeText={setEmail}
          />
          <PrimaryButton label="Send reset link" onPress={() => setSubmitted(true)} />
        </>
      )}

      <PrimaryButton
        label="Back to log in"
        variant="secondary"
        className="mt-3"
        onPress={() => navigation.navigate('Login')}
      />
    </SafeAreaView>
  );
}
