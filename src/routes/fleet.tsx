import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { AppShell } from "@/components/AppShell";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Icon } from "@/components/Icon";
import { MarkFixedButton } from "@/components/MarkFixedButton";
import { HealthRing, SeverityBadge, StatusPill } from "@/components/Status";
import { VehicleDialog } from "@/components/VehicleDialog";
import { usePlan } from "@/lib/plans";
import { formatDistance, usePreferences } from "@/lib/preferences";
import { countRecords, deleteRecordsFor } from "@/lib/service";
import { useHydrated } from "@/lib/store";
import { clearThread, useConsultationCount } from "@/lib/threads";
import { cn } from "@/lib/utils";
import {
  assessVehicle,
  deleteVehicle,
  setActiveVehicleId,
  setDemoMode,
  timeAgo,
  useDemoMode,
  useVehicles,
  vehicleName,
  type Vehicle,
  type VehicleStatus,
} from "@/lib/vehicles";

export const Route = createFileRoute("/fleet")({
  component: FleetPage,
  head: () => ({
    meta: [
      { title: "Vehicle Fleet — Autognosis" },
      {
        name: "description",
        content: "Health scores, latest diagnoses and service history for every vehicle you track.",
      },
    ],
  }),
});

function useCounter(target: number) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    let frame = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const progress = Math.min(1, (t - start) / 700);
      setValue(Math.round(target * (1 - Math.pow(1 - progress, 3))));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return value;
}

function Metric({
  label,
  value,
  suffix = "",
  tone,
  icon,
}: {
  label: string;
  value: number;
  suffix?: string;
  tone: string;
  icon: string;
}) {
  const shown = useCounter(value);
  return (
    <div className="glass-panel flex items-center justify-between p-5">
      <div>
        <div className="mb-1 font-terminal text-[11px] tracking-widest text-muted uppercase">
          {label}
        </div>
        <div className={cn("font-display text-headline-md", tone)}>
          {shown.toLocaleString()}
          {suffix}
        </div>
      </div>
      <Icon name={icon} className={cn("h-9 w-9 opacity-40", tone)} />
    </div>
  );
}

const ASK_TONE: Record<VehicleStatus, string> = {
  safe: "text-plasma",
  hazard: "text-hazard",
  critical: "text-critical",
};

const CARD_BORDER: Record<VehicleStatus, string> = {
  safe: "hover:border-plasma hover:shadow-[0_0_25px_rgba(255,154,31,0.2)]",
  hazard: "border-hazard/40 hover:border-hazard",
  critical: "border-critical/60 shadow-[0_0_20px_rgba(255,77,26,0.15)] hover:border-critical",
};

const HEADER_TONE: Record<VehicleStatus, string> = {
  safe: "bg-deep/70",
  hazard: "bg-hazard/10",
  critical: "bg-critical/10",
};

