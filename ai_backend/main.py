"""Autognosis API.

Every route lives under /api. On Vercel the site and this function share one
origin and vercel.json rewrites /api/* here; in development the Vite dev
server proxies /api to this process on port 8001.
"""

import logging
import os
from pathlib import Path

from dotenv import load_dotenv

_HERE = Path(__file__).resolve().parent
# Local development keeps the backend's secrets beside it and the Vercel CLI
# writes pulled variables to the repo root. Real environment variables (as on
# Vercel) always win because load_dotenv never overrides them.
for env_file in (_HERE / ".env", _HERE.parent / ".env.local", _HERE.parent / ".env"):
    load_dotenv(env_file, override=False)

import stripe  # noqa: E402
from fastapi import APIRouter, Depends, FastAPI, File, HTTPException, Request, Response, UploadFile  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402

import billing  # noqa: E402
import entitlements  # noqa: E402
import limits  # noqa: E402
from store import get_store  # noqa: E402
from agent import AgentBusy, AgentUnavailable, diagnose  # noqa: E402
from receipts import MAX_UPLOAD_BYTES, UnreadableDocument, extract_record, text_from_upload  # noqa: E402
from schemas import (  # noqa: E402
    AnalyzeRequest,
    AnalyzeResponse,
    CheckoutRequest,
    CheckoutResponse,
    BillingConfigResponse,
    ClaimRequest,
    ClaimResponse,
    EntitlementResponse,
    UsageResponse,
    ReceiptResponse,
    ReceiptTextRequest,
)

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("autognosis.api")

_prod = os.getenv("VERCEL_ENV") == "production"
app = FastAPI(
    title="Autognosis API",
    version="3.0.0",
    docs_url=None if _prod else "/api/docs",
    openapi_url=None if _prod else "/api/openapi.json",
    redoc_url=None,
)

# The browser only needs CORS when the API is hosted on a different origin
# from the site (VITE_API_URL). Same-origin deployments never hit this.
_origins = [o.strip() for o in os.getenv("CORS_ORIGINS", "").split(",") if o.strip()]
if _origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=_origins,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type", "X-Entitlement"],
    )

api = APIRouter(prefix="/api")

BUSY_MESSAGE = "Sparky is handling a lot of requests right now. Give it a few seconds and try again."
OFFLINE_MESSAGE = "The AI mechanic is not configured on this server."


@api.get("/health")
def health() -> dict:
    return {"status": "ok"}  # deliberately says nothing about which keys are configured


@api.post("/analyze", response_model=AnalyzeResponse)
async def analyze(req: AnalyzeRequest, _ent=Depends(limits.guard("analyze"))) -> AnalyzeResponse:
    try:
        return await diagnose(req)
    except AgentUnavailable:
        raise HTTPException(status_code=503, detail=OFFLINE_MESSAGE)
    except AgentBusy:
        raise HTTPException(status_code=429, detail=BUSY_MESSAGE)
    except TimeoutError:
        raise HTTPException(status_code=504, detail="That took too long. Try asking a narrower question.")
    except Exception:
        logger.exception("analyze failed")
        raise HTTPException(status_code=502, detail="Sparky could not finish that answer. Try again.")


async def _receipt(text: str) -> ReceiptResponse:
    try:
        return ReceiptResponse(record=await extract_record(text))
    except UnreadableDocument as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except AgentUnavailable:
        raise HTTPException(status_code=503, detail=OFFLINE_MESSAGE)
    except AgentBusy:
        raise HTTPException(status_code=429, detail=BUSY_MESSAGE)
    except TimeoutError:
        raise HTTPException(status_code=504, detail="Reading that receipt took too long. Try pasting the text.")
    except Exception:
        logger.exception("receipt extraction failed")
        raise HTTPException(status_code=502, detail="Could not read that receipt. Try pasting the text.")


@api.post("/receipts/extract", response_model=ReceiptResponse)
async def extract_receipt_file(file: UploadFile = File(...), _ent=Depends(limits.guard("receipt"))) -> ReceiptResponse:
    content = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="That file is larger than 4 MB.")
    try:
        text = text_from_upload(file.filename or "", content)
    except UnreadableDocument as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    return await _receipt(text)


@api.post("/receipts/extract-text", response_model=ReceiptResponse)
async def extract_receipt_text(req: ReceiptTextRequest, _ent=Depends(limits.guard("receipt"))) -> ReceiptResponse:
    return await _receipt(req.text)


