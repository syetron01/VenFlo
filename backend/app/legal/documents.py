"""
Single source of truth for VenFlo Terms & Conditions and Privacy Policy.

Served via `/legal/terms`, `/legal/privacy`, and `/legal/documents` so Web,
Mobile, and automated moderation/billing rules always reference the same
versioned policy text and constants.
"""

from copy import deepcopy

CURRENT_TERMS_VERSION = "2026-12-v1"
CURRENT_PRIVACY_VERSION = "2026-12-v1"
APPEAL_EMAIL = "admin@venflo.com"
APPEAL_SLA = "3–5 business days"
GRACE_PERIOD_DAYS = 3
STRIKE_DECAY_DAYS = 30

# Shared by both the Terms text and the automated moderation engine.
STRIKE_LADDER = [
    {
        "strike": 1,
        "action": "warning",
        "label": "Warning",
        "duration_hours": None,
        "summary": "In-app notice and audit log recorded; account remains active.",
    },
    {
        "strike": 2,
        "action": "flagged",
        "label": "Account Flagged",
        "duration_hours": None,
        "summary": "Account marked flagged for administrator review; full access retained.",
    },
    {
        "strike": 3,
        "action": "block_24h",
        "label": "Short Timed Block (24 Hours)",
        "duration_hours": 24,
        "summary": "24-hour automatic suspension; automatically unblocks upon expiry.",
    },
    {
        "strike": 4,
        "action": "block_7d",
        "label": "Extended Timed Block (7 Days)",
        "duration_hours": 168,
        "summary": "7-day (168-hour) automatic suspension; automatically unblocks upon expiry.",
    },
    {
        "strike": 5,
        "action": "block_permanent",
        "label": "Permanent Block",
        "duration_hours": None,
        "summary": "Indefinite suspension pending administrator appeal review.",
    },
]

