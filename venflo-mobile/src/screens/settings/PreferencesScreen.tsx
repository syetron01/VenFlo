import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, ScrollView, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { updatePreferencesAsync } from '../../store/authSlice';
import AppText from '../../components/AppText';
import Banner from '../../components/Banner';
import { IconArrowLeft, IconCheck } from '../../components/icons/Icons';
import { THEMES, type ThemeName } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { DATE_FORMAT_OPTIONS, TIMEZONE_OPTIONS, formatDate } from '../../utils/datetime';
import type { DateFormat, UserPreferences } from '../../api/types';
import type { SettingsStackParamList } from '../../navigation/types';

type NotifChannel = 'push' | 'sms';

const PAGE_BG = '#F3F5FA';
const TEXT_PRIMARY = '#0F172A';
const TEXT_SECONDARY = '#475569';
const DIVIDER = '#EEF1F6';

const CARD_STYLE = {
  backgroundColor: '#FFFFFF',
  borderRadius: 18,
  overflow: 'hidden' as const,
  shadowColor: '#0F172A',
  shadowOpacity: 0.06,
  shadowRadius: 2,
  shadowOffset: { width: 0, height: 1 },
  elevation: 1,
};

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <AppText
        variant="body-semibold"
        style={{
          marginLeft: 4,
          marginTop: 8,
          fontSize: 12,
          letterSpacing: 0.96,
          color: TEXT_SECONDARY,
          textTransform: 'uppercase',
        }}
      >
        {label}
      </AppText>
      {children}
    </View>
  );
}

function OptionRow({
  label,
  selected,
  onPress,
  first,
  accent,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  first?: boolean;
  accent: string;
}) {
  const { palette } = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      style={{
        minHeight: 54,
        paddingVertical: 14,
        paddingHorizontal: 16,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: DIVIDER,
        backgroundColor: selected ? palette.blueTint : '#FFFFFF',
      }}
    >
      <AppText
        variant={selected ? 'body-semibold' : 'body'}
        style={{ flex: 1, minWidth: 0, fontSize: 15, color: TEXT_PRIMARY }}
      >
        {label}
      </AppText>
      <View
        style={{
          width: 24,
          height: 24,
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: selected ? accent : 'transparent',
          borderWidth: selected ? 0 : 2,
          borderColor: '#94A3B8',
          flexShrink: 0,
        }}
      >
        {selected ? <IconCheck size={14} color="#FFFFFF" /> : null}
      </View>
    </TouchableOpacity>
  );
}

function Toggle({
  value,
  onChange,
  label,
  accent,
}: {
  value: boolean;
  onChange: () => void;
  label: string;
  accent: string;
}) {
  return (
    <TouchableOpacity
      onPress={onChange}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      activeOpacity={0.85}
      style={{
        width: 52,
        height: 32,
        borderRadius: 16,
        padding: 2,
        justifyContent: 'center',
        backgroundColor: value ? accent : '#CBD5E1',
        flexShrink: 0,
      }}
    >
      <View
        style={{
          width: 28,
          height: 28,
          borderRadius: 14,
          backgroundColor: '#FFFFFF',
          transform: [{ translateX: value ? 20 : 0 }],
          shadowColor: '#0F172A',
          shadowOpacity: 0.3,
          shadowRadius: 3,
          shadowOffset: { width: 0, height: 1 },
          elevation: 2,
        }}
      />
    </TouchableOpacity>
  );
}

function ToggleRow({
  title,
  description,
  value,
  onChange,
  first,
  accent,
}: {
  title: string;
  description: string;
  value: boolean;
  onChange: () => void;
  first?: boolean;
  accent: string;
}) {
  return (
    <View
      style={{
        minHeight: 64,
        paddingVertical: 14,
        paddingHorizontal: 16,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: DIVIDER,
      }}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="body-semibold" style={{ fontSize: 15, color: TEXT_PRIMARY }}>
          {title}
        </AppText>
        <AppText style={{ marginTop: 2, fontSize: 13, lineHeight: 18, color: TEXT_SECONDARY }}>
          {description}
        </AppText>
      </View>
      <Toggle value={value} onChange={onChange} label={title} accent={accent} />
    </View>
  );
}

