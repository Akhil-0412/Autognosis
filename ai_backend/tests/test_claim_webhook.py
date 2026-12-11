import hashlib
import hmac
import json
import time

import pytest
import stripe
from fastapi.testclient import TestClient

import billing
import entitlements
import main
from store import get_store

NONCE = "nonce-for-this-browser"
WHSEC = "whsec_test"


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("APP_URL", "https://app.example")
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_x")
    monkeypatch.setenv("STRIPE_WEBHOOK_SECRET", WHSEC)
    return TestClient(main.app)


def _session(**over):
    body = {
        "id": "cs_test_1", "object": "checkout.session", "status": "complete", "payment_status": "paid",
        "metadata": {"plan_id": "pro"}, "created": int(time.time()), "subscription": "sub_1",
        "client_reference_id": entitlements.claim_reference(NONCE),
    }
    body.update(over)
    return stripe.checkout.Session.construct_from(body, "sk_test_x")


class _Client:
    def __init__(self, session, sub_status="active"):
        sessions = type("S", (), {"retrieve": lambda _s, sid, params=None: session})()
        subs = type("U", (), {"retrieve": lambda _s, sid: type("Sub", (), {"status": sub_status})()})()
        self.v1 = type("V1", (), {"checkout": type("C", (), {"sessions": sessions})(), "subscriptions": subs})()


def _claim(client, monkeypatch, session=None, status="active", nonce=NONCE, sid="cs_test_1"):
    monkeypatch.setattr(billing, "_client", lambda: _Client(session or _session(), status))
    cookies = {entitlements.CLAIM_COOKIE: nonce} if nonce else {}
    return client.post("/api/billing/claim", json={"session_id": sid}, cookies=cookies)


def test_claim_returns_a_token_for_the_paid_plan(client, monkeypatch):
    res = _claim(client, monkeypatch)
    assert res.status_code == 200 and res.json()["plan"] == "pro"
    assert entitlements.verify_token(res.json()["token"])["sub"] == "sub_1"
    me = client.get("/api/billing/entitlement", headers={"X-Entitlement": res.json()["token"]})
    assert me.json()["plan"] == "pro"


def test_a_leaked_session_id_alone_cannot_be_claimed(client, monkeypatch):
    res = _claim(client, monkeypatch, nonce=None)
    assert res.status_code == 400 and res.json()["detail"]["code"] == "claim_not_bound"
    res = _claim(client, monkeypatch, nonce="someone-elses-nonce")
    assert res.status_code == 400 and res.json()["detail"]["code"] == "claim_not_bound"


def test_unpaid_inactive_old_or_malformed_sessions_are_refused(client, monkeypatch):
    unpaid = _claim(client, monkeypatch, _session(status="open", payment_status="unpaid"))
    assert unpaid.status_code == 402 and unpaid.json()["detail"]["code"] == "not_paid"
    assert _claim(client, monkeypatch, status="canceled").status_code == 402
    assert _claim(client, monkeypatch, _session(created=1)).json()["detail"]["code"] == "session_expired"
    assert _claim(client, monkeypatch, sid="pi_1").status_code == 400
    assert _claim(client, monkeypatch, _session(metadata={"plan_id": "platinum"})).status_code == 402


def test_claim_is_unavailable_without_billing_config(client, monkeypatch):
    monkeypatch.delenv("STRIPE_SECRET_KEY")
    res = client.post("/api/billing/claim", json={"session_id": "cs_test_1"}, cookies={entitlements.CLAIM_COOKIE: NONCE})
    assert res.status_code == 503 and res.json()["detail"]["code"] == "billing_unavailable"


def test_checkout_needs_app_url_and_binds_the_browser(client, monkeypatch):
    seen = {}
    monkeypatch.setattr(billing, "create_checkout", lambda plan, email, origin, ref: seen.update(origin=origin, ref=ref) or "https://stripe/x")
    res = client.post("/api/billing/checkout", json={"plan_id": "pro"}, headers={"x-forwarded-host": "evil.example"})
    assert res.status_code == 200 and seen["origin"] == "https://app.example"
    nonce = res.cookies.get(entitlements.CLAIM_COOKIE)
    assert entitlements.claim_reference(nonce) == seen["ref"]
    assert "httponly" in res.headers["set-cookie"].lower()
    monkeypatch.delenv("APP_URL")
    assert client.post("/api/billing/checkout", json={"plan_id": "pro"}).status_code == 503


def test_success_url_carries_the_session_id(monkeypatch):
    captured = {}
    sessions = type("S", (), {"create": lambda _s, params: captured.update(params) or type("R", (), {"url": "u"})()})()
    monkeypatch.setattr(billing, "_client", lambda: type("C", (), {"v1": type("V", (), {"checkout": type("K", (), {"sessions": sessions})()})()})())
    billing.create_checkout("pro", None, "https://app.example", "ref")
    assert captured["success_url"] == "https://app.example/billing?session_id={CHECKOUT_SESSION_ID}"
    assert captured["client_reference_id"] == "ref"


