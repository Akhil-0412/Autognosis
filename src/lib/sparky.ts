import { useSyncExternalStore } from "react";

import { ApiError, api, errorMessage, type AnalyzeRequest, type Severity } from "./api";
import { getPlan, getQuota, questionsLeft, recordQuestion, refreshUsage } from "./plans";
import { getPreferences } from "./preferences";
import { getRecords, toApiRecord } from "./service";
import { appendMessage, getThread, type ChatMessage } from "./threads";
import { getVehicle, updateVehicle, type Diagnosis, type Vehicle } from "./vehicles";

/**
 * Sending a question to Sparky. Requests are tracked per vehicle in memory,
 * so switching vehicles mid-answer neither loses the reply nor files it under
 * the wrong car, and the spinner is still there when you switch back.
 */

export interface PendingQuestion {
  question: string;
  startedAt: number;
}

export interface FailedQuestion {
  question: string;
  message: string;
  retryable: boolean;
  /** "rate_limited" and "quota_exceeded" get their own notices. */
  code?: string;
  /** When a rate limit lifts, as a ms epoch. */
  retryAt?: number;
}

interface State {
  pending: Record<string, PendingQuestion>;
  failed: Record<string, FailedQuestion>;
}

let state: State = { pending: {}, failed: {} };
const listeners = new Set<() => void>();

function update(next: (s: State) => State) {
  state = next(state);
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const SERVER_STATE: State = { pending: {}, failed: {} };

export function useSparkyState(): State {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => SERVER_STATE,
  );
}

function setPending(vehicleId: string, pending: PendingQuestion | null) {
  update((s) => {
    const next = { ...s.pending };
    if (pending) next[vehicleId] = pending;
    else delete next[vehicleId];
    return { ...s, pending: next };
  });
}

function setFailed(vehicleId: string, failed: FailedQuestion | null) {
  update((s) => {
    const next = { ...s.failed };
    if (failed) next[vehicleId] = failed;
    else delete next[vehicleId];
    return { ...s, failed: next };
  });
}

export function dismissFailure(vehicleId: string) {
  setFailed(vehicleId, null);
}

export function buildRequest(
  vehicle: Vehicle,
  history: ChatMessage[],
  question: string,
): AnalyzeRequest {
  const prefs = getPreferences();
  return {
    query: question.slice(0, 2000),
    vehicle: {
      year: vehicle.year,
      make: vehicle.make,
      model: vehicle.model,
      mileage: Math.round(vehicle.mileage),
      ...(vehicle.vin ? { vin: vehicle.vin.slice(0, 17) } : {}),
      ...(vehicle.notes ? { notes: vehicle.notes.slice(0, 500) } : {}),
    },
    history: history.slice(-12).map((m) => ({ role: m.role, content: m.text.slice(0, 6000) })),
    service_records: getRecords(vehicle.id).slice(0, 15).map(toApiRecord),
    preferences: { market: prefs.market, distance_unit: prefs.distanceUnit },
  };
}

// ── Conversation openers ────────────────────────────────────────────────────
// The greeting used to be a model call on every page load, which spent a
// share of Groq's per-minute budget saying hello. It is written here instead.

const DTC_RE = /\b[PBCU][0-3][0-9A-F]{3}\b/gi;

export function faultCodesIn(text: string | null | undefined): string[] {
  return [...new Set((text ?? "").toUpperCase().match(DTC_RE) ?? [])];
}

export interface StarterPrompt {
  label: string;
  prompt: string;
}

export function starterPrompts(
  vehicle: Vehicle,
  recordCount: number,
  hasWarrantyParts: boolean,
): StarterPrompt[] {
  const prompts: StarterPrompt[] = [];
  const codes = faultCodesIn(vehicle.notes);

  if (codes[0]) {
    prompts.push({
      label: `Explain ${codes[0]}`,
      prompt: `What does fault code ${codes[0]} mean on my car, and how serious is it?`,
    });
  }
  if (vehicle.notes) {
    prompts.push({
      label: "Diagnose my reported issue",
      prompt: `I noted this about the car: "${vehicle.notes}". What is most likely causing it and what should I do?`,
    });
    prompts.push({
      label: "Is it safe to drive?",
      prompt: "Given what I've reported, is it safe to keep driving?",
    });
  }
  if (hasWarrantyParts) {
    prompts.push({
      label: "What's still under warranty?",
      prompt: "Which parts from my service history are still under warranty?",
    });
  } else if (recordCount > 0) {
    prompts.push({
      label: "Review my service history",
      prompt: "Review my service history. Is anything overdue or worth watching?",
    });
  }
  prompts.push({
    label: "What maintenance is due?",
    prompt: "What maintenance is due soon for my car at its current mileage?",
  });
  prompts.push({
    label: `Recalls for my ${vehicle.model}`,
    prompt: `Are there any recalls or known problems I should know about for the ${vehicle.year} ${vehicle.make} ${vehicle.model}?`,
  });
  return prompts.slice(0, 4);
}

