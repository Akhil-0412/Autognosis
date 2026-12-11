import { useEffect, useState } from "react";

import type { Severity } from "@/lib/api";
import { SEVERITY, STATUS_TEXT } from "@/lib/severity";
import { cn } from "@/lib/utils";
import type { VehicleStatus } from "@/lib/vehicles";
import { Icon } from "./Icon";

const STATUS_PILL: Record<VehicleStatus, string> = {
  safe: "border-safe/40 bg-safe/10 text-safe",
  hazard: "border-hazard/40 bg-hazard/10 text-hazard",
  critical: "border-critical/50 bg-critical/15 text-critical",
};

export function StatusPill({
  status,
  label,
  className,
}: {
  status: VehicleStatus;
  label: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-terminal text-[11px] font-semibold tracking-wide uppercase",
        STATUS_PILL[status],
        className,
      )}
    >
      {status === "critical" ? (
        <Icon name="stop" className="h-3.5 w-3.5" />
      ) : (
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />
      )}
      {label}
    </span>
  );
}

export function HealthRing({
  value,
  status,
  size = 64,
}: {
  value: number;
  status: VehicleStatus;
  size?: number;
}) {
  // Animate from empty on mount so the score reads as a measurement.
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const t = window.setTimeout(() => setShown(value), 80);
    return () => window.clearTimeout(t);
  }, [value]);

  const d = "M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831";
  return (
    <div
      className="relative flex items-center justify-center"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`Health score ${value} out of 100`}
    >
      <svg className="h-full w-full -rotate-90" viewBox="0 0 36 36" aria-hidden="true">
        <path className="stroke-current text-line" d={d} fill="none" strokeWidth="3" />
        <path
          className={cn(
            "stroke-current transition-[stroke-dasharray] duration-1000 ease-out",
            STATUS_TEXT[status],
          )}
          d={d}
          fill="none"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={`${shown},100`}
        />
      </svg>
      <div className={cn("absolute font-terminal text-label-sm font-bold", STATUS_TEXT[status])}>
        {value}
      </div>
    </div>
  );
}

export function SeverityBadge({ severity, className }: { severity: Severity; className?: string }) {
  const meta = SEVERITY[severity];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-terminal text-[11px] font-semibold tracking-wide uppercase",
        meta.text,
        meta.bg,
        meta.border,
        className,
      )}
    >
      <Icon name={meta.icon} className="h-3.5 w-3.5" />
      {meta.label}
    </span>
  );
}
