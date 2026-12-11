/**
 * Typed client for the FastAPI backend (ai_backend/).
 *
 * The site and the API share an origin: Vercel rewrites /api/* to the Python
 * function and the Vite dev server proxies it to `npm run dev:api`. Set
 * VITE_API_URL only when the API is hosted somewhere else.
 */

import type { Market, DistanceUnit } from "./preferences";
import { getEntitlementToken } from "./store";

const API_BASE = ((import.meta.env["VITE_API_URL"] as string | undefined) ?? "").replace(/\/$/, "");

export type Severity = "ok" | "monitor" | "urgent" | "stop";

export interface Cause {
  name: string;
  likelihood: "high" | "medium" | "low";
}

export interface Triage {
  severity: Severity;
  summary: string;
  safe_to_drive: "yes" | "caution" | "no";
  likely_causes: Cause[];
  systems: string[];
  fault_codes: string[];
  cost_low: number | null;
  cost_high: number | null;
  next_steps: string[];
}

export interface Source {
  title: string;
  url: string;
}

export interface TokenUsage {
  input_tokens: number;
  output_tokens: number;
}

export interface AnalyzeResponse {
  reply: string;
  suggestions: string[];
  triage: Triage | null;
  sources: Source[];
  usage: TokenUsage;
}

export interface ApiServiceRecord {
  date: string | null;
  mileage: number | null;
  garage: string | null;
  work: string;
  parts: { name: string; cost: number | null; warranty: string | null }[];
  total_cost: number | null;
  notes: string | null;
}

export interface AnalyzeRequest {
  query: string;
  vehicle: {
    year: number;
    make: string;
    model: string;
    mileage: number;
    vin?: string;
    notes?: string;
  };
  history: { role: "user" | "assistant"; content: string }[];
  service_records: ApiServiceRecord[];
  preferences: { market: Market; distance_unit: DistanceUnit };
}

export type PaidPlanId = "starter" | "pro" | "enterprise";

/** Minimal receipt the server returns with a successful claim. */
export interface ClaimReceipt {
  id: string;
  plan: PaidPlanId;
  amount: number | null;
  currency: string | null;
  invoice_url: string | null;
  created: number;
}

export interface ClaimResult {
  token: string;
  plan: string;
  receipt: ClaimReceipt;
}

export interface BillingConfig {
  mode: "test" | "live" | null;
}

/** Structured error details: `{"detail": {"code", "message", ...}}`. */
export interface ErrorInfo {
  code?: string;
  retryAfterSeconds?: number;
  plan?: string;
  limit?: number;
}

export interface Entitlement {
  plan: string;
  expires_at: string | number | null;
}

export interface ServerUsage {
  plan: string;
  used: number;
  limit: number | null;
  resets_at: string | number | null;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly info: ErrorInfo = {},
  ) {
    super(message);
    this.name = "ApiError";
  }

  /** Worth offering a retry button for. */
  get retryable(): boolean {
    return this.status === 0 || this.status === 429 || this.status >= 500;
  }
}

const OFFLINE =
  "Can't reach the Autognosis server. Check your connection, or start the API with `npm run dev:api`.";

async function request<T>(
  path: string,
  init: RequestInit & { timeoutMs?: number } = {},
): Promise<T> {
  const { timeoutMs = 65_000, signal, headers, ...rest } = init;
  // Every call carries the entitlement token, so the server decides the plan.
  const token = getEntitlementToken();
  const withAuth = { ...(token ? { "X-Entitlement": token } : {}), ...(headers as object) };
  const timeout = AbortSignal.timeout(timeoutMs);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { ...rest, headers: withAuth, signal: combined });
  } catch (error) {
    if (signal?.aborted) throw error;
    if (timeout.aborted) throw new ApiError("That took too long. Try again in a moment.", 504);
    throw new ApiError(OFFLINE, 0);
  }

  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }

  if (!res.ok) {
    const detail = (body as { detail?: unknown } | null)?.detail;
    // Detail is a string, a validation list, or {code, message, ...}.
    const obj =
      detail && typeof detail === "object" && !Array.isArray(detail)
        ? (detail as Record<string, unknown>)
        : null;
    const headerRetry = Number(res.headers.get("Retry-After"));
    const info: ErrorInfo = {};
    if (obj) {
      if (typeof obj["code"] === "string") info.code = obj["code"];
      if (typeof obj["plan"] === "string") info.plan = obj["plan"];
      if (typeof obj["limit"] === "number") info.limit = obj["limit"];
    }
    const retryAfter =
      typeof obj?.["retry_after_seconds"] === "number" ? obj["retry_after_seconds"] : headerRetry;
    if (res.status === 429 && Number.isFinite(retryAfter) && retryAfter > 0) {
      info.retryAfterSeconds = Math.ceil(retryAfter);
    }
    const listMsg = Array.isArray(detail)
      ? detail
          .map((d) => (d as { msg?: unknown } | null)?.msg)
          .filter((m): m is string => typeof m === "string")
          .join("; ")
      : "";
    const message =
      typeof detail === "string"
        ? detail
        : typeof obj?.["message"] === "string"
          ? obj["message"]
          : listMsg
            ? listMsg
            : res.status === 404 && body === null
              ? OFFLINE
              : `The server returned an error (${res.status}).`;
    throw new ApiError(message, res.status, info);
  }
  if (body === null) throw new ApiError(OFFLINE, 0);
  return body as T;
}

function postJSON<T>(path: string, payload: unknown, signal?: AbortSignal): Promise<T> {
  return request<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    ...(signal ? { signal } : {}),
  });
}

export const api = {
  health: () => request<{ status: "ok" }>("/api/health", { timeoutMs: 10_000 }),

  analyze: (payload: AnalyzeRequest, signal?: AbortSignal) =>
    postJSON<AnalyzeResponse>("/api/analyze", payload, signal),

  extractReceiptText: (text: string) =>
    postJSON<{ record: ApiServiceRecord }>("/api/receipts/extract-text", { text }),

  extractReceiptFile: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<{ record: ApiServiceRecord }>("/api/receipts/extract", {
      method: "POST",
      body: form,
    });
  },

  startCheckout: (planId: PaidPlanId, email: string | null) =>
    postJSON<{ url: string }>("/api/billing/checkout", { plan_id: planId, email }),

  billingConfig: () => request<BillingConfig>("/api/billing/config", { timeoutMs: 10_000 }),

  claimSession: (sessionId: string) =>
    postJSON<ClaimResult>("/api/billing/claim", { session_id: sessionId }),

  entitlement: () => request<Entitlement>("/api/billing/entitlement", { timeoutMs: 10_000 }),

  usage: () => request<ServerUsage>("/api/usage", { timeoutMs: 10_000 }),
};

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.name === "AbortError") return "Cancelled.";
  return "Something went wrong. Try again.";
}
