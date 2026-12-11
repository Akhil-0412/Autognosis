import { readJSON, useStored, writeJSON } from "./store";

export type Market = "uk" | "us" | "eu";
export type DistanceUnit = "mi" | "km";

export interface Preferences {
  market: Market;
  distanceUnit: DistanceUnit;
}

const KEY = "autognosis_preferences";
const KM_PER_MILE = 1.609344;

export const DEFAULT_PREFERENCES: Preferences = { market: "uk", distanceUnit: "mi" };

export const MARKETS: Record<
  Market,
  { label: string; currency: string; locale: string; recalls: string }
> = {
  uk: { label: "United Kingdom", currency: "GBP", locale: "en-GB", recalls: "DVSA" },
  us: { label: "United States", currency: "USD", locale: "en-US", recalls: "NHTSA" },
  eu: { label: "European Union", currency: "EUR", locale: "en-IE", recalls: "EU Safety Gate" },
};

export function getPreferences(): Preferences {
  const raw = readJSON<Partial<Preferences> | null>(KEY, {});
  const stored: Partial<Preferences> =
    raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  return {
    market: stored.market && stored.market in MARKETS ? stored.market : DEFAULT_PREFERENCES.market,
    distanceUnit: stored.distanceUnit === "km" ? "km" : "mi",
  };
}

export function setPreferences(update: Partial<Preferences>): void {
  writeJSON(KEY, { ...getPreferences(), ...update });
}

export const PREFERENCE_STORAGE_KEYS = [KEY];

export function usePreferences(): Preferences {
  return useStored(getPreferences, DEFAULT_PREFERENCES);
}

/** Odometer readings are stored in miles; this shows them in the owner's unit. */
export function formatDistance(miles: number, unit: DistanceUnit): string {
  const value = unit === "km" ? Math.round(miles * KM_PER_MILE) : Math.round(miles);
  return `${value.toLocaleString()} ${unit}`;
}

export function toDisplayDistance(miles: number, unit: DistanceUnit): number {
  return unit === "km" ? Math.round(miles * KM_PER_MILE) : Math.round(miles);
}

export function toMiles(value: number, unit: DistanceUnit): number {
  return unit === "km" ? Math.round(value / KM_PER_MILE) : Math.round(value);
}

export function formatMoney(amount: number, market: Market): string {
  const { currency, locale } = MARKETS[market];
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatCostRange(
  low: number | null | undefined,
  high: number | null | undefined,
  market: Market,
): string | null {
  if (low == null && high == null) return null;
  if (low != null && high != null && low !== high) {
    return `${formatMoney(low, market)} to ${formatMoney(high, market)}`;
  }
  return formatMoney((low ?? high) as number, market);
}
