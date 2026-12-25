import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { api, errorMessage } from "@/lib/api";
import {
  formatDistance,
  formatMoney,
  toDisplayDistance,
  toMiles,
  usePreferences,
} from "@/lib/preferences";
import {
  addRecord,
  deleteRecord,
  fromApiRecord,
  isDemoRecord,
  useRecords,
  warrantyExpiry,
  type ServicePart,
  type ServiceRecord,
  type ServiceRecordInput,
} from "@/lib/service";
import { onTabKeys } from "@/lib/a11y";
import { cn } from "@/lib/utils";
import type { Vehicle } from "@/lib/vehicles";
import { ConfirmDialog } from "./ConfirmDialog";
import { Icon } from "./Icon";
import { Modal } from "./Modal";

function formatDate(date: string | null): string {
  if (!date) return "Undated";
  const d = new Date(`${date}T00:00:00`);
  return Number.isNaN(d.getTime())
    ? date
    : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export function ServiceLog({ vehicle }: { vehicle: Vehicle }) {
  const records = useRecords(vehicle.id);
  const [dialog, setDialog] = useState<"manual" | "import" | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ServiceRecord | null>(null);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => setDialog("import")}
          className="btn btn-primary flex-1 px-3 py-2 text-xs"
        >
          <Icon name="file_upload" className="h-4 w-4" /> Import receipt
        </button>
        <button
          onClick={() => setDialog("manual")}
          className="btn btn-ghost flex-1 px-3 py-2 text-xs"
        >
          <Icon name="add" className="h-4 w-4" /> Add manually
        </button>
      </div>

      {records.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line p-5 text-center">
          <Icon name="history" className="mx-auto mb-2 h-7 w-7 text-ion/70" />
          <p className="text-sm text-text">No service history yet</p>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Import a garage receipt or invoice and Sparky will read the work, parts and warranties
            off it, then use them in every diagnosis.
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {records.map((record) => (
            <RecordCard
              key={record.id}
              record={record}
              onDelete={isDemoRecord(record) ? null : () => setPendingDelete(record)}
            />
          ))}
        </ul>
      )}

      <RecordDialog vehicle={vehicle} mode={dialog} onClose={() => setDialog(null)} />
      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        title="Delete this service record?"
        description="Sparky will no longer take this visit into account. This can't be undone."
        confirmLabel="Delete record"
        onConfirm={() => {
          if (pendingDelete) deleteRecord(pendingDelete.id);
          setPendingDelete(null);
        }}
      />
    </div>
  );
}

