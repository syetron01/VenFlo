import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppText from './AppText';
import { BrandLogo, IconArrowLeft } from './icons/Icons';
import { useTheme } from '../theme/ThemeProvider';

interface AuthShellProps {
  title: string;
  subtitle: string;
  onBack?: () => void;
  actionLabel?: string;
  onActionPress?: () => void;
  children: ReactNode;
}

/**
 * Compact native mobile auth layout: a slim navy header with explicit Back
 * navigation and a full-bleed white sheet below so inputs stay comfortably
 * above the keyboard.
 */
export default function AuthShell({
  title,
  subtitle,
  onBack,
  actionLabel,
  onActionPress,
  children,
}: AuthShellProps) {
  const insets = useSafeAreaInsets();
  const { palette } = useTheme();

  return (
    <View className="flex-1 bg-white">
      <StatusBar style="light" />
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          className="flex-1"
          contentContainerStyle={{
            flexGrow: 1,
            backgroundColor: '#FFFFFF',
            paddingBottom: Math.max(insets.bottom, 20) + 12,
          }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          style={{ backgroundColor: palette.blueDark }}
        >
          {/* Compact Navy Header */}
          <View
            className="overflow-hidden px-5 pb-10"
            style={{ backgroundColor: palette.blueDark, paddingTop: insets.top + 10 }}
          >
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                right: -80,
                top: -80,
                width: 210,
                height: 210,
                borderRadius: 105,
                backgroundColor: palette.blue,
                opacity: 0.48,
              }}
            />

            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center gap-2.5">
                {onBack ? (
                  <TouchableOpacity
                    onPress={onBack}
                    accessibilityRole="button"
                    accessibilityLabel="Go back"
                    hitSlop={8}
                    className="h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/10"
                  >
                    <IconArrowLeft size={16} color="#FFFFFF" />
                  </TouchableOpacity>
                ) : null}
                <View className="h-8 w-8 items-center justify-center rounded-[9px] bg-white/10">
                  <BrandLogo size={17} color="#FFFFFF" />
                </View>
                <AppText variant="display" className="text-[17px] tracking-[0.02em] text-white">
                  VenFlo
                </AppText>
              </View>

              {actionLabel && onActionPress ? (
                <TouchableOpacity
                  onPress={onActionPress}
                  accessibilityRole="button"
                  className="rounded-full border border-white/20 bg-white/5 px-3.5 py-1.5"
                >
                  <AppText variant="body-semibold" className="text-[12px] text-white">
                    {actionLabel}
                  </AppText>
                </TouchableOpacity>
              ) : null}
            </View>

            <AppText variant="display" className="mt-6 text-[26px] leading-[31px] text-white">
              {title}
            </AppText>
            <AppText className="mt-1.5 text-[13.5px] leading-5 text-white/70">
              {subtitle}
            </AppText>
          </View>

          {/* Full-bleed White Form Sheet */}
          <View className="-mt-5 flex-1 rounded-t-[28px] bg-white px-6 pt-6">
            {children}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
