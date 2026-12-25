import { PLAN_STORAGE_KEYS } from "./plans";
import { PREFERENCE_STORAGE_KEYS } from "./preferences";
import { SERVICE_STORAGE_KEYS } from "./service";
import { readJSON, removeKeys, writeJSON } from "./store";
import { THREAD_STORAGE_KEYS } from "./threads";
import { STORAGE_KEYS as VEHICLE_STORAGE_KEYS } from "./vehicles";

/**
 * Everything lives in this browser, so the owner needs a way to move it or
 * keep a copy. Plan and billing state are deliberately left out: importing a
 * file must not be a way to grant yourself a paid plan.
 */
const BACKUP_KEYS = [
  ...VEHICLE_STORAGE_KEYS,
  ...SERVICE_STORAGE_KEYS,
  ...THREAD_STORAGE_KEYS,
  ...PREFERENCE_STORAGE_KEYS,
];

// Keys written by earlier versions of the app.
const LEGACY_KEYS = ["autognosis_daily_usage", "autognosis_active_plan", "autognosis_invoices"];

interface Backup {
  app: "autognosis";
  version: 1;
  exportedAt: string;
  data: Record<string, unknown>;
}

export function exportBackup(): Blob {
  const data: Record<string, unknown> = {};
  for (const key of BACKUP_KEYS) {
    const value = readJSON<unknown>(key, undefined);
    if (value !== undefined) data[key] = value;
  }
  const backup: Backup = {
    app: "autognosis",
    version: 1,
    exportedAt: new Date().toISOString(),
    data,
  };
  return new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
}

export async function importBackup(file: File): Promise<number> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new Error("That file isn't valid JSON.");
  }
  const backup = parsed as Partial<Backup> | null;
  if (
    !backup ||
    backup.app !== "autognosis" ||
    typeof backup.data !== "object" ||
    backup.data === null
  ) {
    throw new Error("That isn't an Autognosis backup file.");
  }
  let restored = 0;
  for (const key of BACKUP_KEYS) {
    if (key in backup.data) {
      writeJSON(key, backup.data[key]);
      restored++;
    }
  }
  return restored;
}

export function clearConversations(): void {
  removeKeys(THREAD_STORAGE_KEYS);
}

export function resetEverything(): void {
  removeKeys([...BACKUP_KEYS, ...PLAN_STORAGE_KEYS, ...LEGACY_KEYS]);
}
