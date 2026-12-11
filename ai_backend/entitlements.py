"""Server-side plan entitlement.

The plan is never taken from the browser. It comes from a signed token (header
X-Entitlement) that only this server can mint, and only after Stripe confirms
a paid subscription. Stripe stays the source of truth: the token names the
subscription and the server re-checks that subscription's status (cached for
CACHE_TTL seconds), so a cancelled or lapsed subscription downgrades to free
even though the token itself is still unexpired. Webhooks refresh that cache.

Token: "v1.<b64url json payload>.<b64url HMAC-SHA256>", key ENTITLEMENT_SECRET.
A missing, malformed, tampered or expired token is simply the free plan.

THREAT MODEL for claiming (POST /api/billing/claim)
- A Checkout session id is not a secret (URL, history, referrer, screenshots).
  If knowing it were enough, anyone holding someone else's id could mint a token
  for their subscription. So the id alone is never enough:
  1. At checkout creation the server sets an HttpOnly cookie holding a random
     nonce and writes HMAC(secret, nonce) into the session's client_reference_id.
     /claim requires the cookie, so only the browser that started checkout can
     claim. The nonce cannot be derived from the session id.
  2. The session must be paid and under CLAIM_WINDOW old, so old leaked ids die.
  3. The subscription must be active right now.
- Residual: someone who steals both the cookie and the id, or the token, gets
  that one subscription's plan until it is cancelled. Tokens are bearer
  credentials like any session cookie; keep them out of logs and URLs.
- Cross-origin deployments (VITE_API_URL on another site) do not send the cookie
  and cannot claim; host the API on the site's origin, as vercel.json does.
"""

import base64
import hashlib
import hmac
import json
import logging
import os
import secrets
import time
from dataclasses import dataclass
from typing import Optional

from store import get_store

logger = logging.getLogger("autognosis.entitlements")

PAID_PLANS = ("starter", "pro", "enterprise")
TOKEN_TTL = 365 * 24 * 3600  # Stripe status, not expiry, ends access
CLAIM_WINDOW = 24 * 3600
CACHE_TTL = 300
ACTIVE_STATUSES = {"active", "trialing"}
CLAIM_COOKIE = "ag_claim"


class EntitlementUnconfigured(RuntimeError):
    """ENTITLEMENT_SECRET is missing or too short."""


def _secret() -> bytes:
    value = os.getenv("ENTITLEMENT_SECRET", "").strip()
    if len(value) < 32:
        raise EntitlementUnconfigured("ENTITLEMENT_SECRET must be set (32+ characters).")
    return value.encode()


def _b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def _sign(data: str) -> str:
    return _b64(hmac.new(_secret(), data.encode(), hashlib.sha256).digest())


def mint_token(plan: str, subscription_id: str, now: Optional[float] = None) -> tuple[str, int]:
    exp = int((now or time.time()) + TOKEN_TTL)
    body = _b64(json.dumps({"plan": plan, "sub": subscription_id, "exp": exp}, separators=(",", ":")).encode())
    return f"v1.{body}.{_sign('v1.' + body)}", exp


def verify_token(token: Optional[str], now: Optional[float] = None) -> Optional[dict]:
    """The payload of a genuine, unexpired token, else None. Never raises."""
    try:
        version, body, sig = (token or "").split(".")
        if version != "v1" or not hmac.compare_digest(sig, _sign(f"v1.{body}")):
            return None
        payload = json.loads(_unb64(body))
        if payload["exp"] <= (now or time.time()) or payload["plan"] not in PAID_PLANS:
            return None
        if not isinstance(payload["sub"], str) or not payload["sub"]:
            return None
        return payload
    except Exception:  # bad shape, bad base64, unconfigured secret: all mean "free"
        return None


# ── Claim binding (cookie nonce <-> Stripe client_reference_id) ───────────────

def new_claim_binding() -> tuple[str, str]:
    """(nonce for the cookie, reference for the Stripe session)."""
    nonce = secrets.token_urlsafe(24)
    return nonce, claim_reference(nonce)


def claim_reference(nonce: str) -> str:
    return _sign("claim." + nonce)[:40]


# ── Subscription status (Stripe is the source of truth) ───────────────────────

def _sub_key(sub_id: str) -> str:
    return f"sub:{sub_id}"


def remember_subscription(sub_id: str, active: bool, ttl: int = CACHE_TTL) -> None:
    get_store().set(_sub_key(sub_id), "1" if active else "0", ttl)


def forget_subscription(sub_id: str) -> None:
    get_store().delete(_sub_key(sub_id))


def subscription_active(sub_id: str) -> bool:
    cached = get_store().get(_sub_key(sub_id))
    if cached is not None:
        return cached == "1"
    import billing  # local: billing imports this module

    try:
        active = billing.subscription_status(sub_id) in ACTIVE_STATUSES
        remember_subscription(sub_id, active)
    except billing.BillingUnavailable:
        return True  # no Stripe configured: the signed token is all we have
    except Exception as exc:
        # Stripe outage must not lock paying users out. Trust the token for a
        # minute (it was minted only after a verified payment) then retry.
        logger.warning("subscription re-check failed: %s", type(exc).__name__)
        remember_subscription(sub_id, True, ttl=60)
        return True
    return active


@dataclass
class Entitlement:
    plan: str = "free"
    subscription_id: Optional[str] = None
    expires_at: Optional[int] = None


def resolve(token: Optional[str]) -> Entitlement:
    payload = verify_token(token)
    if payload is None or not subscription_active(payload["sub"]):
        return Entitlement()
    return Entitlement(payload["plan"], payload["sub"], payload["exp"])