_TERMS_DOCUMENT = {
    "key": "terms",
    "version": CURRENT_TERMS_VERSION,
    "title": "Terms & Conditions",
    "updated": "Effective December 2026",
    "appealEmail": APPEAL_EMAIL,
    "appealSla": APPEAL_SLA,
    "gracePeriodDays": GRACE_PERIOD_DAYS,
    "strikeDecayDays": STRIKE_DECAY_DAYS,
    "strikeLadder": STRIKE_LADDER,
    "intro": (
        "These Terms and Conditions govern your access to and use of VenFlo, a web and "
        "mobile spatial optimization, crowd-flow analytics, and fire-code compliance "
        "decision-support platform for indoor MICE event floor planning. By creating an "
        "account or continuing to use VenFlo, you agree to these Terms and our Privacy Policy."
    ),
    "sections": [
        {
            "heading": "1. Account Eligibility, Identity & Security",
            "body": (
                "You must provide accurate, current registration information and be at least 18 "
                "years old or authorized to act for your organization. Each person or organization "
                "may hold only one Free-tier account; creating multiple accounts to bypass project "
                "caps, asset limits, or enforcement actions is prohibited. You are responsible for "
                "safeguarding your credentials and all activity under your account. To defend "
                "against brute-force or unauthorized access, VenFlo may automatically apply "
                "temporary sign-in cooldowns, revoke active sessions, or flag an account for review."
            ),
        },
        {
            "heading": "2. Subscriptions, Billing, Grace Period & Downgrades",
            "body": (
                "Free accounts (PHP 0) include up to 2 active projects, manual floor-plan setup, "
                "the standard asset library, real-time RA 9514 compliance checking, Fire Code "
                "references, and read-only mobile viewing. Premium plans (Monthly at PHP 499/month "
                "or Annual at PHP 4,790/year, ~20% off) unlock unlimited active projects, the Pro "
                "Asset Library, Auto-Arrange, Version History CSV exports, mobile report sharing, "
                "priority email support, and the following monthly quotas: 1,000,000 AI tokens "
                "(Layout Assistant chat and compliance Q&A), 10 AI venue captures, 5 AI blueprint "
                "generations, 100 heuristic Auto-Fix runs, 30 crowd simulations, and 25 preliminary "
                "RA 9514 PDF exports. Monthly quotas reset on the 1st of each calendar month "
                "(Asia/Manila), do not roll over, and are not granted upfront on Annual plans. "
                "Reaching a monthly quota pauses that feature until the next reset without issuing "
                "a moderation strike. You may cancel renewal at any time; cancellation takes effect "
                "at the end of your paid billing period. If a Premium subscription is not renewed, "
                "VenFlo grants a 3-day grace period with renewal reminders before automatically "
                "transitioning your account to the Free tier. Upon downgrade, your 2 most recently "
                "updated active projects remain active and any excess active projects are "
                "automatically archived. Auto-archived projects are never deleted and remain "
                "viewable and usable, and Pro assets already placed in existing layouts remain "
                "intact, while creating new active projects beyond the Free cap or placing new "
                "Pro assets requires Premium."
            ),
        },
        {
            "heading": "3. Acceptable Use & Fair-Use Quotas",
            "body": (
                "You agree to use VenFlo solely for lawful event planning and safety analysis. "
                "You may not: (a) attempt to bypass Free/Premium gates, project caps, Pro asset "
                "restrictions, or API controls; (b) flood, scrape, or abuse AI endpoints (Gemini "
                "chat, NLP queries, venue capture) or crowd-simulation workers beyond reasonable "
                "fair-use limits; (c) upload malware, corrupted files, or non-venue/inappropriate "
                "imagery; (d) alter or misrepresent VenFlo outputs as official government "
                "certifications or misuse public Responder Brief (/r/:token) share links; or "
                "(e) probe, disrupt, or interfere with VenFlo servers, WebSockets, or other users."
            ),
        },
        {
            "heading": "4. Account States, Automated Enforcement & Strike Ladder",
            "body": (
                "Accounts operate in three states: Active (normal access per tier), Flagged "
                "(marked for administrator review while retaining full access so active event "
                "workflows are not abruptly interrupted), and Blocked (temporarily or permanently "
                "suspended, with immediate revocation of active sessions). Unless severe abuse "
                "warrants immediate suspension, automated enforcement follows a 5-step strike "
                "ladder: Strike 1 issues a warning notice; Strike 2 flags the account for review "
                "(full access retained); Strike 3 applies a 24-hour timed block; Strike 4 applies "
                "a 7-day timed block; and Strike 5 applies a permanent block pending administrator "
                "review. Strikes expire automatically after 30 days of clean activity or when an "
                "administrator approves and clears the account."
            ),
        },
        {
            "heading": "5. Suspension Notice, Automatic Unblocking & Appeals",
            "body": (
                "Whenever an account is suspended, VenFlo displays the reason, start time, "
                "duration (or permanent status), and any administrator notes across web and mobile. "
                "Timed suspensions automatically restore your account to Active once the duration "
                "elapses. If you believe a flag or suspension was applied in error, you may appeal "
                f"by emailing {APPEAL_EMAIL} (or using Request Review on the suspension dialog). "
                f"Administrators aim to review appeals within {APPEAL_SLA}."
            ),
        },
        {
            "heading": "6. Fire Code Compliance Disclaimer (RA 9514) & Public Sharing",
            "body": (
                "VenFlo evaluates floor plans using a deterministic, rule-based engine grounded in "
                "Republic Act No. 9514 (Fire Code of the Philippines of 2008) and its 2019 Revised "
                "Implementing Rules and Regulations (RIRR). All compliance scores, violation flags, "
                "crowd-flow simulations, and exported reports are preliminary decision-support "
                "outputs and do not replace formal inspection, endorsement, or certification by a "
                "licensed fire safety practitioner or the Bureau of Fire Protection (BFP). You are "
                "responsible for verifying physical venue dimensions, doors, exits, and occupancy "
                "classifications, and for managing access to any public Responder Brief share links "
                "and passcodes you create."
            ),
        },
        {
            "heading": "7. Content Ownership & Data Retention",
            "body": (
                "You retain ownership of all floor plans, venue photos, blueprints, and project "
                "records you upload or create. You grant VenFlo the limited license needed to "
                "store, process, and display that content to operate the service. Project data is "
                "preserved during temporary suspensions and post-expiry auto-archiving. Security, "
                "billing, and moderation audit logs are retained for platform integrity and "
                "compliance traceability."
            ),
        },
        {
            "heading": "8. Modifications to These Terms",
            "body": (
                "We may update these Terms as VenFlo evolves. Each revision carries a version "
                "identifier and effective date and is accessible from registration, account "
                "settings, and suspension notices on both web and mobile. Continued use of VenFlo "
                "after an updated version is published constitutes acceptance of the revised Terms."
            ),
        },
    ],
}