# ── webhook ──────────────────────────────────────────────────────────────────

def _post_event(client, event, secret=WHSEC, ts=None):
    payload = json.dumps(event)
    ts = ts or int(time.time())
    sig = hmac.new(secret.encode(), f"{ts}.{payload}".encode(), hashlib.sha256).hexdigest()
    return client.post("/api/billing/webhook", content=payload, headers={"stripe-signature": f"t={ts},v1={sig}"})


def _event(kind, obj, eid="evt_1"):
    return {"id": eid, "object": "event", "type": kind, "data": {"object": obj}}


def test_webhook_rejects_bad_or_stale_signatures(client):
    ev = _event("customer.subscription.deleted", {"id": "sub_1"})
    assert _post_event(client, ev, secret="whsec_wrong").status_code == 400
    assert _post_event(client, ev, ts=int(time.time()) - 3600).status_code == 400
    assert client.post("/api/billing/webhook", content="{}").status_code == 400


def test_webhook_unconfigured_is_503(client, monkeypatch):
    monkeypatch.delenv("STRIPE_WEBHOOK_SECRET")
    assert _post_event(client, _event("x", {})).status_code == 503


def test_subscription_deleted_downgrades_immediately(client):
    token, _ = entitlements.mint_token("pro", "sub_1")
    entitlements.remember_subscription("sub_1", True)
    assert entitlements.resolve(token).plan == "pro"
    assert _post_event(client, _event("customer.subscription.deleted", {"id": "sub_1"})).status_code == 200
    assert entitlements.resolve(token).plan == "free"


def test_subscription_updated_to_canceled_downgrades_and_active_rechecks(client):
    token, _ = entitlements.mint_token("pro", "sub_1")
    _post_event(client, _event("customer.subscription.updated", {"id": "sub_1", "status": "unpaid"}, "e1"))
    assert entitlements.resolve(token).plan == "free"
    entitlements.remember_subscription("sub_2", False)
    _post_event(client, _event("customer.subscription.updated", {"id": "sub_2", "status": "active"}, "e2"))
    assert get_store().get("sub:sub_2") is None  # cache dropped: Stripe is asked next


def test_checkout_completed_drops_a_stale_cached_status(client):
    entitlements.remember_subscription("sub_1", False)
    _post_event(client, _event("checkout.session.completed", {"id": "cs_1", "subscription": "sub_1"}))
    assert get_store().get("sub:sub_1") is None


def test_duplicate_events_are_handled_once(client, monkeypatch):
    calls = []
    monkeypatch.setattr(billing, "handle_event", lambda e: calls.append(e["id"]))
    ev = _event("customer.subscription.deleted", {"id": "sub_1"}, "evt_dup")
    assert _post_event(client, ev).json() == {"received": True}
    assert _post_event(client, ev).json() == {"received": True, "duplicate": True}
    assert calls == ["evt_dup"]


def test_a_failed_handler_releases_the_event_so_stripe_can_retry(client, monkeypatch):
    def boom(_):
        raise RuntimeError("db down")

    monkeypatch.setattr(billing, "handle_event", boom)
    ev = _event("customer.subscription.deleted", {"id": "sub_1"}, "evt_retry")
    assert _post_event(client, ev).status_code == 500
    monkeypatch.setattr(billing, "handle_event", lambda e: None)
    assert _post_event(client, ev).json() == {"received": True}


# ── receipt in claim, billing config, non-production origin ──────────────────

def test_claim_returns_minimal_receipt_info(client, monkeypatch):
    res = _claim(client, monkeypatch, _session(amount_total=1000, currency="usd"))
    receipt = res.json()["receipt"]
    assert receipt["id"] == "cs_test_1" and receipt["plan"] == "pro"
    assert receipt["amount"] == 1000 and receipt["currency"] == "usd"
    assert receipt["invoice_url"] is None and isinstance(receipt["created"], int)


def test_billing_config_reports_only_the_mode(client, monkeypatch):
    monkeypatch.delenv("STRIPE_SECRET_KEY")
    assert client.get("/api/billing/config").json() == {"mode": None}
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_x")
    assert client.get("/api/billing/config").json() == {"mode": "test"}
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_live_x")
    assert client.get("/api/billing/config").json() == {"mode": "live"}


def test_preview_deploys_do_not_send_checkout_back_to_production(client, monkeypatch):
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setenv("VERCEL_ENV", "preview")
    monkeypatch.setattr(billing, "create_checkout", lambda *a: "https://stripe/x")
    res = client.post("/api/billing/checkout", json={"plan_id": "pro"}, headers={"host": "branch-abc.vercel.app"})
    assert res.status_code == 503
    res = client.post("/api/billing/checkout", json={"plan_id": "pro"}, headers={"host": "app.example"})
    assert res.status_code == 200
    monkeypatch.setenv("VERCEL_ENV", "production")
    res = client.post("/api/billing/checkout", json={"plan_id": "pro"}, headers={"host": "branch-abc.vercel.app"})
    assert res.status_code == 200
