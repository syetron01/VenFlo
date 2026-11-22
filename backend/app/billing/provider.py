"""Payment provider abstraction.

Currently ships with `MockPaymentProvider` so the UI and backend flows can be
developed and tested end-to-end before wiring a live gateway (e.g. PayMongo or
Stripe). Implementing a real gateway only requires subclassing `PaymentProvider`
and selecting it in `get_payment_provider()`.
"""

from dataclasses import dataclass
from secrets import token_hex
from app.billing.plans import PlanSpec


@dataclass(frozen=True)
class CheckoutSessionResult:
    provider: str
    session_id: str
    checkout_mode: str  # "mock" | "redirect"
    checkout_url: str | None


class PaymentProvider:
    name: str = "base"

    async def create_checkout_session(
        self,
        *,
        reference: str,
        plan: PlanSpec,
        method: str,
        user_email: str,
        billing_name: str,
    ) -> CheckoutSessionResult:
        raise NotImplementedError


class MockPaymentProvider(PaymentProvider):
    """Sandbox provider that issues deterministic local checkout references."""

    name = "mock"

    async def create_checkout_session(
        self,
        *,
        reference: str,
        plan: PlanSpec,
        method: str,
        user_email: str,
        billing_name: str,
    ) -> CheckoutSessionResult:
        session_id = f"mock_cs_{token_hex(8)}"
        return CheckoutSessionResult(
            provider=self.name,
            session_id=session_id,
            checkout_mode="mock",
            checkout_url=None,
        )


def get_payment_provider() -> PaymentProvider:
    """Return the active payment provider.

    Future: inspect `settings.BILLING_PROVIDER` (e.g. 'paymongo', 'stripe')
    and return the corresponding live provider.
    """
    return MockPaymentProvider()
