import { useEffect, useRef, useState, useSyncExternalStore } from "react";

/**
 * Everything the app remembers lives in localStorage. This module is the one
 * place that touches it: reads never throw (private windows and blocked
 * storage just fall back), writes notify every mounted component, and the
 * browser's own `storage` event keeps other tabs in step.
 */

const listeners = new Set<() => void>();
let version = 0;

function emit() {
  version++;
  listeners.forEach((listener) => listener());
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === null || event.key.startsWith("autognosis_")) emit();
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function readJSON<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export function writeJSON(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Quota exceeded or storage blocked: the in-memory UI still updates.
  }
  emit();
}

export function removeKeys(keys: string[]): void {
  if (typeof window === "undefined") return;
  for (const key of keys) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // ignore
    }
  }
  emit();
}

const TOKEN_KEY = "autognosis_entitlement";

/** The signed entitlement token the server issued after a paid checkout. */
export function getEntitlementToken(): string | null {
  const token = readJSON<unknown>(TOKEN_KEY, null);
  return typeof token === "string" && token ? token : null;
}

export function setEntitlementToken(token: string | null): void {
  if (token) writeJSON(TOKEN_KEY, token);
  else removeKeys([TOKEN_KEY]);
}

/**
 * Subscribe a component to a value derived from storage. `read` runs again
 * only after a write (or when `key` changes), so it can build new objects
 * without causing render loops.
 */
export function useStored<T>(read: () => T, serverValue: T, key = ""): T {
  const cache = useRef<{ version: number; key: string; value: T } | null>(null);
  const getSnapshot = () => {
    const current = cache.current;
    if (current && current.version === version && current.key === key) return current.value;
    const value = read();
    cache.current = { version, key, value };
    return value;
  };
  return useSyncExternalStore(subscribe, getSnapshot, () => serverValue);
}

/** True after the first client render. Gates UI that depends on storage. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}

/** The current time, refreshed every `intervalMs`. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}
