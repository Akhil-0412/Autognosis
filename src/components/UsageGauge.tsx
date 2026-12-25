import { useEffect, useState } from "react";

import { formatCountdown, msUntilReset, useQuota } from "@/lib/plans";
import { useNow } from "@/lib/store";
import { cn } from "@/lib/utils";

const CX = 100;
const CY = 100;
const R = 78;
// Needle sweeps the top half: -90deg (empty) to +90deg (full).
const TICKS = Array.from({ length: 11 }, (_, i) => {
  const a = Math.PI + (i / 10) * Math.PI;
  const long = i % 5 === 0;
  const r1 = R + 6;
  const r2 = R + (long ? 15 : 11);
  return {
    key: i,
    long,
    x1: CX + r1 * Math.cos(a),
    y1: CY + r1 * Math.sin(a),
    x2: CX + r2 * Math.cos(a),
    y2: CY + r2 * Math.sin(a),
  };
});

/** Daily question quota as an instrument-cluster dial. Server numbers when known. */
export function UsageGauge({ loading = false }: { loading?: boolean }) {
  const quota = useQuota();
  const now = useNow(1000);
  // Start at zero and sweep to the reading, like a gauge powering up.
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setArmed(true), 120);
    return () => window.clearTimeout(t);
  }, []);

  const unlimited = quota.limit === null;
  const ratio = unlimited ? 0.06 : Math.min(1, quota.used / Math.max(1, quota.limit ?? 1));
  const shown = armed && !loading ? ratio : 0;
  const tone = ratio >= 1 ? "critical" : ratio >= 0.8 ? "hazard" : "plasma";
  const color = {
    critical: "var(--color-critical)",
    hazard: "var(--color-hazard)",
    plasma: "var(--color-plasma)",
  }[tone];
  const resetMs = quota.resetsAt ? Math.max(0, quota.resetsAt - now) : msUntilReset(now);
  const arc = `M ${CX - R} ${CY} A ${R} ${R} 0 0 1 ${CX + R} ${CY}`;

  return (
    <div className="flex flex-col items-center">
      <svg
        viewBox="0 0 200 118"
        className="w-full max-w-[260px]"
        role="meter"
        aria-label="Sparky questions used today"
        aria-valuenow={quota.used}
        aria-valuemin={0}
        {...(quota.limit !== null ? { "aria-valuemax": quota.limit } : {})}
      >
        {TICKS.map((t) => (
          <line
            key={t.key}
            x1={t.x1}
            y1={t.y1}
            x2={t.x2}
            y2={t.y2}
            stroke="var(--color-muted)"
            strokeWidth={t.long ? 2 : 1}
            opacity={t.long ? 0.9 : 0.5}
          />
        ))}
        <path
          d={arc}
          fill="none"
          stroke="var(--color-line)"
          strokeWidth="10"
          strokeLinecap="round"
        />
        <path
          d={arc}
          pathLength={100}
          fill="none"
          stroke={color}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={`${Math.max(shown * 100, 0.1)} 100`}
          style={{
            transition: "stroke-dasharray 900ms cubic-bezier(0.22, 0.9, 0.3, 1.0), stroke 300ms",
            filter: `drop-shadow(0 0 4px ${color})`,
          }}
        />
        <g
          style={{
            transformOrigin: `${CX}px ${CY}px`,
            transform: `rotate(${-90 + shown * 180}deg)`,
            transition: "transform 1000ms cubic-bezier(0.34, 1.45, 0.5, 1)",
          }}
        >
          <line
            x1={CX}
            y1={CY}
            x2={CX}
            y2={CY - R + 6}
            stroke="var(--color-text)"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </g>
        <circle
          cx={CX}
          cy={CY}
          r="7"
          fill="var(--color-surface-container-high)"
          stroke="var(--color-text)"
          strokeWidth="1.5"
        />
        <circle cx={CX} cy={CY} r="2.5" fill={color} />
      </svg>

      <div
        className={cn(
          "-mt-1 font-display text-3xl font-bold",
          loading && "skeleton text-transparent",
        )}
      >
        {loading ? (
          "00 / 00"
        ) : (
          <>
            <span className="text-text">{quota.used}</span>
            <span className="text-muted"> / {unlimited ? "∞" : quota.limit}</span>
          </>
        )}
      </div>
      <div className="mt-1 font-terminal text-[11px] tracking-wide text-muted uppercase">
        Questions today · resets in {formatCountdown(resetMs)}
      </div>
    </div>
  );
}
