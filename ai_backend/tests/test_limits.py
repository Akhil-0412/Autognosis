import pytest
from fastapi.testclient import TestClient

import entitlements
import limits
import main
from schemas import AnalyzeResponse

VEHICLE = {"year": 2023, "make": "Ford", "model": "F-150", "mileage": 14203}
BODY = {"query": "Rattle on start", "vehicle": VEHICLE}


@pytest.fixture
def client(monkeypatch):
    async def fake(req):
        return AnalyzeResponse(reply="ok", suggestions=[])

    monkeypatch.setattr(main, "diagnose", fake)
    return TestClient(main.app)


def _paid_headers(plan="starter", sub="sub_1"):
    entitlements.remember_subscription(sub, True)
    token, _ = entitlements.mint_token(plan, sub)
    return {"X-Entitlement": token}


def test_free_clients_are_rate_limited_per_minute(client, monkeypatch):
    monkeypatch.setitem(limits.PLAN_DAILY, "free", 1000)
    codes = [client.post("/api/analyze", json=BODY).status_code for _ in range(6)]
    assert codes == [200] * 5 + [429]
    res = client.post("/api/analyze", json=BODY)
    assert res.json()["detail"]["code"] == "rate_limited"
    assert int(res.headers["Retry-After"]) == res.json()["detail"]["retry_after_seconds"] >= 1


def test_free_daily_quota_returns_quota_exceeded(client, monkeypatch):
    monkeypatch.setitem(limits.PLAN_DAILY, "free", 2)
    assert [client.post("/api/analyze", json=BODY).status_code for _ in range(2)] == [200, 200]
    res = client.post("/api/analyze", json=BODY)
    assert res.status_code == 429
    detail = res.json()["detail"]
    assert detail["code"] == "quota_exceeded" and detail["plan"] == "free" and detail["limit"] == 2
    assert 0 < detail["retry_after_seconds"] <= 86400
    assert res.headers["Retry-After"] == str(detail["retry_after_seconds"])


def test_paid_plans_get_a_larger_quota(client, monkeypatch):
    monkeypatch.setitem(limits.PLAN_DAILY, "free", 1)
    headers = _paid_headers("starter")
    assert [client.post("/api/analyze", json=BODY, headers=headers).status_code for _ in range(3)] == [200] * 3


def test_a_forged_token_gets_the_free_limits(client, monkeypatch):
    monkeypatch.setitem(limits.PLAN_DAILY, "free", 1)
    headers = {"X-Entitlement": "v1.eyJwbGFuIjoicHJvIn0.fake"}
    assert client.post("/api/analyze", json=BODY, headers=headers).status_code == 200
    assert client.post("/api/analyze", json=BODY, headers=headers).status_code == 429


def test_receipts_are_limited_too(client, monkeypatch):
    async def fake(text):
        raise main.UnreadableDocument("stub")  # never reach a real model

    monkeypatch.setattr(main, "extract_record", fake)
    text = {"text": "Oil change 2026-01-01 at Joe's Garage, 12000 miles, total 80"}
    codes = [client.post("/api/receipts/extract-text", json=text).status_code for _ in range(6)]
    assert codes[-1] == 429 and 429 not in codes[:5]


def test_usage_reports_plan_used_limit_and_reset(client):
    client.post("/api/analyze", json=BODY)
    body = client.get("/api/usage").json()
    assert body["plan"] == "free" and body["used"] == 1 and body["limit"] == limits.PLAN_DAILY["free"]
    assert body["resets_at"] > 0 and body["resets_at"] % 86400 == 0


def test_forwarded_headers_are_ignored_off_vercel(client, monkeypatch):
    monkeypatch.setitem(limits.PLAN_DAILY, "free", 1)
    for i in range(3):  # a spoofing browser rotates x-forwarded-for
        res = client.post("/api/analyze", json=BODY, headers={"x-forwarded-for": f"1.2.3.{i}"})
    assert res.status_code == 429


def test_on_vercel_each_forwarded_client_has_its_own_quota(client, monkeypatch):
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setitem(limits.PLAN_DAILY, "free", 1)
    first = {"x-vercel-forwarded-for": "9.9.9.1, 10.0.0.1"}
    second = {"x-vercel-forwarded-for": "9.9.9.2"}
    assert client.post("/api/analyze", json=BODY, headers=first).status_code == 200
    assert client.post("/api/analyze", json=BODY, headers=first).status_code == 429
    assert client.post("/api/analyze", json=BODY, headers=second).status_code == 200


def test_entitlement_endpoint_never_errors(client):
    assert client.get("/api/billing/entitlement").json() == {"plan": "free", "expires_at": None}
    res = client.get("/api/billing/entitlement", headers=_paid_headers("pro"))
    assert res.json()["plan"] == "pro" and res.json()["expires_at"] > 0
    entitlements.remember_subscription("sub_1", False)
    entitlements.remember_subscription("sub_1", False)  # cancelled in Stripe
    res = client.get("/api/billing/entitlement", headers=res.request.headers)
    assert res.json() == {"plan": "free", "expires_at": None}


# ── client IP ────────────────────────────────────────────────────────────────

def _req(headers, peer="10.0.0.1"):
    from starlette.requests import Request

    scope = {"type": "http", "headers": [(k.lower().encode(), v.encode()) for k, v in headers.items()], "client": (peer, 1)}
    return Request(scope)


def test_client_ip_ignores_forwarding_headers_by_default():
    h = {"x-forwarded-for": "1.1.1.1", "x-vercel-forwarded-for": "2.2.2.2"}
    assert limits.client_ip(_req(h)) == "10.0.0.1"


def test_client_ip_on_vercel_uses_only_the_vercel_header(monkeypatch):
    monkeypatch.setenv("VERCEL", "1")
    assert limits.client_ip(_req({"x-vercel-forwarded-for": "2.2.2.2", "x-forwarded-for": "9.9.9.9"})) == "2.2.2.2"
    assert limits.client_ip(_req({"x-forwarded-for": "9.9.9.9"})) == "10.0.0.1"


def test_client_ip_behind_a_trusted_proxy_uses_the_rightmost_hop(monkeypatch):
    monkeypatch.setenv("TRUST_PROXY", "1")
    h = {"x-forwarded-for": "6.6.6.6, 1.1.1.1", "x-vercel-forwarded-for": "2.2.2.2"}
    assert limits.client_ip(_req(h)) == "1.1.1.1"
