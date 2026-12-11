import type { Severity } from "./api";
import { readJSON, useStored, writeJSON } from "./store";

export type VehicleStatus = "safe" | "hazard" | "critical";

export interface Diagnosis {
  summary: string;
  severity: Severity;
  at: number;
}

export interface Vehicle {
  id: string;
  year: number;
  make: string;
  model: string;
  plate: string;
  vin: string | null;
  /** Odometer in miles. Displayed in the owner's preferred unit. */
  mileage: number;
  /** Symptoms the owner noted when registering or editing the vehicle. */
  notes: string | null;
  createdAt: number;
  lastDiagnosis: Diagnosis | null;
  demo?: boolean;
}

export type VehicleInput = Pick<
  Vehicle,
  "year" | "make" | "model" | "plate" | "vin" | "mileage" | "notes"
>;

export interface Assessment {
  health: number;
  status: VehicleStatus;
  label: string;
}

const VEHICLES_KEY = "autognosis_user_vehicles";
const DEMO_MODE_KEY = "autognosis_demo_mode";
const DEMO_OVERRIDES_KEY = "autognosis_demo_overrides";
const ACTIVE_KEY = "autognosis_active_vehicle_id";

const DAY = 86_400_000;
// Relative to page load, so the demo diagnoses always read as recent.
const demoAgo = (days: number) => Date.now() - days * DAY;

export const DEMO_VEHICLES: Vehicle[] = [
  {
    id: "demo-1",
    year: 2023,
    make: "Ford",
    model: "F-150 EcoBoost",
    plate: "LD23 VBN",
    vin: "1FTFW1E84KFC29103",
    mileage: 14203,
    notes: "Rattle from the engine for a second or two on cold starts",
    createdAt: 0,
    lastDiagnosis: {
      summary: "Cam phaser rattle on cold start",
      severity: "urgent",
      at: demoAgo(2),
    },
    demo: true,
  },
  {
    id: "demo-2",
    year: 2024,
    make: "Tesla",
    model: "Model Y Dual Motor",
    plate: "MN24 XYZ",
    vin: "7SAYGDEE1RF892011",
    mileage: 3450,
    notes: null,
    createdAt: 0,
    lastDiagnosis: null,
    demo: true,
  },
  {
    id: "demo-3",
    year: 2021,
    make: "BMW",
    model: "3 Series 330i",
    plate: "AF21 BQZ",
    vin: "WBA5R7C58M8B99124",
    mileage: 89102,
    notes: "Check engine light flashing, code P0303, shudders under acceleration",
    createdAt: 0,
    lastDiagnosis: {
      summary: "Cylinder 3 misfire, risk to catalytic converter",
      severity: "stop",
      at: demoAgo(0.2),
    },
    demo: true,
  },
];

// ── Assessment ──────────────────────────────────────────────────────────────
// A transparent score rather than a black box: wear from mileage and age, then
// the most recent AI diagnosis (or an unexamined owner note) on top.
const SEVERITY_PENALTY: Record<Severity, number> = { ok: 0, monitor: 12, urgent: 30, stop: 50 };

export function assessVehicle(v: Vehicle, now = Date.now()): Assessment {
  const age = Math.max(0, new Date(now).getFullYear() - v.year);
  let health = 100 - Math.min(30, (v.mileage / 100_000) * 30) - Math.min(10, age);

  const severity = v.lastDiagnosis?.severity;
  if (severity) health -= SEVERITY_PENALTY[severity];
  else if (v.notes) health -= 8;
  health = Math.max(5, Math.min(100, Math.round(health)));

  let status: VehicleStatus = health >= 75 ? "safe" : health >= 50 ? "hazard" : "critical";
  if (severity === "stop") status = "critical";
  if (severity === "urgent" && status === "safe") status = "hazard";

  const label =
    severity === "stop"
      ? "Do not drive"
      : severity === "urgent"
        ? "Repair soon"
        : severity === "monitor"
          ? "Monitor"
          : !severity && v.notes
            ? "Issue reported"
            : status === "safe"
              ? "Healthy"
              : "Service due";

  return { health, status, label };
}

// ── Storage ─────────────────────────────────────────────────────────────────

