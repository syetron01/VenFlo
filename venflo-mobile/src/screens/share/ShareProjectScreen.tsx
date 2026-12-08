import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { NativeStackScreenProps, NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Share,
  TextInput,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { canCopyText, copyText } from '../../utils/clipboard';
import QRCode from 'react-native-qrcode-svg';
import type { ProjectStackParamList, RootStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchProject } from '../../store/projectSlice';
import { shareApi } from '../../api/endpoints';
import { WEB_BASE } from '../../api/config';
import AppText from '../../components/AppText';
import Banner from '../../components/Banner';
import ProjectShell from '../../components/ProjectShell';
import { IconDownload, IconExport, IconTrash } from '../../components/icons/Icons';
import { exportQrPng, type QrSvgRef } from '../../utils/qrExport';
import { formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import type { ShareLinkOut } from '../../api/types';
import { colors } from '../../theme/colors';

type Props = NativeStackScreenProps<ProjectStackParamList, 'ShareProject'>;

const PASSCODE_MIN = 4;
const PASSCODE_MAX = 10;
const digitsOnly = (value: string) => String(value ?? '').replace(/\D/g, '').slice(0, PASSCODE_MAX);
const isValidNumericPasscode = (value: string) => /^\d{4,10}$/.test(value);

const CARD_SHADOW: ViewStyle = {
  shadowColor: '#0E1740',
  shadowOpacity: 0.06,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 4 },
  elevation: 2,
};

type ActionVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <AppText
      variant="body-semibold"
      tone="soft"
      className="mb-2 text-[11px] uppercase tracking-[0.12em]"
    >
      {children}
    </AppText>
  );
}

function Surface({
  children,
  className = '',
  style,
}: {
  children: ReactNode;
  className?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      className={`border border-venflo-border bg-white ${className}`}
      style={[{ borderRadius: 20 }, CARD_SHADOW, style]}
    >
      {children}
    </View>
  );
}

function PasscodeField({
  label,
  value,
  onChangeText,
  placeholder,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
}) {
  const [focused, setFocused] = useState(false);

  return (
    <View>
      <AppText variant="body-semibold" tone="soft" className="mb-1.5 text-[12px]">
        {label}
      </AppText>
      <TextInput
        value={value}
        onChangeText={(text) => onChangeText(digitsOnly(text))}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        keyboardType="number-pad"
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={PASSCODE_MAX}
        placeholder={placeholder}
        placeholderTextColor="#9AA1B2"
        style={{
          height: 48,
          borderRadius: 14,
          borderWidth: focused ? 1.5 : 1,
          borderColor: focused ? colors.blue : '#E1E4EE',
          backgroundColor: '#F7F8FC',
          paddingHorizontal: 14,
          color: colors.text,
          fontFamily: 'Inter_400Regular',
          fontSize: 14,
        }}
      />
    </View>
  );
}

function ActionButton({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  busy = false,
  style,
  icon,
}: {
  label: string;
  onPress: () => void;
  variant?: ActionVariant;
  disabled?: boolean;
  busy?: boolean;
  style?: StyleProp<ViewStyle>;
  icon?: ReactNode;
}) {
  const styles: Record<ActionVariant, { backgroundColor: string; borderColor: string; borderWidth: number; textColor: string }> = {
    primary: { backgroundColor: colors.blue, borderColor: colors.blue, borderWidth: 0, textColor: '#FFFFFF' },
    secondary: { backgroundColor: '#FFFFFF', borderColor: '#C7D0E8', borderWidth: 1.5, textColor: colors.blue },
    ghost: { backgroundColor: '#EEF0F8', borderColor: '#EEF0F8', borderWidth: 0, textColor: colors.blue },
    danger: { backgroundColor: '#FDECEC', borderColor: '#F5C2C2', borderWidth: 1, textColor: '#C62828' },
  };
  const config = styles[variant];
  const inactive = disabled || busy;
  const [pressed, setPressed] = useState(false);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={[
        {
          minHeight: 48,
          borderRadius: 14,
          borderWidth: config.borderWidth,
          borderColor: config.borderColor,
          backgroundColor: config.backgroundColor,
          paddingHorizontal: 16,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
        },
        style,
        pressed && !inactive ? { opacity: 0.85, transform: [{ scale: 0.98 }] } : null,
        inactive ? { opacity: 0.6 } : null,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={variant === 'primary' ? '#FFFFFF' : config.textColor} />
      ) : (
        <>
          {icon}
          <AppText variant="body-semibold" className="text-[15px]" style={{ color: config.textColor }}>
            {label}
          </AppText>
        </>
      )}
    </Pressable>
  );
}

