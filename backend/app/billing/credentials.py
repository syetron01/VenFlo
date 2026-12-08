"""Payment credential validation & masking helpers (scaffolded for future gateway integration).

Accepts any structurally valid payment credentials and returns a safe masked
summary for storage in `Pay_Meta`. Raw card numbers and CVVs are never stored.
"""

import re
from typing import Any


class CredentialValidationError(ValueError):
    """Raised when submitted payment credentials fail format validation."""


def _infer_card_brand(digits: str) -> str:
    if digits.startswith("4"):
        return "Visa"
    if re.match(r"^(5[1-5]|2[2-7])", digits):
        return "Mastercard"
    if digits.startswith("35"):
        return "JCB"
    if digits.startswith(("34", "37")):
        return "Amex"
    return "Card"


def _validate_card(creds: dict[str, Any]) -> dict[str, Any]:
    holder = str(creds.get("cardholder_name") or "").strip()
    if len(holder) < 2:
        raise CredentialValidationError("Cardholder name is required.")

    raw_number = re.sub(r"[\s-]+", "", str(creds.get("card_number") or ""))
    if not raw_number.isdigit() or not (13 <= len(raw_number) <= 19):
        raise CredentialValidationError("Card number must be 13 to 19 digits.")

    expiry = str(creds.get("expiry") or "").strip()
    match = re.fullmatch(r"(0[1-9]|1[0-2])\/(\d{2})", expiry)
    if not match:
        raise CredentialValidationError("Card expiry must be in MM/YY format.")

    cvv = str(creds.get("cvv") or "").strip()
    if not cvv.isdigit() or not (3 <= len(cvv) <= 4):
        raise CredentialValidationError("Security code (CVV) must be 3 or 4 digits.")

    last4 = raw_number[-4:]
    brand = _infer_card_brand(raw_number)
    return {
        "type": "card",
        "brand": brand,
        "last4": last4,
        "expiry": expiry,
        "cardholder_name": holder,
        "display": f"{brand} •••• {last4}",
    }


def _validate_ewallet(method: str, creds: dict[str, Any]) -> dict[str, Any]:
    raw_mobile = re.sub(r"[\s-]+", "", str(creds.get("mobile_number") or ""))
    if raw_mobile.startswith("+63"):
        raw_mobile = "0" + raw_mobile[3:]
    elif raw_mobile.startswith("63") and len(raw_mobile) == 12:
        raw_mobile = "0" + raw_mobile[2:]
    elif raw_mobile.startswith("9") and len(raw_mobile) == 10:
        raw_mobile = "0" + raw_mobile
    if not re.fullmatch(r"09\d{9}", raw_mobile):
        raise CredentialValidationError(
            f"Enter a valid Philippine mobile number for {method.upper()} (e.g. 09171234567)."
        )

    account_name = str(creds.get("account_name") or "").strip()
    if len(account_name) < 2:
        raise CredentialValidationError("Wallet account name is required.")

    masked = f"{raw_mobile[:4]}••••{raw_mobile[-3:]}"
    return {
        "type": method,
        "account_name": account_name,
        "masked_mobile": masked,
        "display": f"{method.upper()} ({masked})",
    }


def _validate_bank(creds: dict[str, Any]) -> dict[str, Any]:
    bank_name = str(creds.get("bank_name") or "").strip()
    if len(bank_name) < 2:
        raise CredentialValidationError("Select or enter a bank name.")

    account_name = str(creds.get("account_name") or "").strip()
    if len(account_name) < 2:
        raise CredentialValidationError("Bank account holder name is required.")

    raw_ref = re.sub(r"\s+", "", str(creds.get("account_reference") or ""))
    if len(raw_ref) < 4:
        raise CredentialValidationError("Account or reference number must be at least 4 characters.")

    last4 = raw_ref[-4:]
    return {
        "type": "bank_transfer",
        "bank_name": bank_name,
        "account_name": account_name,
        "account_last4": last4,
        "display": f"{bank_name} •••• {last4}",
    }


def validate_and_mask_credentials(method: str, creds: dict[str, Any] | None) -> dict[str, Any] | None:
    """Validate credentials for `method` and return a safe masked summary dict."""
    if creds is None:
        return None
    if not isinstance(creds, dict):
        raise CredentialValidationError("Payment credentials must be an object.")

    if method == "card":
        return _validate_card(creds)
    if method in ("gcash", "maya"):
        return _validate_ewallet(method, creds)
    if method == "bank_transfer":
        return _validate_bank(creds)
    raise CredentialValidationError(f"Unsupported payment method '{method}'.")