def _billing_unavailable(exc: Exception) -> HTTPException:
    logger.warning("billing unavailable: %s", exc)
    return HTTPException(status_code=503, detail="Billing is not configured on this server.")


@api.get("/billing/config", response_model=BillingConfigResponse)
def billing_config() -> BillingConfigResponse:
    """Whether checkout is available, and in which Stripe mode. Never the keys."""
    return BillingConfigResponse(mode=billing.mode())


@api.post("/billing/checkout", response_model=CheckoutResponse)
def checkout(req: CheckoutRequest, request: Request, response: Response) -> CheckoutResponse:
    limits.limit_ip(request, "checkout", 10)
    try:
        origin = billing.public_origin(request.headers.get("host"))
        nonce, reference = entitlements.new_claim_binding()
        url = billing.create_checkout(req.plan_id, req.email, origin, reference)
    except (billing.BillingUnavailable, entitlements.EntitlementUnconfigured) as exc:
        raise _billing_unavailable(exc)
    except stripe.StripeError as exc:
        logger.warning("checkout failed: %s", exc)
        raise HTTPException(status_code=502, detail="Stripe could not start checkout. Try again shortly.")
    # Proves, at claim time, that this browser started the checkout.
    response.set_cookie(
        entitlements.CLAIM_COOKIE,
        nonce,
        max_age=entitlements.CLAIM_WINDOW,
        path="/api/billing",
        httponly=True,
        samesite="lax",
        secure=origin.startswith("https://"),
    )
    return CheckoutResponse(url=url)


@api.post("/billing/claim", response_model=ClaimResponse)
def claim(req: ClaimRequest, request: Request) -> ClaimResponse:
    limits.limit_ip(request, "claim", 10)
    try:
        plan, sub, receipt = billing.verify_claim(req.session_id, request.cookies.get(entitlements.CLAIM_COOKIE))
        token, _ = entitlements.mint_token(plan, sub)
    except billing.ClaimError as exc:
        raise HTTPException(status_code=exc.status, detail={"code": exc.code, "message": exc.message})
    except (billing.BillingUnavailable, entitlements.EntitlementUnconfigured) as exc:
        logger.warning("claim unavailable: %s", exc)
        raise HTTPException(
            status_code=503,
            detail={"code": "billing_unavailable", "message": "Billing is not configured on this server."},
        )
    return ClaimResponse(token=token, plan=plan, receipt=receipt)


@api.get("/billing/entitlement", response_model=EntitlementResponse)
def entitlement(request: Request) -> EntitlementResponse:
    ent = limits.entitlement_of(request)
    return EntitlementResponse(plan=ent.plan, expires_at=ent.expires_at)


@api.get("/usage", response_model=UsageResponse)
def usage(request: Request) -> UsageResponse:
    ent = limits.entitlement_of(request)
    ident = limits.identity(request, ent)
    return UsageResponse(
        plan=ent.plan,
        used=limits.used_today("analyze", ident),
        limit=limits.PLAN_DAILY[ent.plan],
        resets_at=limits.next_reset(),
    )


@api.post("/billing/webhook")
async def stripe_webhook(request: Request) -> dict:
    """Stripe to server only. Authenticated by signature, not by user."""
    secret = os.getenv("STRIPE_WEBHOOK_SECRET", "").strip()
    if not secret:
        raise HTTPException(status_code=503, detail="Webhook is not configured.")
    try:
        event = stripe.Webhook.construct_event(
            await request.body(), request.headers.get("stripe-signature", ""), secret, tolerance=300
        )
    except (ValueError, stripe.SignatureVerificationError):
        raise HTTPException(status_code=400, detail="Invalid signature.")

    # Idempotency: Stripe retries and may deliver twice. Release the claim if
    # handling fails so the retry can run.
    marker = f"evt:{event['id']}"
    if not get_store().set_nx(marker, 3 * 86400):
        return {"received": True, "duplicate": True}
    try:
        billing.handle_event(event)
    except Exception:
        get_store().delete(marker)
        logger.exception("webhook handling failed")
        raise HTTPException(status_code=500, detail="Webhook handling failed.")
    return {"received": True}


app.include_router(api)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="127.0.0.1", port=int(os.getenv("PORT", "8001")), reload=True)