function RecordCard({
  record,
  onDelete,
}: {
  record: ServiceRecord;
  onDelete: (() => void) | null;
}) {
  const prefs = usePreferences();
  const now = new Date();

  return (
    <li className="animate-in fade-in-0 slide-in-from-left-2 rounded-xl border border-line bg-deep/60 p-3.5 duration-300">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-terminal text-[11px] text-muted">
            <span className="text-ion">{formatDate(record.date)}</span>
            {record.mileage !== null ? (
              <span>· {formatDistance(record.mileage, prefs.distanceUnit)}</span>
            ) : null}
            {record.garage ? <span className="truncate">· {record.garage}</span> : null}
          </div>
          <p className="mt-1 text-sm leading-snug text-text">{record.work}</p>
        </div>
        {onDelete ? (
          <button
            onClick={onDelete}
            aria-label="Delete service record"
            className="shrink-0 rounded-md p-1 text-muted transition-colors hover:bg-critical/10 hover:text-critical"
          >
            <Icon name="delete" className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      {record.parts.length > 0 ? (
        <ul className="mt-2.5 space-y-1.5">
          {record.parts.map((part, i) => {
            const end = warrantyExpiry(record.date, part.warranty);
            const active = end !== null && end > now;
            return (
              <li
                key={i}
                className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs"
              >
                <span className="text-text/85">
                  {part.name}
                  {part.cost !== null ? (
                    <span className="text-muted"> · {formatMoney(part.cost, prefs.market)}</span>
                  ) : null}
                </span>
                {end ? (
                  <span
                    className={cn(
                      "rounded-full border px-2 py-px font-terminal text-[10px]",
                      active ? "border-safe/40 bg-safe/10 text-safe" : "border-line text-muted",
                    )}
                  >
                    {active ? "Warranty to " : "Warranty ended "}
                    {end.toLocaleDateString(undefined, {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                  </span>
                ) : part.warranty ? (
                  <span className="font-terminal text-[10px] text-muted">{part.warranty}</span>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      {record.notes ? (
        <p className="mt-2.5 flex gap-1.5 text-xs leading-relaxed text-hazard/90">
          <Icon name="info" className="mt-px h-3.5 w-3.5" />
          {record.notes}
        </p>
      ) : null}

      <div className="mt-2.5 flex items-center justify-between border-t border-line/70 pt-2 font-terminal text-[10px] text-muted">
        <span>
          {isDemoRecord(record)
            ? "Demo record"
            : record.source === "receipt"
              ? "Read from receipt"
              : "Added manually"}
        </span>
        {record.totalCost !== null ? (
          <span className="text-text">Total {formatMoney(record.totalCost, prefs.market)}</span>
        ) : null}
      </div>
    </li>
  );
}

// ── Add / import ────────────────────────────────────────────────────────────

const EMPTY_RECORD: ServiceRecordInput = {
  date: new Date().toISOString().slice(0, 10),
  mileage: null,
  garage: null,
  work: "",
  parts: [],
  totalCost: null,
  notes: null,
  source: "manual",
};

function RecordDialog({
  vehicle,
  mode,
  onClose,
}: {
  vehicle: Vehicle;
  mode: "manual" | "import" | null;
  onClose: () => void;
}) {
  return (
    <Modal
      open={mode !== null}
      onOpenChange={(open) => !open && onClose()}
      icon={mode === "import" ? "receipt" : "build"}
      title={mode === "import" ? "Import a receipt" : "Add a service record"}
      subtitle={`${vehicle.year} ${vehicle.make} ${vehicle.model}`}
    >
      {mode === "import" ? (
        <ImportStep vehicle={vehicle} onClose={onClose} />
      ) : mode === "manual" ? (
        <RecordForm vehicle={vehicle} initial={EMPTY_RECORD} onClose={onClose} />
      ) : null}
    </Modal>
  );
}

function ImportStep({ vehicle, onClose }: { vehicle: Vehicle; onClose: () => void }) {
  const [tab, setTab] = useState<"file" | "paste">("file");
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<ServiceRecordInput | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  if (draft) {
    return (
      <>
        <div className="mx-5 mt-5 flex gap-2 rounded-lg border border-ion/40 bg-ion/10 p-3 text-xs leading-relaxed text-ion">
          <Icon name="sparkles" className="mt-px h-4 w-4" />
          Read from your receipt. Check the details, then save.
        </div>
        <RecordForm vehicle={vehicle} initial={draft} onClose={onClose} />
      </>
    );
  }

  const read = async () => {
    setError(null);
    setReading(true);
    try {
      const res =
        tab === "file" && file
          ? await api.extractReceiptFile(file)
          : await api.extractReceiptText(text);
      setDraft(fromApiRecord(res.record));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setReading(false);
    }
  };

  const ready = tab === "file" ? file !== null : text.trim().length >= 20;

  return (
    <div className="space-y-4 p-5">
      <div
        role="tablist"
        onKeyDown={onTabKeys}
        className="grid grid-cols-2 gap-1 rounded-lg border border-line bg-void/60 p-1"
      >
        {(["file", "paste"] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            tabIndex={tab === t ? 0 : -1}
            onClick={() => setTab(t)}
            className={cn(
              "rounded-md py-1.5 font-terminal text-xs transition-colors",
              tab === t ? "bg-surface-container-high text-plasma" : "text-muted hover:text-text",
            )}
          >
            {t === "file" ? "Upload PDF or text" : "Paste text"}
          </button>
        ))}
      </div>

      {tab === "file" ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const dropped = e.dataTransfer.files[0];
            if (dropped) setFile(dropped);
          }}
          className="flex w-full flex-col items-center gap-2 rounded-xl border border-dashed border-line bg-void/40 px-4 py-8 text-center transition-colors hover:border-plasma"
        >
          <Icon name="upload" className="h-7 w-7 text-plasma" />
          <span className="text-sm text-text">{file ? file.name : "Choose or drop a receipt"}</span>
          <span className="text-xs text-muted">
            {file
              ? `${Math.round(file.size / 1024)} KB`
              : "PDF with selectable text, or a .txt file, up to 4 MB"}
          </span>
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.txt,application/pdf,text/plain"
            className="sr-only"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </button>
      ) : (
        <div>
          <label htmlFor="receipt-text" className="field-label">
            Receipt text
          </label>
          <textarea
            id="receipt-text"
            rows={8}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste the text of an invoice, receipt or warranty card"
            className="field resize-y font-terminal text-xs"
          />
        </div>
      )}

      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-critical/40 bg-critical/10 p-3 text-xs text-critical"
        >
          {error}
        </p>
      ) : null}

      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <button type="button" onClick={onClose} className="btn btn-ghost">
          Cancel
        </button>
        <button
          type="button"
          onClick={read}
          disabled={!ready || reading}
          className="btn btn-primary"
        >
          <Icon
            name={reading ? "sync" : "sparkles"}
            className={cn("h-4 w-4", reading && "animate-spin")}
          />
          {reading ? "Reading receipt" : "Read receipt"}
        </button>
      </div>
    </div>
  );
}

function RecordForm({
  vehicle,
  initial,
  onClose,
}: {
  vehicle: Vehicle;
  initial: ServiceRecordInput;
  onClose: () => void;
}) {
  const prefs = usePreferences();
  const [date, setDate] = useState(initial.date ?? "");
  const [odometer, setOdometer] = useState(
    initial.mileage !== null ? String(toDisplayDistance(initial.mileage, prefs.distanceUnit)) : "",
  );
  const [garage, setGarage] = useState(initial.garage ?? "");
  const [work, setWork] = useState(initial.work);
  const [parts, setParts] = useState<ServicePart[]>(initial.parts);
  const [total, setTotal] = useState(initial.totalCost !== null ? String(initial.totalCost) : "");
  const [notes, setNotes] = useState(initial.notes ?? "");
  const [error, setError] = useState<string | null>(null);

  const num = (value: string): number | null => {
    const n = Number(value.replace(/[^\d.]/g, ""));
    return value.trim() === "" || !Number.isFinite(n) ? null : n;
  };

  const setPart = (i: number, patch: Partial<ServicePart>) =>
    setParts((current) => current.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!work.trim()) {
      setError("Describe the work that was done.");
      return;
    }
    const odo = num(odometer);
    addRecord(vehicle.id, {
      date: date.slice(0, 10) || null,
      mileage:
        odo !== null
          ? Math.min(2_000_000, Math.max(0, Math.round(toMiles(odo, prefs.distanceUnit))))
          : null,
      garage: garage.trim().slice(0, 80) || null,
      work: work.trim().slice(0, 400),
      parts: parts
        .filter((p) => p.name.trim())
        .map((p) => ({
          name: p.name.trim().slice(0, 80),
          cost: p.cost,
          warranty: p.warranty?.trim() || null,
        })),
      totalCost: num(total),
      notes: notes.trim().slice(0, 400) || null,
      source: initial.source,
    });
    toast.success("Service record saved", { description: "Sparky will use it in future answers." });
    onClose();
  };

  return (
    <form onSubmit={submit} className="space-y-4 p-5" noValidate>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="rec-date" className="field-label">
            Date
          </label>
          <input
            id="rec-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="field font-terminal"
          />
        </div>
        <div>
          <label htmlFor="rec-odo" className="field-label">
            Odometer ({prefs.distanceUnit})
          </label>
          <input
            id="rec-odo"
            inputMode="numeric"
            value={odometer}
            onChange={(e) => setOdometer(e.target.value)}
            className="field font-terminal"
          />
        </div>
      </div>
      <div>
        <label htmlFor="rec-garage" className="field-label">
          Garage
        </label>
        <input
          id="rec-garage"
          value={garage}
          onChange={(e) => setGarage(e.target.value)}
          className="field"
        />
      </div>
      <div>
        <label htmlFor="rec-work" className="field-label">
          Work done
        </label>
        <textarea
          id="rec-work"
          rows={2}
          value={work}
          onChange={(e) => {
            setWork(e.target.value);
            setError(null);
          }}
          placeholder="Replaced front brake pads and discs"
          className="field resize-none"
          aria-invalid={error ? true : undefined}
        />
        {error ? <p className="mt-1 text-xs text-critical">{error}</p> : null}
      </div>

      <fieldset>
        <legend className="field-label">Parts</legend>
        <div className="space-y-2">
          {parts.map((part, i) => (
            <div key={i} className="grid grid-cols-[1fr_5rem_6.5rem_auto] gap-2">
              <input
                aria-label="Part name"
                value={part.name}
                onChange={(e) => setPart(i, { name: e.target.value })}
                placeholder="Part"
                className="field px-2.5 text-xs"
              />
              <input
                aria-label="Part cost"
                inputMode="decimal"
                value={part.cost ?? ""}
                onChange={(e) => setPart(i, { cost: num(e.target.value) })}
                placeholder="Cost"
                className="field px-2.5 font-terminal text-xs"
              />
              <input
                aria-label="Warranty period"
                value={part.warranty ?? ""}
                onChange={(e) => setPart(i, { warranty: e.target.value || null })}
                placeholder="12 months"
                className="field px-2.5 text-xs"
              />
              <button
                type="button"
                aria-label="Remove part"
                onClick={() => setParts((current) => current.filter((_, j) => j !== i))}
                className="rounded-md px-1.5 text-muted hover:text-critical"
              >
                <Icon name="close" className="h-4 w-4" />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() =>
              setParts((current) => [...current, { name: "", cost: null, warranty: null }])
            }
            className="inline-flex min-h-8 items-center font-terminal text-xs text-ion hover:text-plasma"
          >
            + Add a part
          </button>
        </div>
      </fieldset>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="rec-total" className="field-label">
            Total cost
          </label>
          <input
            id="rec-total"
            inputMode="decimal"
            value={total}
            onChange={(e) => setTotal(e.target.value)}
            className="field font-terminal"
          />
        </div>
        <div>
          <label htmlFor="rec-notes" className="field-label">
            Advisories
          </label>
          <input
            id="rec-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Rear tyres at 3mm"
            className="field"
          />
        </div>
      </div>

      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <button type="button" onClick={onClose} className="btn btn-ghost">
          Cancel
        </button>
        <button type="submit" className="btn btn-primary">
          <Icon name="check" className="h-4 w-4" /> Save record
        </button>
      </div>
    </form>
  );
}