export function greeting(vehicle: Vehicle, recordCount: number): string {
  const lines = [
    `I'm Sparky, and I'm looking at your ${vehicle.year} ${vehicle.make} ${vehicle.model}.`,
  ];
  if (vehicle.notes) lines.push(`You noted: "${vehicle.notes}". I can start there.`);
  lines.push(
    recordCount > 0
      ? `I have ${recordCount} service ${recordCount === 1 ? "record" : "records"} on file, so I can check what's been done and what's still under warranty.`
      : "Add past garage visits in the service log and I'll factor them in, including what's still under warranty.",
  );
  lines.push(
    "Describe a symptom, a warning light or a fault code from your OBD2 reader, and I'll tell you what's likely wrong, how urgent it is and roughly what it costs to fix.",
  );
  return lines.join("\n\n");
}

export class QuotaExceeded extends Error {
  constructor() {
    super(
      "You have used today's Sparky questions. Upgrade your plan or come back after the reset.",
    );
  }
}

const SEVERITY_RANK: Record<Severity, number> = { ok: 0, monitor: 1, urgent: 2, stop: 3 };
const STALE_DIAGNOSIS_MS = 30 * 86_400_000;

/**
 * A vehicle's status reflects its worst open problem. A question about a minor
 * squeal must not paper over an unresolved misfire, so a new diagnosis only
 * takes over when it is at least as serious, or the old one has gone stale.
 * The owner clears a fixed problem with "Mark fixed".
 */
export function shouldReplace(current: Diagnosis | null, next: Diagnosis): boolean {
  if (!current) return true;
  if (next.at - current.at > STALE_DIAGNOSIS_MS) return true;
  return SEVERITY_RANK[next.severity] >= SEVERITY_RANK[current.severity];
}

/** The owner says the problem is fixed: clear the diagnosis and the reported symptom. */
export function markFixed(vehicleId: string): void {
  updateVehicle(vehicleId, { lastDiagnosis: null, notes: null });
}

/**
 * Ask a question about `vehicle`. With `retry`, the question is already the
 * last message in the thread (from the attempt that failed) and is resent
 * without being added again.
 */
export async function ask(
  vehicle: Vehicle,
  question: string,
  { retry = false } = {},
): Promise<void> {
  const text = question.trim();
  if (!text || state.pending[vehicle.id]) return;

  if (questionsLeft(getQuota(getPlan())) === 0) {
    setFailed(vehicle.id, {
      question: text,
      message: new QuotaExceeded().message,
      retryable: false,
      code: "quota_exceeded",
    });
    return;
  }

  let history = getThread(vehicle.id);
  if (retry) {
    const last = history[history.length - 1];
    if (last?.role === "user" && last.text === text) history = history.slice(0, -1);
  } else {
    appendMessage(vehicle.id, { role: "user", text });
  }

  setFailed(vehicle.id, null);
  setPending(vehicle.id, { question: text, startedAt: Date.now() });
  try {
    const res = await api.analyze(buildRequest(vehicle, history, text));
    appendMessage(vehicle.id, {
      role: "assistant",
      text: res.reply,
      suggestions: res.suggestions,
      triage: res.triage,
      sources: res.sources,
    });
    recordQuestion(res.usage);
    void refreshUsage();
    if (res.triage) {
      const diagnosis = {
        summary: res.triage.summary,
        severity: res.triage.severity,
        at: Date.now(),
      };
      if (shouldReplace(getVehicle(vehicle.id)?.lastDiagnosis ?? null, diagnosis)) {
        updateVehicle(vehicle.id, { lastDiagnosis: diagnosis });
      }
    }
  } catch (error) {
    const info = error instanceof ApiError ? error.info : {};
    if (info.code === "quota_exceeded") void refreshUsage();
    setFailed(vehicle.id, {
      question: text,
      message: errorMessage(error),
      retryable: error instanceof ApiError ? error.retryable : true,
      ...(info.code ? { code: info.code } : {}),
      ...(info.retryAfterSeconds ? { retryAt: Date.now() + info.retryAfterSeconds * 1000 } : {}),
    });
  } finally {
    setPending(vehicle.id, null);
  }
}
