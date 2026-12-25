import type { Severity } from "@/lib/api";
import { cn } from "@/lib/utils";
import { zoneFor } from "@/lib/car-zones";

/**
 * An x-ray schematic of a car, nose to the left. The systems named in an
 * assessment light up where they sit, in the severity's colour. It is a
 * generic diagram, not a picture of the owner's model.
 */

const TONE: Record<Severity, string> = {
  ok: "var(--color-safe)",
  monitor: "var(--color-ion)",
  urgent: "var(--color-hazard)",
  stop: "var(--color-critical)",
};

export function CarScan({
  systems,
  severity,
  caption,
  className,
}: {
  systems: string[];
  severity: Severity;
  caption?: string;
  className?: string;
}) {
  const lit = systems.flatMap((name) => {
    const zone = zoneFor(name);
    return zone ? [{ name, at: zone.at }] : [];
  });
  const tone = TONE[severity];
  const line = { pathLength: 1, fill: "none" } as const;

  return (
    <figure className={cn("glass-panel overflow-hidden bg-void text-text", className)}>
      <svg
        viewBox="0 0 800 320"
        className="block w-full"
        role="img"
        aria-label={
          lit.length
            ? `Car schematic highlighting: ${lit.map((z) => z.name).join(", ")}`
            : "Car schematic"
        }
      >
        <g stroke="var(--color-plasma)" strokeOpacity="0.1" aria-hidden="true">
          {Array.from({ length: 19 }, (_, i) => (
            <line key={`v${i}`} x1={40 * (i + 1)} y1="0" x2={40 * (i + 1)} y2="320" />
          ))}
          {Array.from({ length: 7 }, (_, i) => (
            <line key={`h${i}`} x1="0" y1={40 * (i + 1)} x2="800" y2={40 * (i + 1)} />
          ))}
        </g>
        <g
          className="scan-draw"
          stroke="var(--color-muted)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          {/* Body shell with wheel arches */}
          <path
            {...line}
            d="M50 240 C42 214 46 184 72 172 C112 156 170 148 236 142 C272 110 312 76 362 68 C414 60 484 60 530 72 C578 86 622 114 658 138 C696 142 732 148 746 162 C756 186 756 214 750 232 Q746 240 736 240 L662 240 A52 52 0 0 0 558 240 L242 240 A52 52 0 0 0 138 240 Z"
          />
          {/* Glass, door seams, handles and lamps */}
          <path {...line} d="M262 138 C292 110 326 84 366 80 L416 77 V138 Z" />
          <path {...line} d="M432 77 C476 76 512 80 540 90 C566 101 594 118 618 136 L432 138 Z" />
          <path {...line} d="M252 146 C246 176 248 206 256 228 M424 146 V228 M598 146 L576 190" />
          <path {...line} d="M382 160 h26 M546 160 h26 M58 186 q14 -10 34 -10 M746 176 h-24" />
          {/* Wheels */}
          {[190, 610].map((x) => (
            <g key={x}>
              <circle {...line} cx={x} cy="240" r="42" />
              <circle {...line} cx={x} cy="240" r="27" />
              <circle {...line} cx={x} cy="240" r="7" />
              <path {...line} d={`M${x} 213 v54 M${x - 27} 240 h54`} strokeOpacity="0.45" />
            </g>
          ))}
          {/* Running gear, fainter: radiator, engine, gearbox, shaft, exhaust, tank */}
          <g strokeOpacity="0.5" strokeWidth="1.75">
            <path {...line} d="M100 176 h12 v40 h-12 z" />
            <path
              {...line}
              d="M140 170 h80 v34 h-80 z M150 170 v-11 h60 v11 M165 159 v-8 M180 159 v-8 M195 159 v-8"
            />
            <path {...line} d="M220 180 h38 l46 26 v14 h-42 l-42 -16" />
            <path {...line} d="M304 213 H566" />
            <path
              {...line}
              d="M206 204 C232 244 262 246 300 246 H392 M392 238 h76 v16 h-76 z M468 246 H738"
            />
            <path {...line} d="M550 172 h70 v32 h-70 z" />
          </g>
        </g>
        {lit.map((zone) =>
          zone.at.map(([x, y]) => (
            <g key={`${zone.name}-${x}-${y}`}>
              <circle className="scan-ping" cx={x} cy={y} r="18" fill={tone} />
              <circle cx={x} cy={y} r="19" fill={tone} fillOpacity="0.28" />
              <circle cx={x} cy={y} r="8" fill={tone} />
            </g>
          )),
        )}
      </svg>
      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-3 py-2 font-terminal text-[11px] text-muted">
        {lit.map((zone) => (
          <span key={zone.name} className="flex items-center gap-1.5 text-text">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: tone }} />
            {zone.name}
          </span>
        ))}
        <span className="ml-auto">{caption ?? "Schematic, not your exact model"}</span>
      </figcaption>
    </figure>
  );
}
