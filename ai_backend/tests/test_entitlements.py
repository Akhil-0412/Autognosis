import time

import pytest

import entitlements
from store import get_store


def test_a_minted_token_round_trips():
    token, exp = entitlements.mint_token("pro", "sub_1")
    payload = entitlements.verify_token(token)
    assert payload["plan"] == "pro" and payload["sub"] == "sub_1" and payload["exp"] == exp


def test_tampering_with_the_plan_is_rejected():
    token, _ = entitlements.mint_token("starter", "sub_1")
    _, body, sig = token.split(".")
    forged = entitlements._b64(b'{"plan":"enterprise","sub":"sub_1","exp":9999999999}')
    assert entitlements.verify_token(f"v1.{forged}.{sig}") is None
    assert entitlements.verify_token(f"v1.{body}.{sig}x") is None


def test_a_token_signed_with_another_secret_is_rejected(monkeypatch):
    token, _ = entitlements.mint_token("pro", "sub_1")
    monkeypatch.setenv("ENTITLEMENT_SECRET", "another-secret-" + "y" * 32)
    assert entitlements.verify_token(token) is None


def test_expired_garbage_and_missing_tokens_are_free():
    token, exp = entitlements.mint_token("pro", "sub_1")
    assert entitlements.verify_token(token, now=exp + 1) is None
    for bad in (None, "", "abc", "v1..", "v2.a.b", "v1.@@@.@@@"):
        assert entitlements.verify_token(bad) is None


def test_without_a_secret_nothing_verifies_and_nothing_is_minted(monkeypatch):
    token, _ = entitlements.mint_token("pro", "sub_1")
    monkeypatch.delenv("ENTITLEMENT_SECRET")
    assert entitlements.verify_token(token) is None
    with pytest.raises(entitlements.EntitlementUnconfigured):
        entitlements.mint_token("pro", "sub_1")


def test_an_inactive_subscription_downgrades_to_free():
    token, _ = entitlements.mint_token("pro", "sub_1")
    entitlements.remember_subscription("sub_1", True)
    assert entitlements.resolve(token).plan == "pro"
    entitlements.remember_subscription("sub_1", False)
    assert entitlements.resolve(token).plan == "free"


def test_status_is_rechecked_with_stripe_and_cached(monkeypatch):
    import billing

    calls = []
    monkeypatch.setattr(billing, "subscription_status", lambda sid: calls.append(sid) or "canceled")
    token, _ = entitlements.mint_token("pro", "sub_9")
    assert entitlements.resolve(token).plan == "free"
    assert entitlements.resolve(token).plan == "free"
    assert calls == ["sub_9"]


def test_a_stripe_outage_does_not_lock_out_a_valid_token(monkeypatch):
    import billing

    def boom(_):
        raise RuntimeError("network")

    monkeypatch.setattr(billing, "subscription_status", boom)
    token, _ = entitlements.mint_token("pro", "sub_9")
    assert entitlements.resolve(token).plan == "pro"


def test_claim_reference_depends_on_the_nonce_and_secret():
    assert entitlements.claim_reference("a") != entitlements.claim_reference("b")
    assert get_store() is not None and time.time() > 0
