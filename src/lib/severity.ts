import type { Severity, Triage } from "./api";
import type { VehicleStatus } from "./vehicles";

/** Colour and wording for each level of the triage scale, shared across the UI. */
export const SEVERITY: Record<
  Severity,
  { label: string; icon: string; text: string; bg: string; border: string; bar: string }
> = {
  ok: {
    label: "No fault found",
    icon: "shield_ok",
    text: "text-safe",
    bg: "bg-safe/10",
    border: "border-safe/40",
    bar: "bg-safe",
  },
  monitor: {
    label: "Monitor",
    icon: "info",
    text: "text-ion",
    bg: "bg-ion/10",
    border: "border-ion/40",
    bar: "bg-ion",
  },
  urgent: {
    label: "Repair soon",
    icon: "warning",
    text: "text-hazard",
    bg: "bg-hazard/10",
    border: "border-hazard/40",
    bar: "bg-hazard",
  },
  stop: {
    label: "Do not drive",
    icon: "stop",
    text: "text-critical",
    bg: "bg-critical/10",
    border: "border-critical/50",
    bar: "bg-critical",
  },
};

export const SAFE_TO_DRIVE: Record<Triage["safe_to_drive"], { label: string; text: string }> = {
  yes: { label: "Safe to drive", text: "text-safe" },
  caution: { label: "Drive with caution", text: "text-hazard" },
  no: { label: "Do not drive", text: "text-critical" },
};

export const STATUS_TEXT: Record<VehicleStatus, string> = {
  safe: "text-safe",
  hazard: "text-hazard",
  critical: "text-critical",
};
