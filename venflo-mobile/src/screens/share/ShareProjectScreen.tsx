import { useEffect, useState } from 'react';
import type { NativeStackScreenProps, NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';
import { Alert, ScrollView, Share, TouchableOpacity, View } from 'react-native';
import { canCopyText, copyText } from '../../utils/clipboard';
import QRCode from 'react-native-qrcode-svg';
import type { ProjectStackParamList, RootStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchProject } from '../../store/projectSlice';
import { shareApi } from '../../api/endpoints';
import { WEB_BASE } from '../../api/config';
import AppText from '../../components/AppText';
import Banner from '../../components/Banner';
import Card from '../../components/Card';
import FormField from '../../components/FormField';
import PrimaryButton from '../../components/PrimaryButton';
import ProjectShell from '../../components/ProjectShell';
import SectionHeader from '../../components/SectionHeader';
import { IconExport, IconTrash } from '../../components/icons/Icons';
import { formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import type { ShareLinkOut } from '../../api/types';

type Props = NativeStackScreenProps<ProjectStackParamList, 'ShareProject'>;

const PASSCODE_MIN = 4;
const PASSCODE_MAX = 10;

export default function ShareProjectScreen({ route }: Props) {
  const { projectId } = route.params;
  const dispatch = useAppDispatch();
  const prefs = useDateTimePrefs();
  const rootNavigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const project = useAppSelector((state) => state.projects.projects.find((p) => p.Proj_ID === projectId) || state.projects.currentProject);

  const [links, setLinks] = useState<ShareLinkOut[]>([]);
  const [passcode, setPasscode] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [justCreatedPasscode, setJustCreatedPasscode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [generatingCode, setGeneratingCode] = useState(false);
  const [banner, setBanner] = useState<{ tone: 'error' | 'success' | 'info'; message: string } | null>(null);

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
      if (forExisting) setNewPasscode(result.passcode);
      else setPasscode(result.passcode);
    } catch (err) {
      setBanner({ tone: 'error', message: err instanceof Error ? err.message : 'Could not generate a passcode. Try again.' });
    } finally { setGeneratingCode(false); }
  };

  const handleCreate = async () => {
    const trimmed = passcode.trim();
    if (trimmed && (trimmed.length < PASSCODE_MIN || trimmed.length > PASSCODE_MAX)) {
      setBanner({ tone: 'error', message: `A passcode needs ${PASSCODE_MIN}–${PASSCODE_MAX} characters.` });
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
    const trimmed = newPasscode.trim();
    if (trimmed.length < PASSCODE_MIN || trimmed.length > PASSCODE_MAX) {
      setBanner({ tone: 'error', message: `A passcode needs ${PASSCODE_MIN}–${PASSCODE_MAX} characters.` });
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

  return (
    <ProjectShell projectId={projectId} active="share">
      <ScrollView className="flex-1" contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {banner ? <Banner tone={banner.tone} message={banner.message} onDismiss={() => setBanner(null)} /> : null}

        {activeLink && shareUrl ? (
          <>
            <SectionHeader title="Active share link" />
            <Card className="items-center p-4">
              <QRCode value={shareUrl} size={190} color="#0E1740" backgroundColor="#FFFFFF" />
              <AppText variant="mono" tone="soft" className="mt-3 text-center text-[10px] leading-relaxed">
                {shareUrl}
              </AppText>
              <AppText tone="soft" className="mt-2 text-center text-[11px] leading-snug">
                Anyone — a client, venue operator or BFP inspector — can open this without a VenFlo
                account to review the room plan, exits, occupant load, and compliance status.
              </AppText>
              {activeLink.has_passcode ? (
                <View style={{ backgroundColor: '#FBF2E1' }} className="mt-3 rounded-lg px-3 py-2">
                  <AppText className="text-center text-[11px] text-[#8A6413]">
                    This link requires a passcode. {justCreatedPasscode ? 'It is shown once below.' : 'Re-share to set a new one.'}
                  </AppText>
                </View>
              ) : null}
              {justCreatedPasscode ? (
                <TouchableOpacity onPress={handleCopyPasscode} className="mt-2 rounded-lg bg-venflo-navy-tint px-3 py-2">
                  <AppText variant="mono-medium" tone="blue" className="text-[13px] tracking-[0.2em]">
                    {justCreatedPasscode} · tap to {canCopyText ? 'copy' : 'share'}
                  </AppText>
                </TouchableOpacity>
              ) : null}
              <AppText tone="soft" className="mt-2 text-[10.5px]">
                Created {formatDateTime(activeLink.Shrlk_CreatedAt, prefs)}
              </AppText>
            </Card>

            <View className="mt-4 flex-row gap-3">
              {canCopyText ? <View className="flex-1">
                <PrimaryButton label="Copy link" variant="secondary" onPress={handleCopyLink} />
              </View> : null}
              <View className="flex-1">
                <PrimaryButton label="Share" onPress={handleShare} />
              </View>
            </View>

            <TouchableOpacity
              onPress={() => rootNavigation.navigate('ShareViewer', { token: activeLink.Shrlk_Token })}
              className="mt-3 items-center rounded-lg border border-venflo-border py-2.5"
            >
              <AppText variant="body-semibold" tone="blue" className="text-[12px]">
                Preview as viewer
              </AppText>
            </TouchableOpacity>

            <SectionHeader title="Change passcode" />
            <Card className="p-4">
              <AppText tone="soft" className="mb-3 text-[11.5px] leading-relaxed">
                Set a new passcode or remove the current one. The link and every printed QR code stay
                valid either way.
              </AppText>
              <FormField
                label="New passcode (4–10 characters)"
                value={newPasscode}
                onChangeText={setNewPasscode}
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={PASSCODE_MAX}
                placeholder="Type a new code"
              />
              <PrimaryButton label={generatingCode ? 'Generating code…' : 'Generate random passcode'} variant="secondary"
                disabled={busy || generatingCode} onPress={() => generateCode(true)} />
              <AppText tone="soft" className="my-2 text-[11.5px]">Review the code, then tap Update passcode to apply it.</AppText>
              <PrimaryButton
                label={busy ? 'Updating…' : 'Update passcode'}
                busy={busy}
                onPress={handleUpdatePasscode}
              />
              {activeLink.has_passcode ? (
                <TouchableOpacity
                  onPress={handleRemovePasscode}
                  className="mt-3 items-center rounded-lg border border-venflo-border py-2.5"
                >
                  <AppText variant="body-semibold" tone="soft" className="text-[12px]">
                    Remove passcode
                  </AppText>
                </TouchableOpacity>
              ) : null}
            </Card>

            <TouchableOpacity onPress={handleRevoke} className="mt-3 flex-row items-center justify-center gap-1.5 rounded-xl border border-venflo-red/30 bg-venflo-red-tint py-2.5">
              <IconTrash size={13} color="#D33B3B" />
              <AppText variant="body-semibold" tone="red" className="text-[12px]">
                Revoke link
              </AppText>
            </TouchableOpacity>
          </>
        ) : (
          <>
            {loading ? (
              <Card className="p-4">
                <AppText tone="soft" className="text-[12px]">
                  Checking for active links…
                </AppText>
              </Card>
            ) : (
              <>
                <SectionHeader title="Create a share link" />
                <Card className="p-4">
                  <AppText tone="soft" className="mb-3 text-[11.5px] leading-relaxed">
                    Generate a QR code and link that opens the shared layout on the web. Only one link stays active
                    per project — creating a new one revokes the old QR code.
                  </AppText>
                  <FormField
                    label="Passcode (optional, 4–10 characters)"
                    value={passcode}
                    onChangeText={setPasscode}
                    autoCapitalize="none"
                    autoCorrect={false}
                    maxLength={PASSCODE_MAX}
                    placeholder="Leave blank for an open link"
                  />
                  <PrimaryButton label={generatingCode ? 'Generating code…' : 'Generate random passcode'} variant="secondary"
                    disabled={busy || generatingCode} onPress={() => generateCode(false)} />
                  <AppText tone="soft" className="my-2 text-[11.5px]">Generate an 8-character code or enter your own. Keep it to share with your reviewers.</AppText>
                  <PrimaryButton label={busy ? 'Generating…' : 'Generate share link'} busy={busy} onPress={handleCreate} />
                </Card>

                <View className="mt-4 flex-row items-start gap-2 rounded-xl border border-venflo-border bg-white p-3.5">
                  <IconExport size={14} color="#6B7280" />
                  <AppText tone="soft" className="flex-1 text-[11px] leading-relaxed">
                    The shared layout shows {project?.Proj_Name ?? 'this project'}&apos;s plan, exits with widths, occupant load against
                    the code maximum, and the compliance findings. It never exposes your account or other projects.
                  </AppText>
                </View>
              </>
            )}
          </>
        )}
      </ScrollView>
    </ProjectShell>
  );
}
