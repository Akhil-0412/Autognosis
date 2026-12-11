import pytest

import billing

def test_app_url_is_the_only_origin(monkeypatch):
    monkeypatch.setenv("APP_URL", "https://autognosis.example/")
    assert billing.public_origin() == "https://autognosis.example"


def test_missing_or_bad_app_url_is_unavailable(monkeypatch):
    monkeypatch.delenv("APP_URL", raising=False)
    with pytest.raises(billing.BillingUnavailable):
        billing.public_origin()
    monkeypatch.setenv("APP_URL", "javascript:alert(1)")
    with pytest.raises(billing.BillingUnavailable):
        billing.public_origin()


def test_plan_prices_are_server_side_in_cents():
    assert {k: v["amount"] for k, v in billing.PLANS.items()} == {
        "starter": 500,
        "pro": 1000,
        "enterprise": 1500,
    }
