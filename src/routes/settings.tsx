import { SignInButton, useClerk, useUser } from "@clerk/clerk-react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/AppShell";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Icon } from "@/components/Icon";
import { clearConversations, exportBackup, importBackup, resetEverything } from "@/lib/backup";
import { usePlan } from "@/lib/plans";
import {
  MARKETS,
  setPreferences,
  usePreferences,
  type DistanceUnit,
  type Market,
} from "@/lib/preferences";
import { useHydrated } from "@/lib/store";
import { useConsultationCount } from "@/lib/threads";
import { onTabKeys } from "@/lib/a11y";
import { cn } from "@/lib/utils";
import { useVehicles } from "@/lib/vehicles";

export const Route = createFileRoute("/settings")({
  component: SettingsPage,
  head: () => ({
    meta: [
      { title: "Settings — Autognosis" },
      {
        name: "description",
        content: "Your account, regional preferences and the data Autognosis keeps for you.",
      },
    ],
  }),
});

const TABS = [
  { id: "profile", label: "Account", icon: "person" },
  { id: "preferences", label: "Preferences", icon: "public" },
  { id: "data", label: "Your data", icon: "database" },
] as const;

type TabId = (typeof TABS)[number]["id"];

function SettingsPage() {
  const [tab, setTab] = useState<TabId>("profile");
  const hydrated = useHydrated();

  return (
    <AppShell>
      <div className="mx-auto max-w-5xl px-margin-mobile md:px-margin-desktop">
        <header className="mb-stack-lg">
          <h1 className="font-display text-headline-md text-text md:text-headline-lg">Settings</h1>
          <p className="mt-2 text-body-md text-muted">
            Your account, how Sparky talks about money and distance, and your data.
          </p>
        </header>

        <div className="grid grid-cols-1 gap-gutter md:grid-cols-12">
          <nav className="md:col-span-3" aria-label="Settings sections">
            <div
              role="tablist"
              aria-orientation="vertical"
              onKeyDown={onTabKeys}
              className="glass-panel flex gap-1 p-2 md:sticky md:top-24 md:flex-col"
            >
              {TABS.map((t) => (
                <button
                  key={t.id}
                  role="tab"
                  aria-selected={tab === t.id}
                  tabIndex={tab === t.id ? 0 : -1}
                  onClick={() => setTab(t.id)}
                  className={cn(
                    "flex flex-1 items-center justify-center gap-2.5 rounded-lg px-3 py-2.5 font-terminal text-sm transition-colors md:justify-start md:px-4",
                    tab === t.id
                      ? "border border-line bg-surface-container-high text-plasma"
                      : "text-muted hover:text-ion",
                  )}
                >
                  <Icon name={t.icon} className="h-4 w-4" />
                  {t.label}
                </button>
              ))}
            </div>
          </nav>

          <div className="stagger space-y-stack-lg md:col-span-9" role="tabpanel">
            {!hydrated ? null : tab === "profile" ? (
              <AccountTab />
            ) : tab === "preferences" ? (
              <PreferencesTab />
            ) : (
              <DataTab />
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="glass-panel p-6">
      <h2 className="mb-6 font-display text-headline-sm text-text">{title}</h2>
      {children}
    </section>
  );
}

function AccountTab() {
  const { user, isSignedIn, isLoaded } = useUser();
  const clerk = useClerk();
  const plan = usePlan();

  return (
    <div className="space-y-gutter">
      <Panel title="Account">
        {!isLoaded ? (
          <div className="h-24 animate-pulse rounded-xl bg-surface/60" />
        ) : isSignedIn && user ? (
          <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center">
            <img
              src={user.imageUrl}
              alt=""
              className="h-20 w-20 rounded-full border-2 border-plasma/50 object-cover shadow-[0_0_25px_rgba(255,154,31,0.35)]"
            />
            <div className="flex-1">
              <p className="font-display text-xl text-text">
                {user.fullName || user.username || "Signed in"}
              </p>
              <p className="text-body-sm text-muted">{user.primaryEmailAddress?.emailAddress}</p>
            </div>
            <button onClick={() => clerk.openUserProfile()} className="btn btn-ghost">
              Manage account
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-body-md text-text">You're not signed in.</p>
              <p className="mt-1 text-body-sm text-muted">
                Signing in fills in your email at checkout. Your vehicles and conversations stay in
                this browser either way; use Your data to move them.
              </p>
            </div>
            <SignInButton mode="modal">
              <button className="btn btn-primary">Sign in</button>
            </SignInButton>
          </div>
        )}
      </Panel>

      <Panel title="Plan">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-display text-xl text-plasma">{plan.name}</p>
            <p className="text-body-sm text-muted">
              {plan.dailyQuestions === null
                ? "Unlimited"
                : plan.dailyQuestions.toLocaleString() +
                  (plan.dailyQuestions >= 1000 ? " (fair use)" : "")}{" "}
              Sparky questions a day ·{" "}
              {plan.maxVehicles === null ? "unlimited" : `up to ${plan.maxVehicles}`} vehicles
            </p>
          </div>
          <Link to="/billing" className="btn btn-ghost">
            Plans &amp; billing <Icon name="arrow_forward" className="h-4 w-4" />
          </Link>
        </div>
      </Panel>
    </div>
  );
}

function PreferencesTab() {
  const prefs = usePreferences();

  const choose = (update: { market?: Market; distanceUnit?: DistanceUnit }) => {
    setPreferences(update);
    toast.success("Preference saved", { description: "Sparky uses it from your next question." });
  };

  return (
    <div className="space-y-gutter">
      <Panel title="Region">
        <p className="mb-4 text-body-sm text-muted">
          Sets the currency for repair estimates and which recall authority Sparky checks.
        </p>
        <div role="radiogroup" aria-label="Region" className="grid gap-3 sm:grid-cols-3">
          {(Object.keys(MARKETS) as Market[]).map((m) => (
            <button
              key={m}
              role="radio"
              aria-checked={prefs.market === m}
              onClick={() => choose({ market: m })}
              className={cn(
                "rounded-xl border p-4 text-left transition-colors",
                prefs.market === m
                  ? "border-plasma bg-plasma/10"
                  : "border-line bg-deep/60 hover:border-ion",
              )}
            >
              <div className="flex items-center justify-between">
                <span className="font-display text-text">{MARKETS[m].label}</span>
                {prefs.market === m ? (
                  <Icon name="check_circle" className="h-4 w-4 text-plasma" />
                ) : null}
              </div>
              <div className="mt-1 font-terminal text-xs text-muted">
                {MARKETS[m].currency} · recalls via {MARKETS[m].recalls}
              </div>
            </button>
          ))}
        </div>
      </Panel>

      <Panel title="Distance">
        <div
          role="radiogroup"
          aria-label="Distance unit"
          className="inline-grid grid-cols-2 gap-1 rounded-xl border border-line bg-void/60 p-1"
        >
          {(
            [
              ["mi", "Miles"],
              ["km", "Kilometres"],
            ] as const
          ).map(([unit, label]) => (
            <button
              key={unit}
              role="radio"
              aria-checked={prefs.distanceUnit === unit}
              onClick={() => choose({ distanceUnit: unit })}
              className={cn(
                "rounded-lg px-5 py-2 font-terminal text-sm transition-colors",
                prefs.distanceUnit === unit
                  ? "bg-plasma text-on-primary"
                  : "text-muted hover:text-text",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="mt-3 text-body-sm text-muted">
          Odometer readings are converted, nothing is lost by switching.
        </p>
      </Panel>
    </div>
  );
}

function DataTab() {
  const vehicles = useVehicles();
  const consultations = useConsultationCount();
  const fileRef = useRef<HTMLInputElement>(null);
  const [confirm, setConfirm] = useState<"conversations" | "everything" | null>(null);

  const download = () => {
    const url = URL.createObjectURL(exportBackup());
    const a = document.createElement("a");
    a.href = url;
    a.download = `autognosis-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const restore = async (file: File) => {
    try {
      const count = await importBackup(file);
      toast.success("Backup restored", { description: `${count} data sets imported.` });
    } catch (e) {
      toast.error("Couldn't import that file", {
        description: e instanceof Error ? e.message : undefined,
      });
    }
  };

  return (
    <div className="space-y-gutter">
      <Panel title="Where your data lives">
        <p className="text-body-md text-muted">
          Your vehicles, service logs and conversations are stored in this browser only. Sparky
          receives a vehicle's details, its recent service records and the current conversation when
          you ask a question, and keeps nothing afterwards.
        </p>
        <div className="mt-5 grid grid-cols-2 gap-3 font-terminal text-sm">
          <div className="rounded-lg border border-line bg-deep/60 p-3">
            <div className="text-2xl text-text">{vehicles.filter((v) => !v.demo).length}</div>
            <div className="text-xs text-muted">vehicles of your own</div>
          </div>
          <div className="rounded-lg border border-line bg-deep/60 p-3">
            <div className="text-2xl text-text">{consultations}</div>
            <div className="text-xs text-muted">questions asked</div>
          </div>
        </div>
      </Panel>

      <Panel title="Backup">
        <div className="flex flex-wrap gap-3">
          <button onClick={download} className="btn btn-primary">
            <Icon name="download" className="h-4 w-4" /> Export backup
          </button>
          <button onClick={() => fileRef.current?.click()} className="btn btn-ghost">
            <Icon name="upload" className="h-4 w-4" /> Import backup
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void restore(file);
              e.target.value = "";
            }}
          />
        </div>
        <p className="mt-3 text-body-sm text-muted">
          A JSON file with your vehicles, service records, conversations and preferences. Import it
          in another browser to pick up where you left off.
        </p>
      </Panel>

      <Panel title="Clear data">
        <div className="flex flex-wrap gap-3">
          <button onClick={() => setConfirm("conversations")} className="btn btn-ghost">
            Clear all conversations
          </button>
          <button onClick={() => setConfirm("everything")} className="btn btn-danger">
            <Icon name="delete" className="h-4 w-4" /> Reset everything
          </button>
        </div>
      </Panel>

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm === "everything" ? "Reset everything?" : "Clear all conversations?"}
        description={
          confirm === "everything"
            ? "Deletes every vehicle, service record, conversation, preference and receipt stored in this browser, and returns you to the Free plan. Export a backup first if you might want it back."
            : "Deletes your conversations with Sparky for every vehicle. Vehicles and service logs are kept."
        }
        confirmLabel={confirm === "everything" ? "Reset everything" : "Clear conversations"}
        onConfirm={() => {
          if (confirm === "everything") {
            resetEverything();
            toast.success("Everything reset");
          } else {
            clearConversations();
            toast.success("Conversations cleared");
          }
          setConfirm(null);
        }}
      />
    </div>
  );
}
