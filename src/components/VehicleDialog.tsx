import { Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";

import { usePlan } from "@/lib/plans";
import { toDisplayDistance, toMiles, usePreferences } from "@/lib/preferences";
import {
  addVehicle,
  getUserVehicles,
  updateVehicle,
  vehicleName,
  type Vehicle,
  type VehicleInput,
} from "@/lib/vehicles";
import { Icon } from "./Icon";
import { Modal } from "./Modal";

const VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/;
const MAX_YEAR = new Date().getFullYear() + 1;

export function VehicleDialog({
  open,
  onOpenChange,
  vehicle,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Edit this vehicle; omit to register a new one. */
  vehicle?: Vehicle | null;
  onSaved?: (vehicle: Vehicle) => void;
}) {
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      icon={vehicle ? "edit" : "directions_car"}
      title={vehicle ? "Edit vehicle" : "Register a vehicle"}
      subtitle={vehicle ? vehicleName(vehicle) : "Sparky tailors every answer to it"}
    >
      {/* Keyed so the form starts fresh each time it opens. */}
      {open ? (
        <VehicleForm
          key={vehicle?.id ?? "new"}
          vehicle={vehicle ?? null}
          onDone={(saved) => {
            onSaved?.(saved);
            onOpenChange(false);
          }}
          onCancel={() => onOpenChange(false)}
        />
      ) : null}
    </Modal>
  );
}

function VehicleForm({
  vehicle,
  onDone,
  onCancel,
}: {
  vehicle: Vehicle | null;
  onDone: (vehicle: Vehicle) => void;
  onCancel: () => void;
}) {
  const prefs = usePreferences();
  const plan = usePlan();
  const [year, setYear] = useState(String(vehicle?.year ?? new Date().getFullYear()));
  const [make, setMake] = useState(vehicle?.make ?? "");
  const [model, setModel] = useState(vehicle?.model ?? "");
  const [plate, setPlate] = useState(vehicle?.plate ?? "");
  const [odometer, setOdometer] = useState(
    vehicle ? String(toDisplayDistance(vehicle.mileage, prefs.distanceUnit)) : "",
  );
  const [vin, setVin] = useState(vehicle?.vin ?? "");
  const [notes, setNotes] = useState(vehicle?.notes ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const ownCount = getUserVehicles().length;
  const atLimit = !vehicle && plan.maxVehicles !== null && ownCount >= plan.maxVehicles;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    const yearNum = Number(year);
    const odoNum = odometer.trim() === "" ? 0 : Number(odometer.replace(/[,\s]/g, ""));
    const cleanVin = vin.trim().toUpperCase();

    if (!Number.isInteger(yearNum) || yearNum < 1950 || yearNum > MAX_YEAR)
      next["year"] = `Enter a year from 1950 to ${MAX_YEAR}`;
    if (!make.trim()) next["make"] = "Enter the manufacturer";
    if (!model.trim()) next["model"] = "Enter the model";
    if (!plate.trim()) next["plate"] = "Enter the registration";
    if (!Number.isFinite(odoNum) || odoNum < 0 || odoNum > 2_000_000)
      next["odometer"] = "Enter the odometer reading";
    if (cleanVin && !VIN_RE.test(cleanVin))
      next["vin"] = "A VIN is 17 letters and digits, without I, O or Q";
    setErrors(next);
    if (Object.keys(next).length > 0 || atLimit) return;

    const input: VehicleInput = {
      year: yearNum,
      make: make.trim().slice(0, 40),
      model: model.trim().slice(0, 60),
      plate: plate.trim().toUpperCase().slice(0, 12),
      vin: cleanVin || null,
      mileage: toMiles(odoNum, prefs.distanceUnit),
      notes: notes.trim().slice(0, 500) || null,
    };

    if (vehicle) {
      updateVehicle(vehicle.id, input);
      onDone({ ...vehicle, ...input });
    } else {
      onDone(addVehicle(input));
    }
  };

  const err = (key: string) =>
    errors[key] ? (
      <p id={`${key}-error`} className="mt-1 text-xs text-critical">
        {errors[key]}
      </p>
    ) : null;
  const invalid = (key: string) =>
    errors[key] ? { "aria-invalid": true as const, "aria-describedby": `${key}-error` } : {};

  return (
    <form onSubmit={submit} className="space-y-4 p-5" noValidate>
      {atLimit ? (
        <div className="rounded-lg border border-hazard/40 bg-hazard/10 p-3 text-sm text-hazard">
          Your {plan.name} plan covers {plan.maxVehicles} vehicles.{" "}
          <Link to="/billing" className="underline underline-offset-2">
            Upgrade
          </Link>{" "}
          to add more.
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="veh-year" className="field-label">
            Model year
          </label>
          <input
            id="veh-year"
            name="year"
            autoComplete="off"
            inputMode="numeric"
            value={year}
            onChange={(e) => setYear(e.target.value)}
            className="field font-terminal"
            {...invalid("year")}
          />
          {err("year")}
        </div>
        <div>
          <label htmlFor="veh-plate" className="field-label">
            Registration
          </label>
          <input
            id="veh-plate"
            name="plate"
            autoComplete="off"
            spellCheck={false}
            placeholder="AB24 XYZ…"
            value={plate}
            onChange={(e) => setPlate(e.target.value)}
            className="field font-terminal uppercase"
            {...invalid("plate")}
          />
          {err("plate")}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="veh-make" className="field-label">
            Make
          </label>
          <input
            id="veh-make"
            placeholder="Ford, Toyota, BMW"
            value={make}
            onChange={(e) => setMake(e.target.value)}
            className="field"
            autoComplete="off"
            {...invalid("make")}
          />
          {err("make")}
        </div>
        <div>
          <label htmlFor="veh-model" className="field-label">
            Model
          </label>
          <input
            id="veh-model"
            placeholder="F-150 EcoBoost, Corolla"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="field"
            autoComplete="off"
            {...invalid("model")}
          />
          {err("model")}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="veh-odo" className="field-label">
            Odometer ({prefs.distanceUnit})
          </label>
          <input
            id="veh-odo"
            inputMode="numeric"
            placeholder="42000"
            value={odometer}
            onChange={(e) => setOdometer(e.target.value)}
            className="field font-terminal"
            {...invalid("odometer")}
          />
          {err("odometer")}
        </div>
        <div>
          <label htmlFor="veh-vin" className="field-label">
            VIN <span className="normal-case tracking-normal text-muted/70">(optional)</span>
          </label>
          <input
            id="veh-vin"
            name="vin"
            autoComplete="off"
            spellCheck={false}
            placeholder="17 characters…"
            maxLength={17}
            value={vin}
            onChange={(e) => setVin(e.target.value)}
            className="field font-terminal uppercase"
            {...invalid("vin")}
          />
          {err("vin")}
        </div>
      </div>

      <div>
        <label htmlFor="veh-notes" className="field-label">
          Current symptoms{" "}
          <span className="normal-case tracking-normal text-muted/70">(optional)</span>
        </label>
        <textarea
          id="veh-notes"
          rows={2}
          placeholder="Check engine light on, squeal from the front brakes, code P0420"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="field resize-none"
        />
      </div>

      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <button type="button" onClick={onCancel} className="btn btn-ghost">
          Cancel
        </button>
        <button type="submit" disabled={atLimit} className="btn btn-primary">
          <Icon name={vehicle ? "check" : "add"} className="h-4 w-4" />
          {vehicle ? "Save changes" : "Register vehicle"}
        </button>
      </div>
    </form>
  );
}
