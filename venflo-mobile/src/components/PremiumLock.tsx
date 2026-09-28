import { View } from 'react-native';
import AppText from './AppText';
import { IconLock } from './icons/Icons';

/**
 * Inline-disable variant: wraps a control that only Premium accounts may use.
 * Checks User_Tier client-side rather than round-tripping to hit a 402 —
 * mirrors venflo-web's PremiumGate.jsx approach.
 */
export default function PremiumLock({ message }: { message: string }) {
  return (
    <View className="flex-row items-center gap-2 rounded-lg bg-venflo-gray-100 px-3 py-2.5">
      <IconLock size={14} color="#6B7280" />
      <AppText tone="soft" className="flex-1 text-[11.5px] leading-snug">
        {message}
      </AppText>
    </View>
  );
}
