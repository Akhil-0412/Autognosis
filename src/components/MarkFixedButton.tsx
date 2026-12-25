import { useState } from "react";
import { toast } from "sonner";

import { markFixed } from "@/lib/sparky";
import { cn } from "@/lib/utils";
import { vehicleName, type Vehicle } from "@/lib/vehicles";
import { ConfirmDialog } from "./ConfirmDialog";
import { Icon } from "./Icon";

/** Clears a vehicle's open problem once the owner has had it repaired. */
export function MarkFixedButton({ vehicle, className }: { vehicle: Vehicle; className?: string }) {
  const [open, setOpen] = useState(false);
  if (!vehicle.lastDiagnosis && !vehicle.notes) return null;

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className={cn(
          "inline-flex min-h-8 items-center gap-1 font-terminal text-[11px] text-safe transition-colors hover:text-text",
          className,
        )}
      >
        <Icon name="check_circle" className="h-3.5 w-3.5" /> Mark fixed
      </button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        danger={false}
        title="Mark the problem as fixed?"
        description={`Clears the open diagnosis and reported symptoms for your ${vehicleName(vehicle)}, so its health score reflects the repair. The conversation is kept.`}
        confirmLabel="Mark fixed"
        onConfirm={() => {
          markFixed(vehicle.id);
          toast.success("Marked as fixed");
        }}
      />
    </>
  );
}
