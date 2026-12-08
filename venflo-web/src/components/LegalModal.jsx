import { useEffect, useState } from 'react';
import { legalApi } from '../api/endpoints';

export const FALLBACK_TERMS_VERSION = '2026-12-v1';

const FALLBACK_LEGAL = {
  terms: {
    key: 'terms',
    version: FALLBACK_TERMS_VERSION,
    title: 'Terms & Conditions',
    updated: 'Effective December 2026',
    intro:
      'These Terms and Conditions govern your access to and use of VenFlo, a web and mobile spatial optimization, crowd-flow analytics, and fire-code compliance decision-support platform for indoor MICE event floor planning.',
    sections: [
      {
        heading: '1. Account Eligibility, Identity & Security',
        body: 'You must provide accurate, current registration information and be at least 18 years old or authorized to act for your organization. Only one Free-tier account is permitted per person or organization. Repeated failed sign-in attempts or anomalous access may trigger automated cooldowns or account review.',
      },
      {
        heading: '2. Subscriptions, Billing, Grace Period & Downgrades',
        body: 'Free accounts (PHP 0) include up to 2 active projects and standard assets. Premium plans (PHP 499/month or PHP 4,790/year, ~20% off) unlock unlimited active projects, Pro assets, Auto-Arrange, Version CSV export, mobile report sharing, priority email support, and monthly quotas: 1,000,000 AI tokens, 10 AI venue captures, 5 AI blueprint generations, 100 heuristic Auto-Fix runs, 30 crowd simulations, and 25 preliminary RA 9514 PDF exports. Monthly limits reset on the 1st of each calendar month with no rollover. Unrenewed Premium subscriptions receive a 3-day grace period before automatically downgrading to Free; excess active projects beyond the 2 most recently updated are automatically archived but remain viewable and usable.',
      },
      {
        heading: '3. Acceptable Use & Fair-Use Quotas',
        body: 'You may not bypass Free/Premium feature gates, flood AI or crowd-simulation endpoints beyond fair-use limits, upload harmful or non-venue files, falsify compliance records, or disrupt the platform.',
      },
      {
        heading: '4. Account States, Automated Enforcement & Strike Ladder',
        body: 'Accounts operate as Active, Flagged (retains full access while awaiting administrator review), or Blocked (temporary timed suspension with automatic unblocking, or permanent suspension). Automated enforcement follows a 5-step strike ladder (Warning, Flagged, 24h Block, 7d Block, Permanent Block) with 30-day strike decay, subject to immediate escalation for severe abuse.',
      },
      {
        heading: '5. Suspension Notice, Automatic Unblocking & Appeals',
        body: 'Blocked accounts display the reason, start time, duration, and administrator notes. Timed blocks auto-unblock on expiry. Appeals may be sent to admin@venflo.com and are reviewed within 3–5 business days.',
      },
      {
        heading: '6. Fire Code Compliance Disclaimer (RA 9514) & Public Sharing',
        body: 'VenFlo provides deterministic decision support grounded in Republic Act No. 9514 and its 2019 RIRR. Outputs are preliminary and do not replace formal review or certification by a licensed fire safety practitioner or the Bureau of Fire Protection (BFP).',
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
    intro:
      'This Privacy Policy explains what information VenFlo collects, how we use and protect it, and the controls available to you across web and mobile.',
    sections: [
      {
        heading: '1. Information We Collect',
        body: 'Account details (name, email, organization, tier, and terms acceptance metadata), project content (floor plans, venue photos, blueprints, placements), masked billing records, and security/audit logs.',
      },
      {
        heading: '2. How We Use Your Information',
        body: 'To authenticate accounts, run layout, compliance, and simulation workflows, process subscriptions, enforce Terms & Conditions and fair-use quotas, and maintain the security audit trail.',
      },
      {
        heading: '3. Venue Photos, Blueprints & AI Processing',
        body: 'Uploaded venue photos and blueprints are processed solely for your projects and are never sold or used for third-party advertising.',
      },
      {
        heading: '4. Sharing & Service Providers',
        body: 'We do not sell personal information. Data is shared only with infrastructure providers powering authentication, hosting, and AI processing, or as required by law. Public Responder Brief links are accessible to anyone with the link and optional passcode until revoked.',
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

let cachedBundle = null;
let inflightRequest = null;

export function fetchLegalDocumentsOnce() {
  if (cachedBundle) return Promise.resolve(cachedBundle);
  if (!inflightRequest) {
    inflightRequest = legalApi
      .getDocuments()
      .then((res) => {
        if (res?.terms && res?.privacy) {
          cachedBundle = res;
        }
        return cachedBundle || FALLBACK_LEGAL;
      })
      .catch(() => FALLBACK_LEGAL)
      .finally(() => {
        inflightRequest = null;
      });
  }
  return inflightRequest;
}

export function useLegalDocuments() {
  const [bundle, setBundle] = useState(() => cachedBundle || FALLBACK_LEGAL);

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
    terms: bundle.terms || FALLBACK_LEGAL.terms,
    privacy: bundle.privacy || FALLBACK_LEGAL.privacy,
    termsVersion: bundle.terms?.version || bundle.terms_version || FALLBACK_TERMS_VERSION,
  };
}

export default function LegalModal({ doc, onClose }) {
  const { terms, privacy } = useLegalDocuments();

  useEffect(() => {
    if (!doc) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [doc, onClose]);

  if (!doc) return null;
  const data = doc === 'privacy' ? privacy : terms;
  if (!data) return null;

  return (
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center p-4"
      style={{ background: 'rgba(14, 23, 64, 0.68)', backdropFilter: 'blur(4px)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="venflo-legal-title"
        className="flex max-h-[86vh] w-full max-w-[640px] flex-col overflow-hidden rounded-[20px] border border-venflo-border bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-venflo-border bg-venflo-gray-50 px-6 py-5">
          <div>
            <p className="font-['IBM_Plex_Mono'] text-[10.5px] font-semibold uppercase tracking-[0.08em] text-venflo-blue">
              VenFlo · Legal {data.version ? `· ${data.version}` : ''}
            </p>
            <h2
              id="venflo-legal-title"
              className="mt-1 text-[19px] font-bold text-venflo-blue-dark"
              style={{ fontFamily: "'Space Grotesk', sans-serif" }}
            >
              {data.title}
            </h2>
            <p className="mt-0.5 text-[12px] text-venflo-text-soft">{data.updated}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${data.title}`}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-venflo-border bg-white text-[18px] leading-none text-venflo-gray-700 hover:bg-venflo-gray-100"
          >
            &times;
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5 text-[13px] leading-relaxed text-venflo-gray-700">
          <p className="rounded-xl border border-venflo-border bg-venflo-blue-tint/40 p-3.5 text-[13px] text-venflo-blue-dark">
            {data.intro}
          </p>
          {(data.sections || []).map((section) => (
            <section key={section.heading} className="space-y-1">
              <h3 className="text-[13.5px] font-bold text-venflo-gray-900">{section.heading}</h3>
              <p>{section.body}</p>
            </section>
          ))}
        </div>

        <div className="flex items-center justify-between border-t border-venflo-border bg-white px-6 py-3.5">
          <span className="font-['IBM_Plex_Mono'] text-[11px] text-venflo-text-soft">
            Appeals &amp; inquiries: {data.appealEmail || 'admin@venflo.com'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-venflo-blue px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-venflo-blue-light"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
