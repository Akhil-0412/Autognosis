import type { Source, Triage } from "./api";
import { readJSON, useStored, writeJSON } from "./store";

/**
 * One conversation per vehicle. Keeping them apart is what stops Sparky
 * being handed the BMW's misfire as history while you ask about the Tesla.
 */
export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  at: number;
  suggestions?: string[];
  triage?: Triage | null;
  sources?: Source[];
}

const KEY = "autognosis_threads";
// Old turns are trimmed so storage stays small. The API only uses the last 12.
const MAX_MESSAGES = 80;

type Threads = Record<string, ChatMessage[]>;

function getThreads(): Threads {
  const threads = readJSON<Threads>(KEY, {});
  return threads && typeof threads === "object" ? threads : {};
}

export function getThread(vehicleId: string): ChatMessage[] {
  const thread = getThreads()[vehicleId];
  return Array.isArray(thread) ? thread : [];
}

export function appendMessage(
  vehicleId: string,
  message: Omit<ChatMessage, "id" | "at">,
): ChatMessage {
  const full: ChatMessage = {
    ...message,
    id: `msg_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    at: Date.now(),
  };
  const threads = getThreads();
  threads[vehicleId] = [...(threads[vehicleId] ?? []), full].slice(-MAX_MESSAGES);
  writeJSON(KEY, threads);
  return full;
}

export function clearThread(vehicleId: string): void {
  const threads = getThreads();
  delete threads[vehicleId];
  writeJSON(KEY, threads);
}

/** The most recent assessment in a thread, for the diagnosis panel. */
export function latestTriage(thread: ChatMessage[]): { triage: Triage; at: number } | null {
  for (let i = thread.length - 1; i >= 0; i--) {
    const m = thread[i];
    if (m?.triage) return { triage: m.triage, at: m.at };
  }
  return null;
}

/** Questions asked across every vehicle, for the fleet dashboard. */
export function countConsultations(): number {
  return Object.values(getThreads()).reduce(
    (sum, thread) =>
      sum + (Array.isArray(thread) ? thread.filter((m) => m.role === "user").length : 0),
    0,
  );
}

export const THREAD_STORAGE_KEYS = [KEY];

const EMPTY: ChatMessage[] = [];

export function useThread(vehicleId: string | null): ChatMessage[] {
  return useStored(() => (vehicleId ? getThread(vehicleId) : EMPTY), EMPTY, vehicleId ?? "");
}

export function useConsultationCount(): number {
  return useStored(countConsultations, 0);
}
