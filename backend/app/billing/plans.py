"""Canonical plan catalog, monthly quotas, and supported payment methods for VenFlo."""

from dataclasses import dataclass

# Calendar-month Premium quotas (reset 1st of each month, Asia/Manila UTC+8).
# Unused monthly quotas do not roll over.
PREMIUM_MONTHLY_QUOTAS: dict[str, dict] = {
    "ai_tokens": {
        "label": "AI Tokens",
        "limit": 1_000_000,
        "unit": "tokens",
    },
    "venue_captures": {
        "label": "AI Venue Captures",
        "limit": 10,
        "unit": "captures",
    },
    "blueprint_generations": {
        "label": "AI Blueprint Generations",
        "limit": 5,
        "unit": "generations",
    },
    "auto_fix_runs": {
        "label": "Heuristic Auto-Fix Runs",
        "limit": 100,
        "unit": "runs",
    },
    "simulations": {
        "label": "Crowd Simulations",
        "limit": 30,
        "unit": "runs",
    },
    "pdf_exports": {
        "label": "Preliminary RA 9514 PDF Exports",
        "limit": 25,
        "unit": "exports",
    },
}


@dataclass(frozen=True)
class PlanSpec:
    id: str
    name: str
    tier: str
    billing_cycle: str
    duration_days: int
    amount_centavos: int
    currency: str
    badge: str | None
    description: str
    features: tuple[str, ...]
    monthly_quotas: dict[str, dict]

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "name": self.name,
            "tier": self.tier,
            "billing_cycle": self.billing_cycle,
            "duration_days": self.duration_days,
            "amount_centavos": self.amount_centavos,
            "amount": self.amount_centavos / 100,
            "currency": self.currency,
            "badge": self.badge,
            "description": self.description,
            "features": list(self.features),
            "monthly_quotas": {k: dict(v) for k, v in self.monthly_quotas.items()},
        }


_PREMIUM_FEATURES: tuple[str, ...] = (
    "Unlimited active projects & Pro Asset Library",
    "1,000,000 AI tokens / month (Layout Assistant & Compliance Q&A)",
    "10 AI venue captures & 5 AI blueprint generations / month",
    "100 Heuristic Auto-Fix runs & Auto-Arrange / month",
    "30 crowd simulations & 2D heatmaps / month",
    "25 preliminary RA 9514 PDF exports & Version CSV export / month",
    "Mobile: full viewer and compliance report sharing",
    "Priority email support (monthly limits reset every month; no rollover)",
)


PLANS: dict[str, PlanSpec] = {
    "premium_monthly": PlanSpec(
        id="premium_monthly",
        name="Premium Monthly",
        tier="premium",
        billing_cycle="monthly",
        duration_days=30,
        amount_centavos=49900,  # ₱499.00
        currency="PHP",
        badge="Flexible",
        description="Full access to AI venue capture, crowd simulation, heuristic auto-fix, and RA 9514 PDF exports.",
        features=_PREMIUM_FEATURES,
        monthly_quotas=PREMIUM_MONTHLY_QUOTAS,
    ),
    "premium_annual": PlanSpec(
        id="premium_annual",
        name="Premium Annual",
        tier="premium",
        billing_cycle="annual",
        duration_days=365,
        amount_centavos=479000,  # ₱4,790.00 (~₱399/mo, 20% off)
        currency="PHP",
        badge="Save 20%",
        description="Same features and monthly limits as Premium Monthly — save ₱1,198 a year (limits reset monthly).",
        features=(
            "Save ₱1,198/year (~₱399/month, 20% off)",
            "Same monthly limits as Premium Monthly (reset every month; not granted upfront)",
            *_PREMIUM_FEATURES,
        ),
        monthly_quotas=PREMIUM_MONTHLY_QUOTAS,
    ),
}

PAYMENT_METHODS: tuple[dict, ...] = (
    {
        "id": "gcash",
        "label": "GCash",
        "description": "Instant e-wallet checkout via GCash mobile approval.",
        "category": "e-wallet",
    },
    {
        "id": "maya",
        "label": "Maya",
        "description": "Pay with Maya wallet or virtual card.",
        "category": "e-wallet",
    },
    {
        "id": "card",
        "label": "Credit / Debit Card",
        "description": "Visa, Mastercard, or JCB.",
        "category": "card",
    },
    {
        "id": "bank_transfer",
        "label": "Online Bank Transfer",
        "description": "BPI, UnionBank, or InstaPay / PESONet.",
        "category": "bank",
    },
)

VALID_PAYMENT_METHOD_IDS = {m["id"] for m in PAYMENT_METHODS}
