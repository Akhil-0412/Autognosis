"""Stripe hosted Checkout for the paid plans.

Card details never touch this app: the browser is sent to Stripe's own page
and comes back with a session id, which is checked here (see entitlements.py)
before a signed plan token is issued. Prices are defined server side so a client cannot pick its own.
"""

import os
from typing import Any, Optional
from urllib.parse import urlsplit

import stripe
from schemas import PlanId

PLANS: dict[str, dict[str, Any]] = {
    "starter": {"name": "Autognosis Starter", "amount": 500},
    "pro": {"name": "Autognosis Pro Fleet", "amount": 1000},
    "enterprise": {"name": "Autognosis Enterprise", "amount": 1500},
}
CURRENCY = "usd"


class BillingUnavailable(RuntimeError):
    """Stripe is not configured on this deployment."""


def _client() -> stripe.StripeClient:
    key = os.getenv("STRIPE_SECRET_KEY", "").strip()
    if not key:
        raise BillingUnavailable("STRIPE_SECRET_KEY is not set.")
    return stripe.StripeClient(key)


def mode() -> Optional[str]:
    """Return "test" or "live" from the key prefix, or None when Stripe is not set up."""
    key = os.getenv("STRIPE_SECRET_KEY", "").strip()
    if not key:
        return None
    return "test" if key.startswith(("sk_test_", "rk_test_")) else "live"


def public_origin(request_host: Optional[str] = None) -> str:
    """The site's public URL, from APP_URL only.

    Forwarded Host headers are attacker-controlled, and this origin ends up in
    Stripe's success_url, so it must come from configuration. On a Vercel
    preview/development deploy APP_URL normally points at production, and
    sending the buyer there would silently drop them on another deployment, so
    checkout is refused unless the request's own Host matches APP_URL.
    """
    origin = os.getenv("APP_URL", "").strip().rstrip("/")
    parts = urlsplit(origin)
    if parts.scheme not in {"http", "https"} or not parts.hostname:
        raise BillingUnavailable("APP_URL is not set to the site's public URL.")
    if os.getenv("VERCEL") and os.getenv("VERCEL_ENV", "production") != "production":
        if (request_host or "").lower() != parts.netloc.lower():
            raise BillingUnavailable("Billing is only available on the production site; APP_URL does not match this deployment.")
    return origin


def create_checkout(plan_id: PlanId, email: Optional[str], origin: str, claim_reference: str) -> str:
    plan = PLANS[plan_id]
    params: dict[str, Any] = {
        "mode": "subscription",
        "line_items": [
            {
                "price_data": {
                    "currency": CURRENCY,
                    "unit_amount": plan["amount"],
                    "recurring": {"interval": "month"},
                    "product_data": {"name": plan["name"]},
                },
                "quantity": 1,
            }
        ],
        "success_url": f"{origin}/billing?session_id={{CHECKOUT_SESSION_ID}}",
        "cancel_url": f"{origin}/billing?checkout=cancelled",
        "client_reference_id": claim_reference,
        "metadata": {"plan_id": plan_id},
        "subscription_data": {"metadata": {"plan_id": plan_id}},
    }
    if email and "@" in email:
        params["customer_email"] = email

    session = _client().v1.checkout.sessions.create(params=params)  # type: ignore[arg-type]
    if not session.url:
        raise RuntimeError("Stripe did not return a checkout URL.")
    return session.url


def subscription_status(subscription_id: str) -> str:
    """Stripe's current status for a subscription: active, canceled, ..."""
    return _client().v1.subscriptions.retrieve(subscription_id).status


class ClaimError(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


def verify_claim(session_id: str, nonce: Optional[str], now: Optional[float] = None) -> tuple[str, str, dict]:
    """(plan_id, subscription_id, receipt) for a session this browser may claim.

    See the threat model in entitlements.py: the session id alone proves nothing.
    """
    import hmac
    import time

    import entitlements

    if not session_id.startswith("cs_") or len(session_id) > 255:
        raise ClaimError(400, "invalid_session", "That is not a checkout session id.")
    if not nonce:
        raise ClaimError(400, "claim_not_bound", "Start checkout from this browser, then return here.")
    try:
        session = _client().v1.checkout.sessions.retrieve(session_id)
    except stripe.InvalidRequestError:
        raise ClaimError(400, "invalid_session", "Checkout session not found.")
    except stripe.StripeError:
        raise ClaimError(503, "stripe_unavailable", "Could not reach Stripe. Try again shortly.")

    expected = entitlements.claim_reference(nonce)
    if not hmac.compare_digest(session.client_reference_id or "", expected):
        raise ClaimError(400, "claim_not_bound", "This checkout was not started from this browser.")
    if (now or time.time()) - (session.created or 0) > entitlements.CLAIM_WINDOW:
        raise ClaimError(400, "session_expired", "This checkout is too old to claim. Contact support.")

    metadata = session.metadata.to_dict() if session.metadata else {}
    plan_id = metadata.get("plan_id")
    sub = session.subscription
    sub_id = sub if isinstance(sub, str) else getattr(sub, "id", None)
    paid = session.status == "complete" and session.payment_status in {"paid", "no_payment_required"}
    if not paid or plan_id not in PLANS or not sub_id:
        raise ClaimError(402, "not_paid", "Stripe has not confirmed this payment yet.")
    try:
        active = subscription_status(sub_id) in entitlements.ACTIVE_STATUSES
    except stripe.StripeError:
        raise ClaimError(503, "stripe_unavailable", "Could not reach Stripe. Try again shortly.")
    if not active:
        raise ClaimError(402, "not_paid", "That subscription is not active.")
    receipt = {
        "id": session.id,
        "plan": plan_id,
        "amount": getattr(session, "amount_total", None),
        "currency": getattr(session, "currency", None),
        "invoice_url": None,
        "created": int(session.created or 0),
    }
    return plan_id, sub_id, receipt


def handle_event(event: Any) -> None:
    """React to a verified Stripe event. Safe to run twice for the same event.

    Stripe stays the source of truth: events only invalidate the status cache
    (so the next request re-asks Stripe, immune to out-of-order delivery),
    except subscription.deleted, which is terminal and is recorded directly.
    """
    import entitlements

    kind = event["type"]
    obj = event["data"]["object"]
    obj = obj.to_dict() if hasattr(obj, "to_dict") else obj  # StripeObject is not a dict
    if kind == "customer.subscription.deleted":
        entitlements.remember_subscription(obj["id"], False, ttl=86400)
    elif kind == "customer.subscription.updated":
        if obj.get("status") in {"canceled", "unpaid", "incomplete_expired"}:
            entitlements.remember_subscription(obj["id"], False, ttl=86400)
        else:
            entitlements.forget_subscription(obj["id"])
    elif kind == "checkout.session.completed":
        if obj.get("subscription"):
            entitlements.forget_subscription(obj["subscription"])
