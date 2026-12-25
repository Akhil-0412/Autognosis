"""Per-client rate limits and daily quotas, enforced in the API.

Identity: a paid plan is counted per subscription (shared office/mobile IPs
must not eat a paying customer's quota); free is counted per client IP.

Client IP: on Vercel only x-vercel-forwarded-for is used (the platform sets it,
a browser cannot spoof it). Elsewhere with TRUST_PROXY=1 the rightmost
x-forwarded-for hop is used (the one our own proxy added). Otherwise the socket
peer is used. x-vercel-forwarded-for is never trusted off Vercel.
"""

import os
import time
from typing import Optional

from fastapi import HTTPException, Request

from entitlements import Entitlement, resolve
from store import get_store

# Keep in step with src/lib/plans.ts. Plans that are "unlimited" there get a
# fair-use cap here so a leaked token cannot run up the Groq bill.
PLAN_DAILY = {"free": 15, "starter": 100, "pro": 1000, "enterprise": 1000}
RECEIPT_DAILY = {"free": 10, "starter": 50, "pro": 200, "enterprise": 200}
PLAN_PER_MINUTE = {"free": 5, "starter": 10, "pro": 20, "enterprise": 20}
WINDOW_S = 60

KINDS = {"analyze": PLAN_DAILY, "receipt": RECEIPT_DAILY}


def client_ip(request: Request) -> str:
    if os.getenv("VERCEL"):
        value = request.headers.get("x-vercel-forwarded-for", "").split(",")[0].strip()
        if value:
            return value
    elif os.getenv("TRUST_PROXY") == "1":
        # The rightmost hop is the one our own proxy appended; earlier ones are client-supplied.
        value = request.headers.get("x-forwarded-for", "").split(",")[-1].strip()
        if value:
            return value
    return request.client.host if request.client else "unknown"


def next_reset(now: Optional[float] = None) -> int:
    """Next 00:00 UTC, matching msUntilReset in src/lib/plans.ts."""
    now = now or time.time()
    return int(now // 86400 * 86400 + 86400)


def identity(request: Request, ent: Entitlement) -> str:
    return f"sub:{ent.subscription_id}" if ent.subscription_id else f"ip:{client_ip(request)}"


def _deny(code: str, message: str, retry: int, plan: str, limit: int) -> HTTPException:
    retry = max(1, retry)
    return HTTPException(
        status_code=429,
        detail={"code": code, "message": message, "retry_after_seconds": retry, "plan": plan, "limit": limit},
        headers={"Retry-After": str(retry)},
    )


def entitlement_of(request: Request) -> Entitlement:
    return resolve(request.headers.get("x-entitlement"))


def _day(now: float) -> str:
    return time.strftime("%Y%m%d", time.gmtime(now))


def used_today(kind: str, identity: str, now: Optional[float] = None) -> int:
    now = now or time.time()
    return int(get_store().get(f"q:{kind}:{identity}:{_day(now)}") or 0)


def limit_ip(request: Request, bucket: str, per_minute: int) -> None:
    """Plain per-IP limit for the cheap endpoints that still reach Stripe."""
    window = int(time.time() // WINDOW_S)
    if get_store().incr(f"rl:{bucket}:ip:{client_ip(request)}:{window}", WINDOW_S * 2) > per_minute:
        raise _deny("rate_limited", "Too many requests. Slow down.", (window + 1) * WINDOW_S - int(time.time()), "free", per_minute)


def guard(kind: str):
    """FastAPI dependency: short-window rate limit, then the daily quota."""
    table = KINDS[kind]

    def dependency(request: Request) -> Entitlement:
        ent = entitlement_of(request)
        ident = identity(request, ent)
        now = time.time()

        per_minute = PLAN_PER_MINUTE[ent.plan]
        window = int(now // WINDOW_S)
        if get_store().incr(f"rl:{kind}:{ident}:{window}", WINDOW_S * 2) > per_minute:
            raise _deny(
                "rate_limited",
                "You are sending requests too fast. Wait a moment and try again.",
                int((window + 1) * WINDOW_S - now),
                ent.plan,
                per_minute,
            )

        daily = table[ent.plan]
        if get_store().incr(f"q:{kind}:{ident}:{_day(now)}", 2 * 86400) > daily:
            raise _deny(
                "quota_exceeded",
                f"You have used today's {daily} {kind} requests on the {ent.plan} plan.",
                next_reset(now) - int(now),
                ent.plan,
                daily,
            )
        return ent

    return dependency