/** Vehicles saved by older versions had health/status fields and `issueDescription`. */
function migrate(raw: Record<string, unknown>): Vehicle {
  const notes = (raw["notes"] ?? raw["issueDescription"] ?? null) as string | null;
  return {
    id: String(raw["id"]),
    year: Number(raw["year"]) || new Date().getFullYear(),
    make: String(raw["make"] ?? ""),
    model: String(raw["model"] ?? ""),
    plate: String(raw["plate"] ?? ""),
    vin: (raw["vin"] as string | undefined) || null,
    mileage: Math.max(0, Number(raw["mileage"]) || 0),
    notes: notes || null,
    createdAt: Number(raw["createdAt"]) || 0,
    lastDiagnosis: (raw["lastDiagnosis"] as Diagnosis | undefined) ?? null,
  };
}

export function getUserVehicles(): Vehicle[] {
  const raw = readJSON<unknown>(VEHICLES_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter((v) => v && typeof v === "object" && "id" in v).map(migrate);
}

function saveUserVehicles(vehicles: Vehicle[]): void {
  writeJSON(VEHICLES_KEY, vehicles);
}

export function isDemoMode(): boolean {
  // On by default, so a first visit has something to explore.
  return readJSON<boolean>(DEMO_MODE_KEY, true) !== false;
}

export function setDemoMode(enabled: boolean): void {
  writeJSON(DEMO_MODE_KEY, enabled);
}

function getDemoVehicles(): Vehicle[] {
  const overrides = readJSON<Record<string, Partial<Vehicle>>>(DEMO_OVERRIDES_KEY, {});
  return DEMO_VEHICLES.map((v) => ({ ...v, ...overrides[v.id], id: v.id, demo: true }));
}

export function getVehicles(): Vehicle[] {
  const own = getUserVehicles();
  return isDemoMode() ? [...own, ...getDemoVehicles()] : own;
}

export function getVehicle(id: string): Vehicle | null {
  return getVehicles().find((v) => v.id === id) ?? null;
}

export function getActiveVehicle(): Vehicle | null {
  const all = getVehicles();
  const activeId = readJSON<string | null>(ACTIVE_KEY, null);
  return all.find((v) => v.id === activeId) ?? all[0] ?? null;
}

export function setActiveVehicleId(id: string): void {
  writeJSON(ACTIVE_KEY, id);
}

export function addVehicle(input: VehicleInput): Vehicle {
  const vehicle: Vehicle = {
    ...input,
    id: `veh_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    createdAt: Date.now(),
    lastDiagnosis: null,
  };
  saveUserVehicles([vehicle, ...getUserVehicles()]);
  setActiveVehicleId(vehicle.id);
  return vehicle;
}

export function updateVehicle(id: string, patch: Partial<Omit<Vehicle, "id" | "demo">>): void {
  if (id.startsWith("demo-")) {
    const overrides = readJSON<Record<string, Partial<Vehicle>>>(DEMO_OVERRIDES_KEY, {});
    writeJSON(DEMO_OVERRIDES_KEY, { ...overrides, [id]: { ...overrides[id], ...patch } });
    return;
  }
  saveUserVehicles(getUserVehicles().map((v) => (v.id === id ? { ...v, ...patch } : v)));
}

export function deleteVehicle(id: string): void {
  saveUserVehicles(getUserVehicles().filter((v) => v.id !== id));
}

export const STORAGE_KEYS = [VEHICLES_KEY, DEMO_MODE_KEY, DEMO_OVERRIDES_KEY, ACTIVE_KEY];

// ── Hooks ───────────────────────────────────────────────────────────────────

const NO_VEHICLES: Vehicle[] = [];

export function useVehicles(): Vehicle[] {
  return useStored(getVehicles, NO_VEHICLES);
}

export function useActiveVehicle(): Vehicle | null {
  return useStored(getActiveVehicle, null);
}

export function useDemoMode(): boolean {
  return useStored(isDemoMode, false);
}

export function vehicleName(v: Pick<Vehicle, "year" | "make" | "model">): string {
  return `${v.year} ${v.make} ${v.model}`;
}

/** "2 hours ago" style labels for diagnosis timestamps. */
export function timeAgo(at: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(at).toLocaleDateString();
}
