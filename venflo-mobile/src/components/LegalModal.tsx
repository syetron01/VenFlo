import { useEffect, useState } from 'react';
import { Modal, ScrollView, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { legalApi } from '../api/endpoints';
import type { LegalDocument, LegalDocumentsBundle } from '../api/types';
import AppText from './AppText';
import { useTheme } from '../theme/ThemeProvider';

export const FALLBACK_TERMS_VERSION = '2026-12-v1';

const FALLBACK_BUNDLE: LegalDocumentsBundle = {
  terms_version: FALLBACK_TERMS_VERSION,
  privacy_version: FALLBACK_TERMS_VERSION,
  appeal_email: 'admin@venflo.com',
  terms: {
    key: 'terms',
    version: FALLBACK_TERMS_VERSION,
    title: 'Terms & Conditions',
    updated: 'Effective December 2026',
    appealEmail: 'admin@venflo.com',
    intro:
      'These Terms and Conditions govern your access to and use of VenFlo, a web and mobile spatial optimization, crowd-flow analytics, and fire-code compliance decision-support platform for indoor MICE event floor planning.',
    sections: [
      {
        heading: '1. Account Eligibility, Identity & Security',
        body: 'You must provide accurate registration details and be at least 18 years old or authorized for your organization. Only one Free-tier account is permitted per person or organization. Repeated failed sign-in attempts may trigger automated cooldowns or review.',
      },
      {
        heading: '2. Subscriptions, Billing, Grace Period & Downgrades',
        body: 'Free accounts (PHP 0) include up to 2 active projects and standard assets. Premium plans (PHP 499/month or PHP 4,790/year, ~20% off) unlock unlimited active projects, Pro assets, Auto-Arrange, Version CSV export, mobile report sharing, priority email support, and monthly quotas: 1,000,000 AI tokens, 10 AI venue captures, 5 AI blueprint generations, 100 heuristic Auto-Fix runs, 30 crowd simulations, and 25 preliminary RA 9514 PDF exports. Monthly limits reset on the 1st of each calendar month with no rollover. Unrenewed Premium subscriptions receive a 3-day grace period before automatically downgrading to Free; excess active projects beyond the 2 most recently updated are automatically archived but remain viewable and usable.',
      },
      {
        heading: '3. Acceptable Use & Fair-Use Quotas',
        body: 'You may not bypass Free/Premium gates, flood AI or crowd-simulation endpoints beyond fair-use limits, upload harmful or non-venue files, falsify compliance records, or disrupt the platform.',
      },
      {
        heading: '4. Account States, Automated Enforcement & Strike Ladder',
        body: 'Accounts operate as Active, Flagged (retains full access while awaiting administrator review), or Blocked (timed suspension with auto-unblocking, or permanent suspension). Automated enforcement follows a 5-step strike ladder (Warning, Flagged, 24h Block, 7d Block, Permanent Block) with 30-day decay, subject to immediate escalation for severe abuse.',
      },
      {
        heading: '5. Suspension Notice, Automatic Unblocking & Appeals',
        body: 'Blocked accounts display the reason, start time, duration, and administrator notes. Timed blocks auto-unblock on expiry. Appeals may be sent to admin@venflo.com and are reviewed within 3–5 business days.',
      },
      {
        heading: '6. Fire Code Compliance Disclaimer (RA 9514) & Public Sharing',
        body: 'VenFlo provides deterministic decision support grounded in RA 9514 and its 2019 RIRR. Outputs are preliminary and do not replace formal review or certification by a licensed fire safety practitioner or the Bureau of Fire Protection (BFP).',
      },
      {
        heading: '7. Content Ownership & Data Retention',
        body: 'You retain ownership of your floor plans, photos, blueprints, and project records. Project data is preserved during temporary suspensions and auto-archiving.',
      },
      {
        heading: '8. Modifications to These Terms',
        body: 'Updated versions carry a version identifier and effective date. Continued use after an update constitutes acceptance of the revised Terms.',
      },
    ],
  },
  privacy: {
    key: 'privacy',
    version: FALLBACK_TERMS_VERSION,
    title: 'Privacy Policy',
    updated: 'Effective December 2026',
    appealEmail: 'admin@venflo.com',
    intro:
      'This Privacy Policy explains what information VenFlo collects, how we use and protect it, and the controls available to you across web and mobile.',
    sections: [
      {
        heading: '1. Information We Collect',
        body: 'Account details, project content (floor plans, photos, blueprints, placements), masked billing records, and security/audit logs.',
      },
      {
        heading: '2. How We Use Your Information',
        body: 'To authenticate accounts, run layout, compliance, and simulation workflows, process subscriptions, enforce Terms & Conditions, and maintain the security audit trail.',
      },
      {
        heading: '3. Venue Photos, Blueprints & AI Processing',
        body: 'Uploaded venue photos and blueprints are processed solely for your projects and are never sold or used for third-party advertising.',
      },
      {
        heading: '4. Sharing & Service Providers',
        body: 'We do not sell personal information. Data is shared only with infrastructure providers powering authentication, hosting, and AI processing, or as required by law.',
      },
      {
        heading: '5. Retention & Security',
        body: 'Project data is retained while your account exists unless deleted. Security, billing, and moderation logs are retained for platform integrity.',
      },
      {
        heading: '6. Your Choices & Contact',
        body: 'Manage profile, preferences, billing, and projects in Settings. For password resets, appeals, or data requests, contact admin@venflo.com.',
      },
    ],
  },
};

let cachedBundle: LegalDocumentsBundle | null = null;
let inflight: Promise<LegalDocumentsBundle> | null = null;

export function fetchLegalDocumentsOnce(): Promise<LegalDocumentsBundle> {
  if (cachedBundle) return Promise.resolve(cachedBundle);
  if (!inflight) {
    inflight = legalApi
      .getDocuments()
      .then((res) => {
        if (res?.terms && res?.privacy) cachedBundle = res;
        return cachedBundle || FALLBACK_BUNDLE;
      })
      .catch(() => FALLBACK_BUNDLE)
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

export function useLegalDocuments() {
  const [bundle, setBundle] = useState<LegalDocumentsBundle>(() => cachedBundle || FALLBACK_BUNDLE);

  useEffect(() => {
    let active = true;
    fetchLegalDocumentsOnce().then((res) => {
      if (active && res) setBundle(res);
    });
    return () => {
      active = false;
    };
  }, []);

  return {
    terms: bundle.terms || FALLBACK_BUNDLE.terms,
    privacy: bundle.privacy || FALLBACK_BUNDLE.privacy,
    termsVersion: bundle.terms?.version || bundle.terms_version || FALLBACK_TERMS_VERSION,
  };
}

interface LegalModalProps {
  doc: 'terms' | 'privacy' | null;
  onClose: () => void;
}

export default function LegalModal({ doc, onClose }: LegalModalProps) {
  const { terms, privacy } = useLegalDocuments();
  const { palette } = useTheme();
  const data: LegalDocument | null = doc === 'privacy' ? privacy : doc === 'terms' ? terms : null;

  return (
    <Modal visible={Boolean(doc)} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottomWidth: 1,
            borderBottomColor: '#E5E8F0',
            paddingHorizontal: 20,
            paddingVertical: 14,
            backgroundColor: '#F8F9FC',
          }}
        >
          <View style={{ flex: 1, paddingRight: 12 }}>
            <AppText
              variant="mono"
              style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.8, color: palette.blue }}
            >
              VenFlo · Legal {data?.version ? `· ${data.version}` : ''}
            </AppText>
            <AppText variant="display-semibold" style={{ fontSize: 19, color: '#0F172A', marginTop: 2 }}>
              {data?.title ?? 'Legal'}
            </AppText>
            {data?.updated ? (
              <AppText style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>{data.updated}</AppText>
            ) : null}
          </View>
          <TouchableOpacity
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close legal document"
            style={{
              paddingHorizontal: 14,
              paddingVertical: 8,
              borderRadius: 10,
              backgroundColor: palette.blue,
            }}
          >
            <AppText variant="body-semibold" style={{ fontSize: 13, color: '#FFFFFF' }}>
              Done
            </AppText>
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
          {data?.intro ? (
            <View
              style={{
                borderRadius: 14,
                borderWidth: 1,
                borderColor: '#DBE4FF',
                backgroundColor: '#F3F6FF',
                padding: 14,
              }}
            >
              <AppText style={{ fontSize: 13.5, lineHeight: 20, color: '#0F2864' }}>{data.intro}</AppText>
            </View>
          ) : null}

          {(data?.sections ?? []).map((section) => (
            <View key={section.heading} style={{ gap: 6 }}>
              <AppText variant="body-bold" style={{ fontSize: 14.5, color: '#0F172A' }}>
                {section.heading}
              </AppText>
              <AppText style={{ fontSize: 13.5, lineHeight: 21, color: '#334155' }}>{section.body}</AppText>
            </View>
          ))}

          <View
            style={{
              marginTop: 8,
              paddingTop: 14,
              borderTopWidth: 1,
              borderTopColor: '#E5E8F0',
            }}
          >
            <AppText style={{ fontSize: 12, color: '#64748B' }}>
              Appeals &amp; inquiries: {data?.appealEmail ?? 'admin@venflo.com'}
            </AppText>
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
