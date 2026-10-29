import { useEffect, useState } from 'react';
import { ScrollView, Switch, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { updatePreferencesAsync } from '../../store/authSlice';
import AppText from '../../components/AppText';
import Banner from '../../components/Banner';
import Card from '../../components/Card';
import PrimaryButton from '../../components/PrimaryButton';
import SectionHeader from '../../components/SectionHeader';
import { IconCheck } from '../../components/icons/Icons';
import { THEMES, type ThemeName } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { DATE_FORMAT_OPTIONS, TIMEZONE_OPTIONS, formatDate } from '../../utils/datetime';
import type { DateFormat, UserPreferences } from '../../api/types';

type NotifChannel = 'push' | 'sms';

export default function PreferencesScreen() {
  const dispatch = useAppDispatch();
  const currentUser = useAppSelector((state) => state.auth.currentUser);
  const { palette, previewTheme } = useTheme();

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
    <SafeAreaView className="flex-1 bg-venflo-bg" edges={['bottom']}>
      <ScrollView className="flex-1" contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
        {saved ? <Banner tone="success" message="Preferences saved." onDismiss={() => setSaved(false)} /> : null}
        {error ? <Banner tone="error" message={error} onDismiss={() => setError('')} /> : null}

        <AppText variant="mono" tone="soft" className="text-[10.5px] uppercase tracking-[0.12em]">
          Theme
        </AppText>
        <View className="mt-2 flex-row gap-3">
          {THEMES.map((option) => {
            const active = option.value === theme;
            return (
              <TouchableOpacity
                key={option.value}
                onPress={() => handleTheme(option.value)}
                disabled={themeSaving}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                className="flex-1 items-center"
              >
                <View
                  style={{ backgroundColor: option.swatch, borderColor: active ? option.swatch : 'transparent' }}
                  className={`h-11 w-11 items-center justify-center rounded-full border-2 ${active ? '' : 'opacity-80'}`}
                >
                  {active ? <IconCheck size={16} color="#FFFFFF" /> : null}
                </View>
                <AppText variant={active ? 'body-bold' : 'body'} tone={active ? 'default' : 'soft'} className="mt-1.5 text-[11px]">
                  {option.label}
                </AppText>
              </TouchableOpacity>
            );
          })}
        </View>
        <AppText tone="soft" className="mt-2 text-[10.5px] leading-relaxed">
          Floor-plan colours and compliance indicators stay fixed — the theme only repaints the interface.
        </AppText>

        <SectionHeader title="Timezone" />
        <Card>
          {TIMEZONE_OPTIONS.map((option, index) => (
            <OptionRow
              key={option.value}
              label={option.label}
              selected={timezone === option.value}
              onPress={() => setTimezone(option.value)}
              last={index === TIMEZONE_OPTIONS.length - 1}
              accent={palette.blue}
            />
          ))}
        </Card>

        <SectionHeader title="Date format" />
        <Card>
          {DATE_FORMAT_OPTIONS.map((option, index) => (
            <OptionRow
              key={option}
              label={option}
              selected={dateFormat === option}
              onPress={() => setDateFormat(option as DateFormat)}
              last={index === DATE_FORMAT_OPTIONS.length - 1}
              accent={palette.blue}
            />
          ))}
        </Card>
        <AppText tone="soft" className="mt-2 text-[11px]">
          Example: {formatDate('2026-10-27', { dateFormat, timezone })}
        </AppText>

        <SectionHeader title="Units" />
        <Card className="p-4">
          <AppText variant="body-semibold" className="text-[13px]">
            Metric (m, m², sqm/person)
          </AppText>
          <AppText tone="soft" className="mt-1 text-[11px] leading-relaxed">
            RA 9514 is metric, so every measurement and compliance value is shown in metres — imperial display is not offered.
          </AppText>
        </Card>

        <SectionHeader title="Notifications" />
        <Card>
          <ToggleRow
            label="Push alerts"
            hint="Violation, regulatory, and simulation updates"
            value={notifications.push}
            onChange={() => toggleNotification('push')}
            accent={palette.blue}
          />
          <ToggleRow
            label="SMS alerts"
            hint="Reserved for critical compliance events"
            value={notifications.sms}
            onChange={() => toggleNotification('sms')}
            accent={palette.blue}
            last
          />
        </Card>

        <PrimaryButton label="Save preferences" busy={saving} onPress={handleSave} className="mt-6" />
      </ScrollView>
    </SafeAreaView>
  );
}

function OptionRow({
  label,
  selected,
  onPress,
  last,
  accent,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  last?: boolean;
  accent: string;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      className={`flex-row items-center justify-between px-4 py-3.5 ${last ? '' : 'border-b border-venflo-border'}`}
    >
      <AppText variant={selected ? 'body-semibold' : 'body'} className="text-[13px]">
        {label}
      </AppText>
      {selected ? <IconCheck size={16} color={accent} /> : null}
    </TouchableOpacity>
  );
}

function ToggleRow({
  label,
  hint,
  value,
  onChange,
  accent,
  last,
}: {
  label: string;
  hint: string;
  value: boolean;
  onChange: () => void;
  accent: string;
  last?: boolean;
}) {
  return (
    <View className={`flex-row items-center justify-between px-4 py-3.5 ${last ? '' : 'border-b border-venflo-border'}`}>
      <View className="mr-3 flex-1">
        <AppText variant="body-semibold" className="text-[13px]">
          {label}
        </AppText>
        <AppText tone="soft" className="text-[11px]">
          {hint}
        </AppText>
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: accent, false: '#CDD1DC' }} />
    </View>
  );
}
