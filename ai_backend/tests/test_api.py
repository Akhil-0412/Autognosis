import pytest
from fastapi.testclient import TestClient

import main
from agent import AgentBusy, AgentUnavailable
from schemas import AnalyzeResponse

VEHICLE = {"year": 2023, "make": "Ford", "model": "F-150 EcoBoost", "mileage": 14203}


@pytest.fixture
def client(monkeypatch):
    return TestClient(main.app)


def test_health_reveals_nothing_about_configuration(client, monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "gsk_test")
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_abc")
    assert client.get("/api/health").json() == {"status": "ok"}


def test_analyze_rejects_a_request_without_a_vehicle(client):
    assert client.post("/api/analyze", json={"query": "hi"}).status_code == 422


def test_analyze_rejects_an_empty_question(client):
    assert client.post("/api/analyze", json={"query": "", "vehicle": VEHICLE}).status_code == 422


def test_analyze_returns_the_agent_answer(client, monkeypatch):
    async def fake(req):
        assert req.vehicle.model == "F-150 EcoBoost"
        return AnalyzeResponse(reply="Check the cam phasers.", suggestions=["Is it safe to drive?"])

    monkeypatch.setattr(main, "diagnose", fake)
    res = client.post("/api/analyze", json={"query": "Rattle on start", "vehicle": VEHICLE})
    assert res.status_code == 200
    assert res.json()["reply"] == "Check the cam phasers."
    assert res.json()["triage"] is None


@pytest.mark.parametrize(
    ("error", "status"),
    [
        (AgentBusy("429 rate limit"), 429),
        (AgentUnavailable("no key"), 503),
        (TimeoutError(), 504),
        (RuntimeError("groq.InternalServerError: secret details"), 502),
    ],
)
def test_analyze_maps_failures_to_status_codes_without_leaking_internals(client, monkeypatch, error, status):
    async def fail(req):
        raise error

    monkeypatch.setattr(main, "diagnose", fail)
    res = client.post("/api/analyze", json={"query": "Rattle", "vehicle": VEHICLE})
    assert res.status_code == status
    assert "secret" not in res.text and "groq" not in res.text.lower()


def test_receipt_upload_rejects_unsupported_files(client):
    res = client.post("/api/receipts/extract", files={"file": ("photo.jpg", b"\xff\xd8\xff", "image/jpeg")})
    assert res.status_code == 422
    assert "PDF" in res.json()["detail"]


def test_receipt_upload_rejects_oversized_files(client):
    big = b"a" * (4 * 1024 * 1024 + 10)
    res = client.post("/api/receipts/extract", files={"file": ("r.txt", big, "text/plain")})
    assert res.status_code == 413


def test_checkout_is_unavailable_without_a_stripe_key(client, monkeypatch):
    monkeypatch.delenv("STRIPE_SECRET_KEY", raising=False)
    res = client.post("/api/billing/checkout", json={"plan_id": "pro"})
    assert res.status_code == 503


def test_checkout_rejects_unknown_plans(client):
    assert client.post("/api/billing/checkout", json={"plan_id": "platinum"}).status_code == 422


def test_the_old_session_unlock_endpoint_is_gone(client):
    assert client.get("/api/billing/session/cs_test_1").status_code in (404, 405)


def test_docs_are_off_in_production(monkeypatch):
    import importlib

    monkeypatch.setenv("VERCEL_ENV", "production")
    try:
        importlib.reload(main)
        assert TestClient(main.app).get("/api/docs").status_code == 404
    finally:
        monkeypatch.delenv("VERCEL_ENV")
        importlib.reload(main)