export default function PreferencesScreen() {
  const dispatch = useAppDispatch();
  const navigation = useNavigation<NavigationProp<SettingsStackParamList>>();
  const currentUser = useAppSelector((state) => state.auth.currentUser);
  const { palette, previewTheme } = useTheme();
  const tabBarHeight = useBottomTabBarHeight();

  // The screen supplies its own app bar, so hide the native stack header.
  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  const stored = currentUser?.User_Preferences ?? {};
  const [theme, setTheme] = useState<ThemeName>(stored.theme ?? 'navy');
  const [timezone, setTimezone] = useState(stored.timezone ?? 'Asia/Manila');
  const [dateFormat, setDateFormat] = useState<DateFormat>(stored.dateFormat ?? 'Mon D, YYYY');
  const [notifications, setNotifications] = useState({
    push: stored.notifications?.push ?? false,
    sms: stored.notifications?.sms ?? false,
  });
  const [saving, setSaving] = useState(false);
  const [themeSaving, setThemeSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => () => previewTheme(null), [previewTheme]);

  const save = async (patch: Partial<UserPreferences>): Promise<boolean> => {
    setError('');
    try {
      await dispatch(updatePreferencesAsync(patch)).unwrap();
      return true;
    } catch (err) {
      setError(typeof err === 'string' ? err : 'Could not save preferences.');
      return false;
    }
  };

  const handleTheme = async (value: ThemeName) => {
    if (themeSaving) return;
    setThemeSaving(true);
    setTheme(value);
    previewTheme(value);
    if (!(await save({ theme: value }))) {
      setTheme(stored.theme ?? 'navy');
    }
    previewTheme(null);
    setThemeSaving(false);
  };

  const toggleNotification = (channel: NotifChannel) => {
    setNotifications((prev) => ({ ...prev, [channel]: !prev[channel] }));
  };

  const handleSave = async () => {
    setSaving(true);
    setSaved(false);
    const success = await save({ timezone, dateFormat, notifications });
    setSaving(false);
    if (success) setSaved(true);
  };

  return (
    <SafeAreaView className="flex-1" style={{ backgroundColor: PAGE_BG }} edges={['top']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: 20 }}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={8}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -8 }}
        >
          <IconArrowLeft size={24} color={palette.blue} />
        </TouchableOpacity>
        <AppText variant="display" style={{ marginLeft: 6, fontSize: 24, color: TEXT_PRIMARY }}>
          Preferences
        </AppText>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 20, paddingTop: 14, paddingBottom: tabBarHeight + 16, gap: 14 }}
      >
        {saved ? <Banner tone="success" message="Preferences saved." onDismiss={() => setSaved(false)} /> : null}
        {error ? <Banner tone="error" message={error} onDismiss={() => setError('')} /> : null}

        <Section label="Theme">
          <View style={[CARD_STYLE, { paddingTop: 14, paddingHorizontal: 12, paddingBottom: 16, gap: 12 }]}>
            <View accessibilityRole="radiogroup" accessibilityLabel="Theme" style={{ flexDirection: 'row', justifyContent: 'space-around', alignItems: 'flex-start' }}>
              {THEMES.map((option) => {
                const active = option.value === theme;
                return (
                  <TouchableOpacity
                    key={option.value}
                    onPress={() => handleTheme(option.value)}
                    disabled={themeSaving}
                    accessibilityRole="radio"
                    accessibilityLabel={option.label}
                    accessibilityState={{ selected: active, disabled: themeSaving }}
                    style={{ minWidth: 64, alignItems: 'center', paddingTop: 5 }}
                  >
                    <View style={{ width: 54, height: 54, alignItems: 'center', justifyContent: 'center' }}>
                      {active ? (
                        <View
                          style={{
                            width: 54,
                            height: 54,
                            borderRadius: 27,
                            borderWidth: 2,
                            borderColor: option.swatch,
                            backgroundColor: '#FFFFFF',
                            padding: 3,
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <View
                            style={{
                              width: 44,
                              height: 44,
                              borderRadius: 22,
                              backgroundColor: option.swatch,
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <IconCheck size={20} color="#FFFFFF" />
                          </View>
                        </View>
                      ) : (
                        <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: option.swatch }} />
                      )}
                    </View>
                    <AppText
                      variant={active ? 'body-semibold' : 'body-medium'}
                      style={{ marginTop: 10, fontSize: 13, color: TEXT_PRIMARY }}
                    >
                      {option.label}
                    </AppText>
                  </TouchableOpacity>
                );
              })}
            </View>
            <AppText style={{ paddingHorizontal: 4, fontSize: 13, lineHeight: 20, color: TEXT_SECONDARY }}>
              Floor-plan colours and compliance indicators stay fixed — the theme only repaints the interface.
            </AppText>
          </View>
        </Section>

        <Section label="Timezone">
          <View style={CARD_STYLE} accessibilityRole="radiogroup" accessibilityLabel="Timezone">
            {TIMEZONE_OPTIONS.map((option, index) => (
              <OptionRow
                key={option.value}
                label={option.label}
                selected={timezone === option.value}
                onPress={() => setTimezone(option.value)}
                first={index === 0}
                accent={palette.blue}
              />
            ))}
          </View>
        </Section>

        <Section label="Date format">
          <View style={CARD_STYLE} accessibilityRole="radiogroup" accessibilityLabel="Date format">
            {DATE_FORMAT_OPTIONS.map((option, index) => (
              <OptionRow
                key={option}
                label={option}
                selected={dateFormat === option}
                onPress={() => setDateFormat(option as DateFormat)}
                first={index === 0}
                accent={palette.blue}
              />
            ))}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: -4, marginLeft: 4 }}>
            <AppText style={{ fontSize: 13, color: TEXT_SECONDARY }}>Example: </AppText>
            <AppText variant="body-semibold" style={{ fontSize: 13, color: TEXT_PRIMARY }}>
              {formatDate('2026-10-27', { dateFormat, timezone })}
            </AppText>
          </View>
        </Section>

        <Section label="Units">
          <View style={[CARD_STYLE, { padding: 16 }]}>
            <AppText variant="body-semibold" style={{ fontSize: 15, color: TEXT_PRIMARY }}>
              Metric (m, m², sqm/person)
            </AppText>
            <AppText style={{ marginTop: 4, fontSize: 13, lineHeight: 20, color: TEXT_SECONDARY }}>
              RA 9514 is metric, so every measurement and compliance value is shown in metres — imperial display is not offered.
            </AppText>
          </View>
        </Section>

        <Section label="Notifications">
          <View style={CARD_STYLE}>
            <ToggleRow
              title="Push alerts"
              description="Violation, regulatory, and simulation updates"
              value={notifications.push}
              onChange={() => toggleNotification('push')}
              first
              accent={palette.blue}
            />
            <ToggleRow
              title="SMS alerts"
              description="Reserved for critical compliance events"
              value={notifications.sms}
              onChange={() => toggleNotification('sms')}
              accent={palette.blue}
            />
          </View>
        </Section>

        <TouchableOpacity
          onPress={handleSave}
          disabled={saving}
          accessibilityRole="button"
          accessibilityLabel="Save preferences"
          accessibilityState={{ disabled: saving, busy: saving }}
          style={{
            marginTop: 6,
            height: 52,
            borderRadius: 14,
            backgroundColor: palette.blue,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: saving ? 0.5 : 1,
          }}
        >
          {saving ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <AppText variant="body-semibold" style={{ fontSize: 15, color: '#FFFFFF' }}>
              Save preferences
            </AppText>
          )}
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}
