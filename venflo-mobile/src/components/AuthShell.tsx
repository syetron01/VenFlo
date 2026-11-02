import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppText from './AppText';
import { BrandLogo } from './icons/Icons';
import { useTheme } from '../theme/ThemeProvider';

export interface AuthFact {
  term: string;
  value: string;
  sheet?: boolean;
}

interface AuthShellProps {
  eyebrow: string;
  sheet: string;
  title: string;
  deck: string;
  facts?: AuthFact[];
  onBrandPress?: () => void;
  children: ReactNode;
}

/**
 * Mobile port of the web auth sheet: a deep navy title block carrying the
 * sheet number and the code reference, with the form raised onto a white
 * plate below it.
 */
export default function AuthShell({
  eyebrow,
  sheet,
  title,
  deck,
  facts = [],
  onBrandPress,
  children,
}: AuthShellProps) {
  const insets = useSafeAreaInsets();
  const { palette } = useTheme();

  return (
    <View className="flex-1 bg-venflo-bg">
      <StatusBar style="light" />
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ paddingBottom: 40, backgroundColor: '#F5F6FA' }}
          keyboardShouldPersistTaps="handled"
          style={{ backgroundColor: palette.blueDark }}
        >
          <View
            className="overflow-hidden px-5 pb-14"
            style={{ backgroundColor: palette.blueDark, paddingTop: insets.top + 18 }}
          >
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                right: -70,
                top: -90,
                width: 240,
                height: 240,
                borderRadius: 120,
                backgroundColor: palette.blue,
                opacity: 0.55,
              }}
            />
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: -80,
                top: 130,
                width: 190,
                height: 190,
                borderRadius: 95,
                backgroundColor: palette.blueLight,
                opacity: 0.35,
              }}
            />

            <View className="flex-row items-center justify-between">
              <TouchableOpacity
                onPress={onBrandPress}
                disabled={!onBrandPress}
                accessibilityRole={onBrandPress ? 'button' : undefined}
                accessibilityLabel="VenFlo home"
                className="flex-row items-center gap-2.5"
              >
                <View className="h-9 w-9 items-center justify-center rounded-[10px] bg-white/10">
                  <BrandLogo size={19} color="#FFFFFF" />
                </View>
                <AppText variant="display" className="text-[19px] tracking-[0.02em] text-white">
                  VenFlo
                </AppText>
              </TouchableOpacity>

              <View className="rounded-full border border-white/15 bg-white/5 px-2.5 py-1">
                <AppText className="text-[9px] font-semibold uppercase tracking-[0.14em] text-white/65">
                  {eyebrow}
                </AppText>
              </View>
            </View>

            <AppText
              className="mt-9 text-[10px] font-semibold uppercase tracking-[0.14em]"
              style={{ color: palette.blueTint }}
            >
              {sheet}
            </AppText>
            <AppText variant="display" className="mt-2 text-[27px] leading-[32px] text-white">
              {title}
            </AppText>
            <AppText className="mt-3 text-[13px] leading-relaxed text-white/65">
              {deck}
            </AppText>

            {facts.length > 0 && (
              <View className="mt-6 flex-row gap-2">
                {facts.map((fact) => (
                  <View
                    key={fact.term}
                    className={`flex-1 rounded-xl border px-3 py-2 ${
                      fact.sheet ? 'border-white/20 bg-white/10' : 'border-white/10'
                    }`}
                  >
                    <AppText className="text-[8.5px] font-semibold uppercase tracking-[0.12em] text-white/45">
                      {fact.term}
                    </AppText>
                    <AppText className="mt-0.5 text-[11px] font-semibold text-white/85">
                      {fact.value}
                    </AppText>
                  </View>
                ))}
              </View>
            )}
          </View>

          <View className="-mt-7 rounded-t-[28px] bg-venflo-bg px-4 pt-5">
            <View
              className="rounded-[24px] border border-venflo-border bg-white p-5"
              style={{
                shadowColor: '#0F285F',
                shadowOpacity: 0.08,
                shadowRadius: 20,
                shadowOffset: { width: 0, height: 10 },
                elevation: 4,
              }}
            >
              {children}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
