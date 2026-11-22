"""Canonical plan catalog and supported payment methods for VenFlo."""

from dataclasses import dataclass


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
        }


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
        description="Full access to AI venue capture, crowd simulation, auto-fix, and RA 9514 PDF exports.",
        features=(
            "Unlimited active projects",
            "AI 4-corner venue capture & blueprint import",
            "Heuristic constraint solver & AI auto-fix",
            "Crowd-flow simulation & 2D heatmaps",
            "Pro Asset Library & preliminary RA 9514 PDF export",
            "Offline mobile sync",
        ),
    ),
    "premium_annual": PlanSpec(
        id="premium_annual",
        name="Premium Annual",
        tier="premium",
        billing_cycle="annual",
        duration_days=365,
        amount_centavos=479000,  # ₱4,790.00 (~20% off ₱5,988)
        currency="PHP",
        badge="Save 20%",
        description="Best value for recurring MICE event teams — billed once a year.",
        features=(
            "Everything in Premium Monthly",
            "2 months free compared to monthly billing",
            "Priority compliance rule & template updates",
        ),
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