function FleetPage() {
  const hydrated = useHydrated();
  const navigate = useNavigate();
  const vehicles = useVehicles();
  const demo = useDemoMode();
  const plan = usePlan();
  const prefs = usePreferences();
  const consultations = useConsultationCount();
  const [editing, setEditing] = useState<Vehicle | null>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Vehicle | null>(null);

  const assessed = vehicles.map((v) => ({ vehicle: v, assessment: assessVehicle(v) }));
  const attention = assessed.filter((a) => a.assessment.status !== "safe").length;
  const avgHealth = assessed.length
    ? Math.round(assessed.reduce((sum, a) => sum + a.assessment.health, 0) / assessed.length)
    : 0;
  const ownCount = vehicles.filter((v) => !v.demo).length;

  const open = (vehicle: Vehicle) => {
    setActiveVehicleId(vehicle.id);
    void navigate({ to: "/ai-mechanic" });
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl px-margin-mobile md:px-margin-desktop">
        <header className="mb-stack-lg flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <h1 className="font-display text-headline-md text-text md:text-headline-lg">
              Vehicle fleet
            </h1>
            <p className="mt-1 text-body-md text-muted">
              Health scores update every time Sparky diagnoses a problem.
              {hydrated ? (
                <span className="ml-1 font-terminal text-xs">
                  {ownCount} of {plan.maxVehicles ?? "unlimited"} vehicles on {plan.name}.
                </span>
              ) : null}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {hydrated && !demo ? (
              <button onClick={() => setDemoMode(true)} className="btn btn-ghost">
                Show demo fleet
              </button>
            ) : null}
            <button onClick={() => setAdding(true)} className="btn btn-primary">
              <Icon name="add" className="h-4 w-4" /> Register vehicle
            </button>
          </div>
        </header>

        <div className="stagger mb-stack-lg grid grid-cols-2 gap-3 md:gap-gutter lg:grid-cols-4">
          <Metric
            label="Vehicles"
            value={vehicles.length}
            tone="text-plasma"
            icon="directions_car"
          />
          <Metric
            label="Need attention"
            value={attention}
            tone={attention ? "text-hazard" : "text-safe"}
            icon={attention ? "warning" : "shield_ok"}
          />
          <Metric
            label="Average health"
            value={avgHealth}
            tone={avgHealth >= 75 ? "text-safe" : avgHealth >= 50 ? "text-hazard" : "text-critical"}
            icon="speed"
          />
          <Metric
            label="Sparky consultations"
            value={consultations}
            tone="text-ion"
            icon="smart_toy"
          />
        </div>

        {!hydrated ? null : vehicles.length === 0 ? (
          <div className="glass-panel flex flex-col items-center justify-center p-12 text-center">
            <div className="mb-4 flex h-20 w-20 items-center justify-center rounded-2xl border border-plasma/30 bg-plasma/10 text-plasma shadow-[0_0_30px_rgba(255,154,31,0.2)]">
              <Icon name="directions_car" className="h-10 w-10" />
            </div>
            <h2 className="font-display text-headline-sm text-text">No vehicles yet</h2>
            <p className="mt-2 max-w-md text-body-md text-muted">
              Add your car, van or truck to start tracking its health, or load three sample vehicles
              to see how Autognosis works.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button onClick={() => setAdding(true)} className="btn btn-primary">
                <Icon name="add" className="h-4 w-4" /> Add your first vehicle
              </button>
              <button onClick={() => setDemoMode(true)} className="btn btn-ghost">
                Load demo fleet
              </button>
            </div>
          </div>
        ) : (
          <div className="stagger grid grid-cols-1 gap-gutter lg:grid-cols-2 xl:grid-cols-3">
            {assessed.map(({ vehicle: v, assessment }) => (
              <article
                key={v.id}
                className={cn(
                  "glass-panel lift group relative flex flex-col overflow-hidden",
                  CARD_BORDER[assessment.status],
                )}
              >
                <div
                  className={cn(
                    "flex items-center justify-between gap-2 border-b border-line px-4 py-3",
                    HEADER_TONE[assessment.status],
                  )}
                >
                  <StatusPill status={assessment.status} label={assessment.label} />
                  <div className="flex items-center gap-1">
                    {v.demo ? (
                      <span className="rounded bg-surface-container px-2 py-0.5 font-terminal text-[10px] text-muted">
                        DEMO
                      </span>
                    ) : null}
                    <button
                      onClick={() => setEditing(v)}
                      aria-label={`Edit ${vehicleName(v)}`}
                      className="rounded-md p-1.5 text-muted transition-colors hover:bg-surface-container hover:text-ion"
                    >
                      <Icon name="edit" className="h-4 w-4" />
                    </button>
                    {!v.demo ? (
                      <button
                        onClick={() => setRemoving(v)}
                        aria-label={`Remove ${vehicleName(v)}`}
                        className="rounded-md p-1.5 text-muted transition-colors hover:bg-critical/15 hover:text-critical"
                      >
                        <Icon name="delete" className="h-4 w-4" />
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-1 flex-col p-5">
                  <div className="mb-4 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-terminal text-xs text-muted">{v.year}</div>
                      <h2 className="truncate font-display text-headline-sm text-text">
                        {v.make} {v.model}
                      </h2>
                      <div className="mt-1.5 inline-block rounded-sm border border-yellow-500 bg-yellow-400 px-2.5 py-0.5 font-terminal text-sm font-bold text-black">
                        {v.plate}
                      </div>
                    </div>
                    <HealthRing value={assessment.health} status={assessment.status} />
                  </div>

                  {v.lastDiagnosis ? (
                    <div className="mb-4 rounded-lg border border-line bg-surface/60 px-3 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <SeverityBadge severity={v.lastDiagnosis.severity} />
                        <span className="font-terminal text-[10px] text-muted">
                          {timeAgo(v.lastDiagnosis.at)}
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm text-text/90">{v.lastDiagnosis.summary}</p>
                      <MarkFixedButton vehicle={v} className="mt-2" />
                    </div>
                  ) : v.notes ? (
                    <div className="mb-4 rounded-lg border border-hazard/30 bg-hazard/5 px-3 py-2.5 text-sm text-text/85">
                      <span className="mb-1 block font-terminal text-[10px] tracking-widest text-hazard uppercase">
                        Reported, not yet diagnosed
                      </span>
                      {v.notes}
                      <MarkFixedButton vehicle={v} className="mt-2 flex" />
                    </div>
                  ) : (
                    <div className="mb-4 rounded-lg border border-line/70 px-3 py-2.5 text-sm text-muted">
                      No problems reported.
                    </div>
                  )}

                  <div className="mt-auto flex items-center justify-between border-t border-line pt-3 font-terminal text-xs text-muted">
                    <span className="flex items-center gap-3">
                      <span className="flex items-center gap-1">
                        <Icon name="speed" className="h-4 w-4" />{" "}
                        {formatDistance(v.mileage, prefs.distanceUnit)}
                      </span>
                      <span className="flex items-center gap-1">
                        <Icon name="history" className="h-4 w-4" /> {countRecords(v.id)}
                      </span>
                    </span>
                    <button
                      onClick={() => open(v)}
                      className={cn(
                        "flex min-h-8 items-center gap-1 font-semibold hover:underline",
                        ASK_TONE[assessment.status],
                      )}
                    >
                      Ask Sparky <Icon name="arrow_forward" className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      <VehicleDialog open={adding} onOpenChange={setAdding} />
      <VehicleDialog
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        vehicle={editing}
      />
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={removing ? `Remove ${vehicleName(removing)}?` : "Remove vehicle?"}
        description="Its conversation with Sparky and its service log are deleted too. This can't be undone."
        confirmLabel="Remove vehicle"
        onConfirm={() => {
          if (removing) {
            deleteVehicle(removing.id);
            deleteRecordsFor(removing.id);
            clearThread(removing.id);
          }
          setRemoving(null);
        }}
      />
    </AppShell>
  );
}
