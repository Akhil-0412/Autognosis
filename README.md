# Autognosis

An AI mechanic for your car. Describe a symptom, a warning light or the fault code from any OBD2 reader, and **Sparky** tells you the likely cause, how to confirm it, whether it's safe to drive and what an independent garage should charge. It checks your car's own service history (including what's still under warranty) before it suggests paying for anything.

## What it does

- **Sparky diagnosis.** A conversation per vehicle. Every answer that assesses a problem also produces a structured triage card: urgency (ok / monitor / repair soon / do not drive), safe-to-drive call, ranked likely causes, affected systems, fault codes, a cost range in your currency and next steps.
- **Service history that Sparky reads.** Add garage visits by hand, or import a receipt (PDF or pasted text) and the AI extracts the work, parts, costs and warranty periods for you to review. Warranty expiry dates are computed and shown, and Sparky uses them when it diagnoses.
- **Recall and bulletin research.** When it helps, Sparky searches the web for recalls and technical service bulletins for your exact model and cites its sources.
- **Fleet dashboard.** Health scores derived from mileage, age and the worst open diagnosis; alerts for vehicles that need attention; "Mark fixed" once a repair is done.
- **Plans and billing.** Free tier with daily quotas. Paid plans go through Stripe hosted Checkout. The server issues a signed plan token only after Stripe confirms the payment, and re-checks the subscription so cancellations downgrade.
- **Regional preferences.** UK, US or EU currency and recall authority, miles or kilometres.
- **Your data stays in your browser.** Vehicles, service logs and conversations live in localStorage, with JSON export and import.

## Architecture

```
src/                      TanStack Start (React 19) built as a static SPA
  routes/                 /, /fleet, /ai-mechanic, /billing, /settings
  components/             AppShell, TriagePanel, ServiceLog, VehicleDialog, ...
  lib/                    store (localStorage + useSyncExternalStore), vehicles,
                          service, threads, plans, preferences, sparky, api
ai_backend/               FastAPI app, every route under /api
  agent.py                diagnosis: LangChain agent on Groq + Tavily research,
                          then a strict-JSON triage pass
  receipts.py             receipt / invoice to structured service record
  billing.py              Stripe Checkout, claim verification, webhook handling
  entitlements.py         Signed plan tokens, subscription status checks
  limits.py, store.py     Rate limits, daily quotas, optional Upstash store
  formatting.py           reply clean-up, suggestion filtering, fault codes
  tests/                  pytest suite
api/index.py              Vercel Python entry point
vercel.json               static dist/client + /api/* rewrite to the function
```

The site and the API share an origin. In production Vercel serves `dist/client` and rewrites `/api/*` to the Python function; in development Vite proxies `/api` to the FastAPI process.

**Models.** `openai/gpt-oss-120b` on Groq writes the diagnosis. The triage card and follow-up suggestions come from a second call in Groq's strict `json_schema` mode, which guarantees valid JSON, falling back to `openai/gpt-oss-20b` if the large model is rate limited. Both are overridable with `GROQ_MODEL` and `GROQ_FAST_MODEL`.

## Running locally

Prerequisites: Node 20+, [uv](https://docs.astral.sh/uv/) (it fetches Python 3.12 for you).

```bash
npm install
cp .env.example ai_backend/.env   # then fill in GROQ_API_KEY, TAVILY_API_KEY, STRIPE_SECRET_KEY
```

In two terminals:

```bash
npm run dev:api   # FastAPI on http://127.0.0.1:8001
npm run dev       # site on http://localhost:8080, proxies /api to the API
```

The app works without Tavily (no web research) and without Stripe (upgrades disabled). It needs `GROQ_API_KEY` for Sparky.

## Checks

```bash
npm run check       # typecheck + lint + backend tests
npm run typecheck   # tsc --noEmit
npm run lint        # eslint, zero warnings
npm run test:api    # pytest for ai_backend/
npm run build       # static build to dist/client
```

## Deploying to Vercel

1. Import the repository. `vercel.json` sets the build (`npm run build`), the output directory (`dist/client`) and the Python function.
2. Add `GROQ_API_KEY`, `TAVILY_API_KEY`, `STRIPE_SECRET_KEY`, `APP_URL` (required for billing), `ENTITLEMENT_SECRET` (32+ random characters) and `STRIPE_WEBHOOK_SECRET` in the project's environment variables. See `.env.example`.
3. In the Stripe dashboard add a webhook endpoint `https://<your-site>/api/billing/webhook` for `checkout.session.completed`, `customer.subscription.updated` and `customer.subscription.deleted`, and copy its signing secret into `STRIPE_WEBHOOK_SECRET`.
4. Strongly recommended for production: add Upstash Redis from the Vercel Marketplace so rate limits and quotas are shared by all serverless instances (without it quotas are per instance and effectively soft) (`UPSTASH_REDIS_REST_URL`/`TOKEN`, or `KV_REST_API_URL`/`TOKEN`).
5. Deploy. `/api/health` only answers `{"status":"ok"}`.

Stripe runs in test mode with an `sk_test_` key: pay with card `4242 4242 4242 4242`, any future expiry, any CVC.

## Limits worth knowing

- Sparky's assessments are AI guidance from your description, not an inspection.
- Rate limits and daily quotas are enforced by the API per client IP (free) or per subscription (paid). Without Upstash Redis the counters live in each serverless instance's memory, so they are soft limits. Pro and Enterprise are capped at 1,000 questions a day (fair use), shown that way in the UI. The server counts every attempt that passes the limiter, including ones that later fail. If Upstash errors, the API uses memory for 30 seconds before trying again.
- Client IP for rate limiting: on Vercel only `x-vercel-forwarded-for` is used; elsewhere set `TRUST_PROXY=1` to use the rightmost `x-forwarded-for` hop; otherwise the socket peer.
- `GET /api/billing/config` returns `{"mode": "test" | "live" | null}` (null = Stripe not configured); the billing page uses it. `/api/health` returns only `{"status": "ok"}`.
- Billing on non-production Vercel deployments (`VERCEL_ENV` of `preview` or `development`): checkout returns 503 unless `APP_URL`'s host equals the request's Host, so a preview never sends a buyer back to production. Test billing on production or on a deployment whose `APP_URL` is its own URL.
- `/api/docs` and `/api/openapi.json` are disabled when `VERCEL_ENV=production`.
- Plans are derived from a signed `X-Entitlement` token and re-checked against Stripe, never from browser storage.
- Groq's free tier allows about 8,000 tokens a minute; a diagnosis uses roughly 2,000 to 4,000, so heavy use will see the "busy, try again" message.

## License

Private and proprietary. All rights reserved.
