import * as Popover from "@radix-ui/react-popover";
import { SignedIn, SignedOut, SignInButton, UserButton } from "@clerk/clerk-react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import { refreshEntitlement, refreshUsage } from "@/lib/plans";
import { useHydrated } from "@/lib/store";
import { cn } from "@/lib/utils";
import {
  assessVehicle,
  setActiveVehicleId,
  setDemoMode,
  timeAgo,
  useDemoMode,
  useVehicles,
  vehicleName,
} from "@/lib/vehicles";
import { Icon } from "./Icon";
import { StatusPill } from "./Status";

const NAV = [
  { to: "/fleet", label: "Fleet", icon: "directions_car" },
  { to: "/ai-mechanic", label: "Sparky", icon: "smart_toy" },
  { to: "/billing", label: "Plans", icon: "credit_card" },
  { to: "/settings", label: "Settings", icon: "settings" },
] as const;

export function Logo({ className }: { className?: string }) {
  return (
    <Link
      to="/"
      className={cn("flex items-center gap-2.5 transition-opacity hover:opacity-90", className)}
    >
      <img src="/favicon.svg" alt="" width={32} height={32} className="h-8 w-8" />
      <span className="font-display text-[22px] font-bold tracking-tight text-text">
        Auto<span className="text-plasma">gnosis</span>
      </span>
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const demo = useDemoMode();
  const hydrated = useHydrated();
  const { pathname } = useLocation();

  // Plan and quota come from the server; unreachable means Free.
  useEffect(() => {
    void refreshEntitlement();
    void refreshUsage();
  }, []);

  return (
    <div className="min-h-screen bg-void text-text selection:bg-plasma selection:text-on-primary">
      <a
        href="#main"
        className="sr-only z-[60] rounded-lg bg-plasma px-4 py-2 text-on-primary focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <header className="fixed top-0 z-40 flex h-16 w-full items-center justify-between gap-3 border-b border-line bg-glass px-margin-mobile shadow-[inset_0_-1px_0_rgba(255,240,210,0.04),0_8px_24px_-12px_rgba(0,0,0,0.7)] backdrop-blur-md md:px-margin-desktop">
        <div className="flex h-full items-center gap-10">
          <Logo />
          <nav aria-label="Main" className="hidden h-full items-stretch gap-1 md:flex">
            {NAV.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                aria-current={pathname === item.to ? "page" : undefined}
                className={cn(
                  "flex items-center border-b-[3px] px-3 pt-[3px] font-terminal text-xs tracking-wide uppercase transition-colors",
                  pathname === item.to
                    ? "border-plasma text-plasma"
                    : "border-transparent text-muted hover:text-text",
                )}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {hydrated && demo ? (
            <button
              onClick={() => setDemoMode(false)}
              className="hidden items-center gap-2 rounded-full border border-hazard/50 bg-hazard/10 px-3 py-1 font-terminal text-[11px] text-hazard transition-colors hover:bg-hazard/20 sm:flex"
              title="Hide the three sample vehicles"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-hazard" />
              Demo fleet on
              <Icon name="close" className="h-3.5 w-3.5" />
            </button>
          ) : null}

          {hydrated ? <AlertsButton /> : null}

          <SignedIn>
            <UserButton
              appearance={{
                elements: {
                  avatarBox: "h-9 w-9 border border-plasma shadow-[0_0_10px_rgba(255,154,31,0.3)]",
                },
              }}
            />
          </SignedIn>
          <SignedOut>
            <SignInButton mode="modal">
              <button className="btn btn-primary px-3.5 py-1.5 text-xs">Sign in</button>
            </SignInButton>
          </SignedOut>
        </div>
      </header>

      {/* Clearance for the fixed header and, on phones, the tab bar. */}
      <main id="main" className="min-h-screen w-full pt-20 pb-20 md:pb-8">
        <div key={pathname} className="page-enter">
          {children}
        </div>
      </main>

      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-line bg-deep pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {NAV.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            aria-current={pathname === item.to ? "page" : undefined}
            className={cn(
              "flex h-16 flex-col items-center justify-center gap-1 border-t-[3px] font-terminal text-[11px] tracking-wide uppercase",
              pathname === item.to ? "border-plasma text-plasma" : "border-transparent text-muted",
            )}
          >
            <Icon name={item.icon} className="h-5 w-5" />
            {item.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

function AlertsButton() {
  const vehicles = useVehicles();
  const navigate = useNavigate();
  const flagged = vehicles
    .map((v) => ({ vehicle: v, assessment: assessVehicle(v) }))
    .filter(({ assessment }) => assessment.status !== "safe")
    .sort((a, b) => a.assessment.health - b.assessment.health);
  const critical = flagged.some(({ assessment }) => assessment.status === "critical");

  return (
    <Popover.Root>
      <Popover.Trigger
        className="relative rounded-lg p-2 text-muted transition-colors hover:bg-surface-container hover:text-ion data-[state=open]:text-ion"
        aria-label={flagged.length ? `${flagged.length} vehicles need attention` : "Fleet alerts"}
      >
        <Icon
          name={flagged.length ? "notifications_active" : "notifications"}
          className="h-5 w-5"
        />
        {flagged.length ? (
          <span
            className={cn(
              "absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-terminal text-[9px] font-bold text-void",
              critical ? "bg-critical" : "bg-hazard",
            )}
          >
            {flagged.length}
          </span>
        ) : null}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          className="z-50 w-[min(22rem,calc(100vw-2rem))] glass-float rounded-xl border border-line p-2 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
        >
          <div className="px-2 pt-1 pb-2 font-terminal text-[11px] tracking-widest text-muted uppercase">
            Fleet alerts
          </div>
          {flagged.length === 0 ? (
            <div className="flex items-center gap-2 px-2 pb-2 text-sm text-safe">
              <Icon name="shield_ok" className="h-4 w-4" /> Every vehicle looks healthy.
            </div>
          ) : (
            <ul className="space-y-1">
              {flagged.map(({ vehicle, assessment }) => (
                <li key={vehicle.id}>
                  <Popover.Close asChild>
                    <button
                      onClick={() => {
                        setActiveVehicleId(vehicle.id);
                        void navigate({ to: "/ai-mechanic" });
                      }}
                      className="w-full rounded-lg px-2 py-2 text-left transition-colors hover:bg-surface-container"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm text-text">{vehicleName(vehicle)}</span>
                        <StatusPill status={assessment.status} label={assessment.label} />
                      </div>
                      <div className="mt-0.5 truncate text-xs text-muted">
                        {vehicle.lastDiagnosis
                          ? `${vehicle.lastDiagnosis.summary} · ${timeAgo(vehicle.lastDiagnosis.at)}`
                          : (vehicle.notes ?? "Due for a check")}
                      </div>
                    </button>
                  </Popover.Close>
                </li>
              ))}
            </ul>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
