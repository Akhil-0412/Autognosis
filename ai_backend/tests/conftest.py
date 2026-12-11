import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import pytest

import store


@pytest.fixture(autouse=True)
def _isolated_env(monkeypatch):
    """Fresh in-memory store per test; no real secrets or Redis leak in."""
    for name in (
        "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_URL", "KV_REST_API_TOKEN",
        "GROQ_API_KEY", "TAVILY_API_KEY", "VERCEL", "VERCEL_ENV", "TRUST_PROXY", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "APP_URL",
    ):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("ENTITLEMENT_SECRET", "test-secret-" + "x" * 32)
    store.reset_store(store.MemoryStore())
    yield
    store.reset_store(None)