export default function ShareProjectScreen({ route }: Props) {
  const { projectId } = route.params;
  const dispatch = useAppDispatch();
  const prefs = useDateTimePrefs();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;
  const pagePadding = {
    paddingLeft: Math.max(20, insets.left),
    paddingRight: Math.max(20, insets.right),
    paddingTop: 16,
  };
  const scrollBottomPadding = insets.bottom + 16;
  const qrSize = Math.min(
    240,
    Math.max(140, Math.round(isLandscape ? Math.min(width * 0.25, height * 0.42) : width * 0.45))
  );
  const rootNavigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const project = useAppSelector((state) => state.projects.projects.find((p) => p.Proj_ID === projectId) || state.projects.currentProject);

  const [links, setLinks] = useState<ShareLinkOut[]>([]);
  const [passcode, setPasscode] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [justCreatedPasscode, setJustCreatedPasscode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [downloadingQr, setDownloadingQr] = useState(false);
  const [loading, setLoading] = useState(true);
  const [generatingCode, setGeneratingCode] = useState(false);
  const [banner, setBanner] = useState<{ tone: 'error' | 'success' | 'info'; message: string } | null>(null);
  const qrRef = useRef<QrSvgRef | null>(null);

  useEffect(() => {
    dispatch(fetchProject(projectId));
    (async () => {
      try {
        setLinks(await shareApi.list(projectId));
      } catch (err) {
        setBanner({ tone: 'error', message: err instanceof Error ? err.message : 'Could not load share links.' });
      } finally {
        setLoading(false);
      }
    })();
  }, [dispatch, projectId]);

  const activeLink = links[0] ?? null;
  const shareUrl = activeLink ? `${WEB_BASE}${activeLink.share_path}` : null;

  const generateCode = async (forExisting: boolean) => {
    if (generatingCode || busy) return;
    setGeneratingCode(true);
    try {
      const result = await shareApi.generatePasscode();
      const cleaned = digitsOnly(result.passcode);
      if (forExisting) setNewPasscode(cleaned);
      else setPasscode(cleaned);
    } catch (err) {
      setBanner({ tone: 'error', message: err instanceof Error ? err.message : 'Could not generate a passcode. Try again.' });
    } finally { setGeneratingCode(false); }
  };

  const handleCreate = async () => {
    const trimmed = digitsOnly(passcode.trim());
    if (trimmed && !isValidNumericPasscode(trimmed)) {
      setBanner({ tone: 'error', message: `A passcode needs ${PASSCODE_MIN}–${PASSCODE_MAX} digits (numbers only).` });
      return;
    }
    setBusy(true);
    setBanner(null);
    try {
      const link = await shareApi.create(projectId, trimmed || undefined);
      setLinks([link]);
      setJustCreatedPasscode(trimmed || null);
      setPasscode('');
      setBanner({
        tone: 'success',
        message: trimmed
          ? 'New share link created. Any previous QR code is now revoked — share the new one.'
          : 'New share link created. Any previous QR code is now revoked.',
      });
    } catch (err) {
      setBanner({ tone: 'error', message: err instanceof Error ? err.message : 'Could not create the share link.' });
    } finally {
      setBusy(false);
    }
  };

  const handleCopyLink = async () => {
    if (!shareUrl) return;
    try {
      if (await copyText(shareUrl)) {
        setBanner({ tone: 'info', message: 'Link copied to the clipboard.' });
      } else {
        await Share.share({ message: shareUrl });
      }
    } catch (err) {
      setBanner({ tone: 'error', message: err instanceof Error ? err.message : 'Could not copy the link.' });
    }
  };

  const handleCopyPasscode = async () => {
    if (!justCreatedPasscode) return;
    try {
      if (await copyText(justCreatedPasscode)) {
        setBanner({ tone: 'info', message: 'Passcode copied. It will not be shown again after you leave this screen.' });
      } else {
        await Share.share({ message: justCreatedPasscode });
      }
    } catch (err) {
      setBanner({ tone: 'error', message: err instanceof Error ? err.message : 'Could not share the passcode.' });
    }
  };

  const handleShare = async () => {
    if (!shareUrl || !project) return;
    await Share.share({ message: `${project.Proj_Name} — VenFlo shared layout: ${shareUrl}` });
  };

  const handleDownloadQr = async () => {
    if (!shareUrl || downloadingQr) return;
    setDownloadingQr(true);
    setBanner(null);
    try {
      const outcome = await exportQrPng(qrRef.current, projectId);
      setBanner({
        tone: 'success',
        message:
          outcome === 'shared'
            ? 'QR code PNG ready to save or share.'
            : 'QR code PNG saved to the app cache.',
      });
    } catch (err) {
      setBanner({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Could not download the QR code.',
      });
    } finally {
      setDownloadingQr(false);
    }
  };

  const handleRevoke = () => {
    if (!activeLink) return;
    Alert.alert('Revoke share link?', 'Scanned QR codes and saved links will stop working immediately.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Revoke',
        style: 'destructive',
        onPress: async () => {
          try {
            await shareApi.revoke(projectId, activeLink.Shrlk_ID);
            setLinks([]);
            setJustCreatedPasscode(null);
            setBanner({ tone: 'info', message: 'Share link revoked.' });
          } catch (err) {
            setBanner({ tone: 'error', message: err instanceof Error ? err.message : 'Could not revoke the link.' });
          }
        },
      },
    ]);
  };

  /* Rotating the passcode updates the hash on the existing token, so printed
     QR codes survive the change. */
  const applyPasscode = async (value: string | null) => {
    if (!activeLink) return;
    setBusy(true);
    setBanner(null);
    try {
      const updated = await shareApi.updatePasscode(projectId, activeLink.Shrlk_ID, value);
      setLinks([updated]);
      setJustCreatedPasscode(value);
      setNewPasscode('');
      setBanner({
        tone: 'success',
        message: value
          ? 'Passcode updated. The QR code is unchanged — the old passcode no longer works.'
          : 'Passcode removed. The link is now open to anyone with the URL — the QR code still works.',
      });
    } catch (err) {
      setBanner({ tone: 'error', message: err instanceof Error ? err.message : 'Could not update the passcode.' });
    } finally {
      setBusy(false);
    }
  };

  const handleUpdatePasscode = () => {
    const trimmed = digitsOnly(newPasscode.trim());
    if (!isValidNumericPasscode(trimmed)) {
      setBanner({ tone: 'error', message: `A passcode needs ${PASSCODE_MIN}–${PASSCODE_MAX} digits (numbers only).` });
      return;
    }
    return applyPasscode(trimmed);
  };

  const handleRemovePasscode = () => {
    Alert.alert('Remove the passcode?', 'The shared layout becomes readable by anyone with the link or QR code.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => applyPasscode(null) },
    ]);
  };

  const linkDetails = activeLink && shareUrl ? (
    <View>
      <View className="rounded-xl bg-venflo-navy-tint px-3.5 py-3">
        <AppText
          variant="mono"
          tone="soft"
          selectable
          numberOfLines={2}
          ellipsizeMode="tail"
          className="text-[11px] leading-4"
        >
          {shareUrl}
        </AppText>
      </View>

      <AppText className="mt-3 text-[14px] leading-5" style={{ color: '#4B5563' }}>
        Anyone — a client, venue operator or BFP inspector — can open this without a VenFlo
        account to review the room plan, exits, occupant load, and compliance status.
      </AppText>

      {activeLink.has_passcode ? (
        <View style={{ backgroundColor: '#FBF2E1' }} className="mt-3 rounded-xl px-3 py-2">
          <AppText className="text-[12px] leading-snug text-[#8A6413]">
            This link requires a passcode. {justCreatedPasscode ? 'It is shown once below.' : 'Re-share to set a new one.'}
          </AppText>
        </View>
      ) : null}

      {justCreatedPasscode ? (
        <Pressable
          onPress={handleCopyPasscode}
          accessibilityRole="button"
          style={({ pressed }) => (pressed ? { opacity: 0.85 } : undefined)}
          className="mt-2 rounded-xl bg-venflo-navy-tint px-3 py-2.5"
        >
          <AppText variant="mono-medium" tone="blue" className="text-[13px] tracking-[0.2em]">
            {justCreatedPasscode} · tap to {canCopyText ? 'copy' : 'share'}
          </AppText>
        </Pressable>
      ) : null}

      <AppText tone="soft" className="mt-2 text-[11.5px]">
        Created {formatDateTime(activeLink.Shrlk_CreatedAt, prefs)}
      </AppText>

      <View className="mt-4 flex-row gap-3">
        {canCopyText ? (
          <ActionButton
            label="Copy link"
            variant="secondary"
            onPress={handleCopyLink}
            style={{ flex: 1 }}
          />
        ) : null}
        <ActionButton label="Share" onPress={handleShare} style={{ flex: 1 }} />
      </View>

      <ActionButton
        label="Preview as viewer"
        variant="ghost"
        onPress={() => rootNavigation.navigate('ShareViewer', { token: activeLink.Shrlk_Token })}
        style={{ marginTop: 12, width: '100%' }}
      />

      <View className="mt-5">
        <SectionLabel>Change passcode</SectionLabel>
        <Surface className="p-4">
          <AppText tone="soft" className="mb-3 text-[13px] leading-5" style={{ color: '#4B5563' }}>
            Set a new passcode or remove the current one. The link and every printed QR code stay
            valid either way.
          </AppText>

          <View className={isLandscape ? 'flex-row items-end gap-3' : ''}>
            <View className="flex-1">
              <PasscodeField
                label="New passcode (4–10 digits)"
                value={newPasscode}
                onChangeText={(text) => setNewPasscode(digitsOnly(text))}
                placeholder="Type a numeric code"
              />
            </View>
            <View className={isLandscape ? '' : 'mt-3'}>
              <ActionButton
                label={generatingCode ? 'Generating code…' : 'Generate random passcode'}
                variant="secondary"
                disabled={busy || generatingCode}
                onPress={() => generateCode(true)}
                style={isLandscape ? undefined : { width: '100%' }}
              />
            </View>
          </View>

          <AppText tone="soft" className="my-2 text-[12px] leading-5" style={{ color: '#4B5563' }}>
            Review the code, then tap Update passcode to apply it.
          </AppText>

          <ActionButton
            label={busy ? 'Updating…' : 'Update passcode'}
            busy={busy}
            onPress={handleUpdatePasscode}
            style={{ marginTop: 4, width: '100%' }}
          />

          {activeLink.has_passcode ? (
            <ActionButton
              label="Remove passcode"
              variant="secondary"
              onPress={handleRemovePasscode}
              style={{ marginTop: 12, width: '100%' }}
            />
          ) : null}
        </Surface>
      </View>

      <ActionButton
        label="Revoke link"
        variant="danger"
        onPress={handleRevoke}
        icon={<IconTrash size={16} color="#C62828" />}
        style={{ marginTop: 24, width: '100%' }}
      />
    </View>
  ) : null;

  const qrCard = activeLink && shareUrl ? (
    <>
      <SectionLabel>Active share link</SectionLabel>
      <Surface className="items-center p-4">
        <View className="items-center justify-center rounded-2xl bg-white p-1">
          <QRCode
            value={shareUrl}
            size={qrSize}
            color="#0E1740"
            backgroundColor="#FFFFFF"
            quietZone={12}
            ecl="H"
            getRef={(ref) => {
              qrRef.current = (ref as QrSvgRef | null) ?? null;
            }}
          />
        </View>
        <ActionButton
          label={downloadingQr ? 'Preparing QR…' : 'Download QR'}
          variant="secondary"
          busy={downloadingQr}
          disabled={busy}
          onPress={handleDownloadQr}
          icon={<IconDownload size={16} color={colors.blue} />}
          style={{ marginTop: 14, width: '100%' }}
        />
      </Surface>
    </>
  ) : null;

  return (
    <ProjectShell projectId={projectId} active="share">
      <View className="flex-1 bg-venflo-bg" style={pagePadding}>
        {banner ? <Banner tone={banner.tone} message={banner.message} onDismiss={() => setBanner(null)} /> : null}

        {activeLink && shareUrl ? (
          isLandscape ? (
            <View className="flex-1 flex-row" style={{ gap: 24 }}>
              <View style={{ flexBasis: '40%', flexGrow: 0, minWidth: 0 }}>
                <ScrollView
                  contentContainerStyle={{ paddingBottom: scrollBottomPadding }}
                  showsVerticalScrollIndicator={false}
                >
                  {qrCard}
                </ScrollView>
              </View>

              <ScrollView
                style={{ flex: 1, minWidth: 0 }}
                contentContainerStyle={{ paddingBottom: scrollBottomPadding }}
                showsVerticalScrollIndicator={false}
              >
                {linkDetails}
              </ScrollView>
            </View>
          ) : (
            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={{ paddingBottom: scrollBottomPadding }}
              showsVerticalScrollIndicator={false}
            >
              {qrCard}
              <View className="mt-4">{linkDetails}</View>
            </ScrollView>
          )
        ) : (
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingBottom: scrollBottomPadding }}
            showsVerticalScrollIndicator={false}
          >
            <View style={{ width: '100%', maxWidth: 640, alignSelf: 'center' }}>
              {loading ? (
                <Surface className="p-4">
                  <AppText tone="soft" className="text-[13px]">
                    Checking for active links…
                  </AppText>
                </Surface>
              ) : (
                <>
                  <SectionLabel>Create a share link</SectionLabel>
                  <Surface className="p-4">
                    <AppText tone="soft" className="mb-3 text-[13px] leading-5" style={{ color: '#4B5563' }}>
                      Generate a QR code and link that opens the shared layout on the web. Only one link stays active
                      per project — creating a new one revokes the old QR code.
                    </AppText>

                    <View className={isLandscape ? 'flex-row items-end gap-3' : ''}>
                      <View className="flex-1">
                        <PasscodeField
                          label="Passcode (optional, 4–10 digits)"
                          value={passcode}
                          onChangeText={(text) => setPasscode(digitsOnly(text))}
                          placeholder="Leave blank for an open link"
                        />
                      </View>
                      <View className={isLandscape ? '' : 'mt-3'}>
                        <ActionButton
                          label={generatingCode ? 'Generating code…' : 'Generate random passcode'}
                          variant="secondary"
                          disabled={busy || generatingCode}
                          onPress={() => generateCode(false)}
                          style={isLandscape ? undefined : { width: '100%' }}
                        />
                      </View>
                    </View>

                    <AppText tone="soft" className="my-2 text-[12px] leading-5" style={{ color: '#4B5563' }}>
                      Generate an 8-digit code or enter your own numbers. Keep it to share with your reviewers.
                    </AppText>

                    <ActionButton
                      label={busy ? 'Generating…' : 'Generate share link'}
                      busy={busy}
                      onPress={handleCreate}
                      style={{ marginTop: 4, width: '100%' }}
                    />
                  </Surface>

                  <View
                    className="mt-4 flex-row items-start gap-2 border border-venflo-border bg-white p-3.5"
                    style={[{ borderRadius: 20 }, CARD_SHADOW]}
                  >
                    <IconExport size={14} color="#6B7280" />
                    <AppText tone="soft" className="flex-1 text-[12px] leading-5" style={{ color: '#4B5563' }}>
                      The shared layout shows {project?.Proj_Name ?? 'this project'}&apos;s plan, exits with widths, occupant load against
                      the code maximum, and the compliance findings. It never exposes your account or other projects.
                    </AppText>
                  </View>
                </>
              )}
            </View>
          </ScrollView>
        )}
      </View>
    </ProjectShell>
  );
}
