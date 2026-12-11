import {
  ApiError,
  api,
  type ClaimReceipt,
  type Entitlement,
  type PaidPlanId,
  type ServerUsage,
  type TokenUsage,
} from "./api";
import {
  getEntitlementToken,
  readJSON,
  removeKeys,
  setEntitlementToken,
  useStored,
  writeJSON,
} from "./store";

export type PlanId = "free" | PaidPlanId;

export interface Plan {
  id: PlanId;
  name: string;
  /** USD per month. Mirrors ai_backend/billing.py, which is what Stripe charges. */
  // Limits here are for display only. The server enforces the real ones.
  price: number;
  dailyQuestions: number | null;
  maxVehicles: number | null;
  features: string[];
}

export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: "free",
    name: "Free",
    price: 0,
    dailyQuestions: 15,
    maxVehicles: 3,
    features: ["15 Sparky questions a day", "Up to 3 vehicles", "Service log and receipt import"],
  },
  starter: {
    id: "starter",
    name: "Starter",
    price: 5,
    dailyQuestions: 100,
    maxVehicles: 5,
    features: [
      "100 Sparky questions a day",
      "Up to 5 vehicles",
      "Recall and bulletin research",
      "Service log and receipt import",
    ],
  },
  pro: {
    id: "pro",
    name: "Pro Fleet",
    price: 10,
    dailyQuestions: 1000,
    maxVehicles: 50,
    features: [
      "1,000 Sparky questions a day (fair use)",
      "Up to 50 vehicles",
      "Recall and bulletin research",
      "Fleet-wide health alerts",
    ],
  },
  enterprise: {
    id: "enterprise",
    name: "Enterprise",
    price: 15,
    dailyQuestions: 1000,
    maxVehicles: null,
    features: [
      "1,000 Sparky questions a day (fair use)",
      "Unlimited vehicles",
      "Recall and bulletin research",
      "Data export for your records",
    ],
  },
};

export const PLAN_ORDER: PlanId[] = ["free", "starter", "pro", "enterprise"];

/** Old self-granted plan key. Anyone can edit it, so it is never trusted. */
const LEGACY_PLAN_KEY = "autognosis_plan";
const USAGE_KEY = "autognosis_usage";
const HISTORY_KEY = "autognosis_billing_history";
const ENTITLEMENT_KEY = "autognosis_entitlement_cache";
const SERVER_USAGE_KEY = "autognosis_server_usage";

// ── Server-derived plan ─────────────────────────────────────────────────────
// The plan comes from GET /api/billing/entitlement (cached for display).
// Invalid, expired or unreachable all mean the Free plan.

function toMs(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return value < 1e12 ? value * 1000 : value;
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : t;
}

export function getPlan(): Plan {
  const cached = readJSON<Partial<Entitlement>>(ENTITLEMENT_KEY, {});
  const expires = toMs(cached.expires_at);
  if (expires !== null && expires <= Date.now()) return PLANS.free;
  return PLANS[cached.plan as PlanId] ?? PLANS.free;
}

let lastRefresh = 0;

/** Ask the server which plan this browser's token buys. Safe to call often. */
export async function refreshEntitlement(force = false): Promise<void> {
  removeKeys([LEGACY_PLAN_KEY]);
  if (!force && Date.now() - lastRefresh < 30_000) return;
  lastRefresh = Date.now();
  if (!getEntitlementToken()) {
    writeJSON(ENTITLEMENT_KEY, { plan: "free", expires_at: null });
    return;
  }
  try {
    const ent = await api.entitlement();
    writeJSON(ENTITLEMENT_KEY, { plan: ent.plan, expires_at: ent.expires_at });
  } catch (error) {
    // Drop the token only when the server says it is invalid (401/403). Rate
    // limits, outages and other errors keep the token and the cached plan
    // (still bounded by its expiry).
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
      setEntitlementToken(null);
      writeJSON(ENTITLEMENT_KEY, { plan: "free", expires_at: null });
    }
  }
}

/** After checkout: trade the Stripe session for a token, then read the plan. */
export async function claimSession(sessionId: string): Promise<Plan> {
  const { token, receipt } = await api.claimSession(sessionId);
  setEntitlementToken(token);
  recordReceipt(receipt);
  await refreshEntitlement(true);
  return getPlan();
}

// ── Server usage (daily quota) ──────────────────────────────────────────────

export function getServerUsage(): ServerUsage | null {
  const u = readJSON<Partial<ServerUsage> | null>(SERVER_USAGE_KEY, null);
  if (!u || typeof u.used !== "number") return null;
  const resets = toMs(u.resets_at);
  if (resets !== null && resets <= Date.now()) return null;
  return u as ServerUsage;
}

