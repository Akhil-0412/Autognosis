import type { ApiServiceRecord } from "./api";
import { readJSON, useStored, writeJSON } from "./store";

/**
 * The vehicle's service history: garage visits typed in by hand or read off
 * an uploaded receipt. Sparky gets the most recent records with every
 * question, which is how it can tell a part is still under warranty.
 */
export interface ServicePart {
  name: string;
  cost: number | null;
  warranty: string | null;
}

export interface ServiceRecord {
  id: string;
  vehicleId: string;
  date: string | null;
  /** Miles, like the vehicle odometer. */
  mileage: number | null;
  garage: string | null;
  work: string;
  parts: ServicePart[];
  totalCost: number | null;
  notes: string | null;
  source: "manual" | "receipt";
  createdAt: number;
}

export type ServiceRecordInput = Omit<ServiceRecord, "id" | "vehicleId" | "createdAt">;

const KEY = "autognosis_service_records";

const DEMO_RECORDS: ServiceRecord[] = [
  {
    id: "demo-rec-1",
    vehicleId: "demo-3",
    date: "2025-11-14",
    mileage: 84500,
    garage: "Southside Motors",
    work: "Replaced all four spark plugs and the engine air filter",
    parts: [
      { name: "Spark plugs x4 (NGK)", cost: 96, warranty: "12 months" },
      { name: "Engine air filter", cost: 24, warranty: null },
    ],
    totalCost: 185,
    notes: "Advised front brake pads at 5mm",
    source: "receipt",
    createdAt: 0,
  },
  {
    id: "demo-rec-2",
    vehicleId: "demo-3",
    date: "2024-09-02",
    mileage: 71200,
    garage: "BMW Park Lane",
    work: "Annual service: oil and filter, brake fluid, vehicle check",
    parts: [{ name: "Oil filter", cost: 18, warranty: null }],
    totalCost: 329,
    notes: null,
    source: "manual",
    createdAt: 0,
  },
  {
    id: "demo-rec-3",
    vehicleId: "demo-1",
    date: "2026-05-20",
    mileage: 10120,
    garage: "Ford Main Dealer",
    work: "First service: oil and filter, tyre rotation, software update",
    parts: [{ name: "Motorcraft oil filter", cost: 14, warranty: "24 months" }],
    totalCost: 189,
    notes: "Customer reports brief rattle on cold start, could not reproduce",
    source: "receipt",
    createdAt: 0,
  },
];

function getAll(): ServiceRecord[] {
  const own = readJSON<ServiceRecord[]>(KEY, []);
  return Array.isArray(own) ? own : [];
}

/** Newest first. Undated records sort last. */
export function getRecords(vehicleId: string): ServiceRecord[] {
  const own = getAll().filter((r) => r.vehicleId === vehicleId);
  const demo = vehicleId.startsWith("demo-")
    ? DEMO_RECORDS.filter((r) => r.vehicleId === vehicleId)
    : [];
  return [...own, ...demo].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
}

export function addRecord(vehicleId: string, input: ServiceRecordInput): ServiceRecord {
  const record: ServiceRecord = {
    ...input,
    id: `rec_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    vehicleId,
    createdAt: Date.now(),
  };
  writeJSON(KEY, [record, ...getAll()]);
  return record;
}

export function deleteRecord(id: string): void {
  writeJSON(
    KEY,
    getAll().filter((r) => r.id !== id),
  );
}

export function deleteRecordsFor(vehicleId: string): void {
  writeJSON(
    KEY,
    getAll().filter((r) => r.vehicleId !== vehicleId),
  );
}

export function isDemoRecord(record: ServiceRecord): boolean {
  return record.id.startsWith("demo-rec-");
}

export function fromApiRecord(record: ApiServiceRecord): ServiceRecordInput {
  return {
    date: record.date,
    mileage: record.mileage,
    garage: record.garage,
    work: record.work,
    parts: record.parts.map((p) => ({ name: p.name, cost: p.cost, warranty: p.warranty })),
    totalCost: record.total_cost,
    notes: record.notes,
    source: "receipt",
  };
}

export function toApiRecord(record: ServiceRecord): ApiServiceRecord {
  return {
    date: record.date ? record.date.slice(0, 10) : null,
    mileage:
      record.mileage !== null && record.mileage >= 0 && record.mileage <= 2_000_000
        ? Math.round(record.mileage)
        : null,
    garage: record.garage ? record.garage.slice(0, 80) : null,
    work: record.work.slice(0, 400),
    parts: record.parts.slice(0, 20).map((p) => ({
      name: p.name.slice(0, 80),
      cost: p.cost,
      warranty: p.warranty ? p.warranty.slice(0, 60) : null,
    })),
    total_cost: record.totalCost,
    notes: record.notes ? record.notes.slice(0, 400) : null,
  };
}

/**
 * When a part's warranty runs out, from the visit date and a free-text period
 * like "12 months", "2 years" or "24 month parts warranty". Null when either
 * is missing or the period cannot be read.
 */
export function warrantyExpiry(date: string | null, warranty: string | null): Date | null {
  if (!date || !warranty) return null;
  const match = /(\d+(?:\.\d+)?)\s*(years?|yrs?|months?|mos?|weeks?|wks?)\b/i.exec(warranty);
  const start = new Date(`${date}T00:00:00`);
  if (!match || Number.isNaN(start.getTime())) return null;
  const amount = Number(match[1]);
  const unit = (match[2] ?? "").toLowerCase();
  const end = new Date(start);
  if (unit.startsWith("y")) end.setMonth(end.getMonth() + Math.round(amount * 12));
  else if (unit.startsWith("m")) end.setMonth(end.getMonth() + Math.round(amount));
  else end.setDate(end.getDate() + Math.round(amount * 7));
  return end;
}

export function hasActiveWarranty(records: ServiceRecord[], now = new Date()): boolean {
  return records.some((r) =>
    r.parts.some((p) => {
      const end = warrantyExpiry(r.date, p.warranty);
      return end !== null && end > now;
    }),
  );
}

export const SERVICE_STORAGE_KEYS = [KEY];

const NO_RECORDS: ServiceRecord[] = [];

export function useRecords(vehicleId: string | null): ServiceRecord[] {
  return useStored(
    () => (vehicleId ? getRecords(vehicleId) : NO_RECORDS),
    NO_RECORDS,
    vehicleId ?? "",
  );
}

export function countRecords(vehicleId: string): number {
  return getRecords(vehicleId).length;
}
