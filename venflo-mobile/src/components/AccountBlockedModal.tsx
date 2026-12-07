import { useState } from 'react';
import { Linking, Modal, ScrollView, TouchableOpacity, View } from 'react-native';
import type { BlockedAccountInfo } from '../api/types';
import AppText from './AppText';
import LegalModal from './LegalModal';

interface AccountBlockedModalProps {
  blockedInfo: BlockedAccountInfo | null;
  onConfirm: () => void;
  mode?: 'session' | 'login';
}

function formatIso(iso?: string | null): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function AccountBlockedModal({
  blockedInfo,
  onConfirm,
  mode = 'session',
}: AccountBlockedModalProps) {
  const [showTerms, setShowTerms] = useState(false);

  if (!blockedInfo) return null;

  const isPermanent = Boolean(blockedInfo.isPermanent || !blockedInfo.blockedUntil);
  const untilLabel = isPermanent ? 'Permanent' : formatIso(blockedInfo.blockedUntil) ?? 'Timed';
  const blockedAtLabel = formatIso(blockedInfo.blockedAt);
  const reasonText = blockedInfo.reason || 'Access suspended by an administrator.';

  const openAppeal = () => {
    const subject = encodeURIComponent('VenFlo Account Suspension Appeal');
    const body = encodeURIComponent(
      [
        'Hello VenFlo Administrator,',
        '',
        'I would like to request a review of my account suspension:',
        `Reason: ${reasonText}`,
        `Duration: ${isPermanent ? 'Permanent' : `Until ${untilLabel}`}`,
        blockedAtLabel ? `Blocked On: ${blockedAtLabel}` : null,
        '',
        'Additional details from me:',
        '',
      ]
        .filter((line): line is string => line !== null)
        .join('\n')
    );
    Linking.openURL(`mailto:admin@venflo.com?subject=${subject}&body=${body}`).catch(() => {});
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onConfirm}>
      <View
        style={{
          flex: 1,
          backgroundColor: 'rgba(14, 23, 64, 0.72)',
          justifyContent: 'center',
          alignItems: 'center',
          padding: 18,
        }}
      >
        <View
          style={{
            width: '100%',
            maxWidth: 440,
            maxHeight: '88%',
            borderRadius: 20,
            borderWidth: 1,
            borderColor: '#F3C9C9',
            backgroundColor: '#FFFFFF',
            overflow: 'hidden',
          }}
        >
          <View
            style={{
              backgroundColor: '#FEF2F2',
              borderBottomWidth: 1,
              borderBottomColor: '#F3C9C9',
              paddingHorizontal: 20,
              paddingVertical: 18,
            }}
          >
            <AppText variant="display-semibold" style={{ fontSize: 18, color: '#B91C1C' }}>
              Account Suspended
            </AppText>
            <AppText style={{ marginTop: 4, fontSize: 13, color: '#475569' }}>
              {mode === 'login'
                ? 'You cannot sign in while this suspension is active.'
                : 'Your session has been suspended by a System Administrator.'}
            </AppText>
          </View>

          <ScrollView contentContainerStyle={{ padding: 20, gap: 12 }}>
            <View
              style={{
                borderRadius: 12,
                borderWidth: 1,
                borderColor: '#E5E8F0',
                backgroundColor: '#F8F9FC',
                padding: 14,
              }}
            >
              <AppText variant="mono" style={{ fontSize: 10.5, color: '#64748B', textTransform: 'uppercase' }}>
                Reason
              </AppText>
              <AppText variant="body-semibold" style={{ marginTop: 4, fontSize: 13.5, color: '#0F2864' }}>
                {reasonText}
              </AppText>
            </View>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View
                style={{
                  flex: 1,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: '#E5E8F0',
                  backgroundColor: '#FFFFFF',
                  padding: 12,
                }}
              >
                <AppText variant="mono" style={{ fontSize: 10.5, color: '#64748B', textTransform: 'uppercase' }}>
                  Duration
                </AppText>
                <AppText variant="body-semibold" style={{ marginTop: 4, fontSize: 13, color: '#0F172A' }}>
                  {isPermanent ? 'Permanent' : `Until ${untilLabel}`}
                </AppText>
              </View>
              {blockedAtLabel ? (
                <View
                  style={{
                    flex: 1,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: '#E5E8F0',
                    backgroundColor: '#FFFFFF',
                    padding: 12,
                  }}
                >
                  <AppText variant="mono" style={{ fontSize: 10.5, color: '#64748B', textTransform: 'uppercase' }}>
                    Blocked On
                  </AppText>
                  <AppText variant="body-semibold" style={{ marginTop: 4, fontSize: 13, color: '#0F172A' }}>
                    {blockedAtLabel}
                  </AppText>
                </View>
              ) : null}
            </View>

            {blockedInfo.notes ? (
              <View
                style={{
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: '#DBE4FF',
                  backgroundColor: '#F3F6FF',
                  padding: 14,
                }}
              >
                <AppText variant="mono" style={{ fontSize: 10.5, color: '#0F2864', textTransform: 'uppercase' }}>
                  Additional Notes
                </AppText>
                <AppText style={{ marginTop: 4, fontSize: 13, lineHeight: 19, color: '#111827' }}>
                  {blockedInfo.notes}
                </AppText>
              </View>
            ) : null}
          </ScrollView>

          <View
            style={{
              borderTopWidth: 1,
              borderTopColor: '#E5E8F0',
              paddingHorizontal: 20,
              paddingVertical: 14,
              gap: 10,
            }}
          >
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity
                onPress={openAppeal}
                accessibilityRole="button"
                style={{
                  flex: 1,
                  paddingVertical: 10,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: '#CBD5E1',
                  alignItems: 'center',
                }}
              >
                <AppText variant="body-semibold" style={{ fontSize: 12.5, color: '#0F2864' }}>
                  Request Review
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setShowTerms(true)}
                accessibilityRole="button"
                style={{
                  flex: 1,
                  paddingVertical: 10,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: '#CBD5E1',
                  alignItems: 'center',
                }}
              >
                <AppText variant="body-semibold" style={{ fontSize: 12.5, color: '#475569' }}>
                  Terms &amp; Conditions
                </AppText>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              onPress={onConfirm}
              accessibilityRole="button"
              style={{
                paddingVertical: 12,
                borderRadius: 12,
                backgroundColor: '#DC2626',
                alignItems: 'center',
              }}
            >
              <AppText variant="body-bold" style={{ fontSize: 13.5, color: '#FFFFFF' }}>
                {mode === 'login' ? 'Back to Sign In' : 'Sign Out & Return to Login'}
              </AppText>
            </TouchableOpacity>
          </View>
        </View>

        <LegalModal doc={showTerms ? 'terms' : null} onClose={() => setShowTerms(false)} />
      </View>
    </Modal>
  );
}