export async function refreshUsage(): Promise<void> {
  try {
    writeJSON(SERVER_USAGE_KEY, await api.usage());
  } catch {
    // Offline: fall back to the local count.
  }
}

export interface Quota {
  used: number;
  /** null = unlimited */
  limit: number | null;
  /** ms epoch of the next reset, when the server told us */
  resetsAt: number | null;
  fromServer: boolean;
}

export function getQuota(plan: Plan): Quota {
  const server = getServerUsage();
  if (server) {
    return {
      used: server.used,
      limit: server.limit,
      resetsAt: toMs(server.resets_at),
      fromServer: true,
    };
  }
  return {
    used: getUsage().questions,
    limit: plan.dailyQuestions,
    resetsAt: null,
    fromServer: false,
  };
}

export function useQuota(): Quota {
  const plan = usePlan();
  // Re-read after any write (usage or plan) and when the UTC day rolls over.
  return useStored(() => getQuota(plan), EMPTY_QUOTA, `${plan.id}${today()}`);
}

// ── Daily usage ─────────────────────────────────────────────────────────────
// Quotas reset at 00:00 UTC, the same moment for every user.

export interface DailyUsage {
  date: string;
  questions: number;
  inputTokens: number;
  outputTokens: number;
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getUsage(): DailyUsage {
  const stored = readJSON<Partial<DailyUsage>>(USAGE_KEY, {});
  if (stored.date !== today())
    return { date: today(), questions: 0, inputTokens: 0, outputTokens: 0 };
  return {
    date: stored.date,
    questions: Number(stored.questions) || 0,
    inputTokens: Number(stored.inputTokens) || 0,
    outputTokens: Number(stored.outputTokens) || 0,
  };
}

/** Local count of answered questions. The server also counts attempts that fail, so its number can be higher. */
export function recordQuestion(tokens: TokenUsage): void {
  const usage = getUsage();
  writeJSON(USAGE_KEY, {
    ...usage,
    questions: usage.questions + 1,
    inputTokens: usage.inputTokens + tokens.input_tokens,
    outputTokens: usage.outputTokens + tokens.output_tokens,
  });
}

export function questionsLeft(quota: Quota): number | null {
  return quota.limit === null ? null : Math.max(0, quota.limit - quota.used);
}

export function msUntilReset(now = Date.now()): number {
  const next = new Date(now);
  next.setUTCHours(24, 0, 0, 0);
  return next.getTime() - now;
}

export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
}

// ── Billing history ─────────────────────────────────────────────────────────

export interface BillingEntry {
  sessionId: string;
  planId: PaidPlanId;
  amount: number;
  currency: string;
  date: string;
  invoiceId: string | null;
  invoiceUrl: string | null;
  invoicePdf: string | null;
}

export function getBillingHistory(): BillingEntry[] {
  const history = readJSON<BillingEntry[]>(HISTORY_KEY, []);
  return Array.isArray(history) ? history : [];
}

/**
 * File the Stripe receipt. The plan itself comes from the server, not from
 * here. Idempotent: a reload of the return URL does not add it twice.
 */
export function recordReceipt(receipt: ClaimReceipt): void {
  const history = getBillingHistory();
  if (history.some((h) => h.sessionId === receipt.id)) return;
  const entry: BillingEntry = {
    sessionId: receipt.id,
    planId: receipt.plan,
    amount: receipt.amount ?? Math.round(PLANS[receipt.plan].price * 100),
    currency: (receipt.currency ?? "usd").toUpperCase(),
    date: new Date(receipt.created * 1000).toISOString().slice(0, 10),
    invoiceId: null,
    invoiceUrl: receipt.invoice_url,
    invoicePdf: null,
  };
  writeJSON(HISTORY_KEY, [entry, ...history]);
}

export const PLAN_STORAGE_KEYS = [
  LEGACY_PLAN_KEY,
  USAGE_KEY,
  HISTORY_KEY,
  ENTITLEMENT_KEY,
  SERVER_USAGE_KEY,
  "autognosis_entitlement",
];

// ── Hooks ───────────────────────────────────────────────────────────────────

const EMPTY_USAGE: DailyUsage = { date: "", questions: 0, inputTokens: 0, outputTokens: 0 };
const NO_HISTORY: BillingEntry[] = [];
const EMPTY_QUOTA: Quota = { used: 0, limit: null, resetsAt: null, fromServer: false };

export function usePlan(): Plan {
  return useStored(getPlan, PLANS.free);
}

export function useUsage(): DailyUsage {
  // Re-read when the UTC day rolls over, not only after a write.
  return useStored(getUsage, EMPTY_USAGE, today());
}

export function useBillingHistory(): BillingEntry[] {
  return useStored(getBillingHistory, NO_HISTORY);
}
