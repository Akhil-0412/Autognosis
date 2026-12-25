import type { Severity, Triage } from "@/lib/api";
import { formatCostRange, type Market } from "@/lib/preferences";
import { cn } from "@/lib/utils";
import { timeAgo } from "@/lib/vehicles";
import { Icon } from "./Icon";
import { SAFE_TO_DRIVE, SEVERITY } from "@/lib/severity";
import { canScan } from "@/lib/car-zones";
import { CarScan } from "./CarScan";

const SCALE: Severity[] = ["ok", "monitor", "urgent", "stop"];
const LIKELIHOOD = {
  high: { width: "85%", label: "High" },
  medium: { width: "55%", label: "Medium" },
  low: { width: "25%", label: "Low" },
};

export function TriagePanel({
  triage,
  at,
  market,
}: {
  triage: Triage;
  at: number;
  market: Market;
}) {
  const meta = SEVERITY[triage.severity];
  const drive = SAFE_TO_DRIVE[triage.safe_to_drive];
  const cost = formatCostRange(triage.cost_low, triage.cost_high, market);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between font-terminal text-[11px] tracking-widest text-muted uppercase">
        <span>Latest assessment</span>
        <span>{timeAgo(at)}</span>
      </div>

      <div className={cn("rounded-xl border p-4", meta.border, meta.bg)}>
        <div
          className={cn("flex items-center gap-2 font-terminal text-label-md uppercase", meta.text)}
        >
          <Icon name={meta.icon} className="h-5 w-5" />
          {meta.label}
        </div>
        <p className="mt-2 font-display text-lg leading-snug text-text">{triage.summary}</p>
        {/* A stop-severity heading already says "Do not drive". */}
        {triage.severity !== "stop" ? (
          <div className={cn("mt-3 flex items-center gap-2 font-terminal text-xs", drive.text)}>
            <Icon
              name={triage.safe_to_drive === "yes" ? "check_circle" : "directions_car"}
              className="h-4 w-4"
            />
            {drive.label}
          </div>
        ) : null}
      </div>

      {canScan(triage.systems) ? (
        <CarScan systems={triage.systems} severity={triage.severity} />
      ) : null}

      <div role="img" aria-label={`Severity: ${meta.label}`}>
        <div className="grid grid-cols-4 gap-1">
          {SCALE.map((level) => (
            <div
              key={level}
              className={cn(
                "h-1.5 rounded-sm",
                SCALE.indexOf(level) <= SCALE.indexOf(triage.severity)
                  ? SEVERITY[triage.severity].bar
                  : "bg-line",
              )}
            />
          ))}
        </div>
        <div className="mt-1 grid grid-cols-4 font-terminal text-[10px] text-muted">
          <span>OK</span>
          <span className="text-center">Monitor</span>
          <span className="text-center">Soon</span>
          <span className="text-right">Stop</span>
        </div>
      </div>

      {triage.likely_causes.length > 0 ? (
        <section>
          <h3 className="mb-2 font-terminal text-[11px] tracking-widest text-muted uppercase">
            Likely causes
          </h3>
          <ul className="space-y-2.5">
            {triage.likely_causes.map((cause) => (
              <li key={cause.name}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="text-text">{cause.name}</span>
                  <span className="shrink-0 font-terminal text-[11px] text-muted">
                    {LIKELIHOOD[cause.likelihood].label}
                  </span>
                </div>
                <div className="mt-1 h-1 overflow-hidden rounded-sm bg-line">
                  <div
                    className="h-full rounded-sm bg-plasma"
                    style={{ width: LIKELIHOOD[cause.likelihood].width }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {cost ? (
        <section className="flex items-center justify-between gap-3 rounded-lg border border-line bg-deep/70 px-3.5 py-3">
          <div className="min-w-0">
            <div className="font-terminal text-[11px] tracking-widest text-muted uppercase">
              Estimated repair
            </div>
            <div className="mt-0.5 text-[11px] text-muted">
              Independent garage, parts and labour
            </div>
          </div>
          <div className="shrink-0 text-right font-display text-lg font-semibold whitespace-nowrap text-text">
            {cost}
          </div>
        </section>
      ) : null}

      {triage.fault_codes.length > 0 || triage.systems.length > 0 ? (
        <section className="flex flex-wrap gap-1.5">
          {triage.fault_codes.map((code) => (
            <span
              key={code}
              className="rounded border border-hazard/40 bg-hazard/10 px-2 py-0.5 font-terminal text-xs text-hazard"
            >
              {code}
            </span>
          ))}
          {triage.systems.map((system) => (
            <span
              key={system}
              className="rounded border border-line bg-surface px-2 py-0.5 font-terminal text-xs text-muted"
            >
              {system}
            </span>
          ))}
        </section>
      ) : null}

      {triage.next_steps.length > 0 ? (
        <section>
          <h3 className="mb-2 font-terminal text-[11px] tracking-widest text-muted uppercase">
            Next steps
          </h3>
          <ol className="space-y-2">
            {triage.next_steps.map((step, i) => (
              <li key={step} className="flex gap-2.5 text-sm text-text/90">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-plasma/50 font-terminal text-[10px] text-plasma">
                  {i + 1}
                </span>
                {step}
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <p className="border-t border-line pt-3 text-[11px] leading-relaxed text-muted">
        An AI assessment from your description, not an inspection. Confirm with a qualified mechanic
        before relying on it, especially for brakes, steering or anything marked do not drive.
      </p>
    </div>
  );
}