_PRIVACY_DOCUMENT = {
    "key": "privacy",
    "version": CURRENT_PRIVACY_VERSION,
    "title": "Privacy Policy",
    "updated": "Effective December 2026",
    "appealEmail": APPEAL_EMAIL,
    "intro": (
        "This Privacy Policy explains what information VenFlo collects, how we use and "
        "protect it, and the controls available to you across web and mobile."
    ),
    "sections": [
        {
            "heading": "1. Information We Collect",
            "body": (
                "We collect account details (name, email address, organization, subscription tier, "
                "and terms acceptance metadata), project content (floor plans, venue photos, "
                "blueprints, asset placements, and compliance/simulation outputs), billing records "
                "(masked payment method identifiers and transaction references — never raw card "
                "numbers or CVV), and security/audit logs (sign-in activity, IP addresses, and "
                "policy enforcement events)."
            ),
        },
        {
            "heading": "2. How We Use Your Information",
            "body": (
                "We use your information to authenticate your account, run floor-plan geometry, "
                "compliance, and crowd-simulation workflows, process subscription entitlements, "
                "deliver in-app notifications, enforce our Terms & Conditions and fair-use quotas, "
                "and maintain the platform's security audit trail."
            ),
        },
        {
            "heading": "3. Venue Photos, Blueprints & AI Processing",
            "body": (
                "Uploaded venue photos and blueprints are processed to reconstruct scaled floor "
                "plans and assist with layout planning. They are stored solely for your projects "
                "and are never sold or used for third-party advertising."
            ),
        },
        {
            "heading": "4. Sharing & Service Providers",
            "body": (
                "We do not sell personal information. Data is shared only with infrastructure "
                "providers that power authentication, database hosting, and AI processing, or "
                "where required by law or a valid regulatory request. Content you explicitly share "
                "via a Responder Brief (/r/:token) link is accessible to anyone with that link "
                "and its optional passcode until you revoke it."
            ),
        },
        {
            "heading": "5. Retention & Security",
            "body": (
                "Project data is retained while your account exists unless you delete a project. "
                "Security, billing, and moderation logs are retained to support platform safety "
                "and dispute resolution. We use encryption in transit and role-based access "
                "controls, though no online system can guarantee absolute security."
            ),
        },
        {
            "heading": "6. Your Choices & Contact",
            "body": (
                "You can update your profile, preferences, billing plan, and projects directly in "
                "VenFlo Settings, and revoke shared links at any time. For password resets, "
                "account appeals, or data requests, contact our administrator at "
                f"{APPEAL_EMAIL}."
            ),
        },
    ],
}

_DOCUMENTS = {
    "terms": _TERMS_DOCUMENT,
    "privacy": _PRIVACY_DOCUMENT,
}


def get_legal_document(key: str) -> dict | None:
    doc = _DOCUMENTS.get(key)
    return deepcopy(doc) if doc is not None else None


def get_legal_documents_bundle() -> dict:
    return {
        "terms_version": CURRENT_TERMS_VERSION,
        "privacy_version": CURRENT_PRIVACY_VERSION,
        "appeal_email": APPEAL_EMAIL,
        "terms": deepcopy(_TERMS_DOCUMENT),
        "privacy": deepcopy(_PRIVACY_DOCUMENT),
    }
