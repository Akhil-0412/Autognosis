import { createFileRoute, Link } from "@tanstack/react-router";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import { AppShell } from "@/components/AppShell";
import { CarScan } from "@/components/CarScan";
import { FailureNotice } from "@/components/FailureNotice";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Icon } from "@/components/Icon";
import { MarkFixedButton } from "@/components/MarkFixedButton";
import { MessageText } from "@/components/MessageText";
import { ServiceLog } from "@/components/ServiceLog";
import { HealthRing, SeverityBadge, StatusPill } from "@/components/Status";
import { TriagePanel } from "@/components/TriagePanel";
import { VehicleDialog } from "@/components/VehicleDialog";
import { formatCountdown, msUntilReset, questionsLeft, usePlan, useQuota } from "@/lib/plans";
import { formatDistance, usePreferences } from "@/lib/preferences";
import { hasActiveWarranty, useRecords } from "@/lib/service";
import { ask, dismissFailure, greeting, starterPrompts, useSparkyState } from "@/lib/sparky";
import { useHydrated, useNow } from "@/lib/store";
import { clearThread, latestTriage, useThread, type ChatMessage } from "@/lib/threads";
import { onTabKeys } from "@/lib/a11y";
import { cn } from "@/lib/utils";
import {
  assessVehicle,
  setActiveVehicleId,
  setDemoMode,
  timeAgo,
  useActiveVehicle,
  useVehicles,
  vehicleName,
  type Vehicle,
} from "@/lib/vehicles";

export const Route = createFileRoute("/ai-mechanic")({
  component: AiMechanicPage,
  head: () => ({
    meta: [
      { title: "Sparky AI Mechanic — Autognosis" },
      {
        name: "description",
        content:
          "Describe a symptom, warning light or fault code and get a diagnosis, urgency rating and repair cost for your vehicle.",
      },
    ],
  }),
});

function AiMechanicPage() {
  const hydrated = useHydrated();
  const vehicles = useVehicles();
  const active = useActiveVehicle();
  const [dialog, setDialog] = useState<"add" | "edit" | null>(null);

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl px-margin-mobile md:px-margin-desktop">
        {!hydrated ? null : !active ? (
          <NoVehicles onAdd={() => setDialog("add")} />
        ) : (
          <Workspace
            key={active.id}
            vehicle={active}
            vehicles={vehicles}
            onAdd={() => setDialog("add")}
            onEdit={() => setDialog("edit")}
          />
        )}
      </div>
      <VehicleDialog
        open={dialog !== null}
        onOpenChange={(open) => !open && setDialog(null)}
        vehicle={dialog === "edit" ? active : null}
      />
    </AppShell>
  );
}

function NoVehicles({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="glass-panel mx-auto mt-10 flex max-w-xl flex-col items-center p-10 text-center">
      <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-plasma/30 bg-plasma/10 text-plasma shadow-[0_0_30px_rgba(255,154,31,0.2)]">
        <Icon name="smart_toy" className="h-8 w-8" />
      </div>
      <h1 className="font-display text-headline-sm text-text">Which car are we looking at?</h1>
      <p className="mt-2 text-body-md text-muted">
        Sparky tailors every answer to the year, model, mileage and service history of your vehicle.
        Register one to start, or explore with the demo fleet.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button onClick={onAdd} className="btn btn-primary">
          <Icon name="add" className="h-4 w-4" /> Register a vehicle
        </button>
        <button onClick={() => setDemoMode(true)} className="btn btn-ghost">
          Load the demo fleet
        </button>
      </div>
    </div>
  );
}

function Workspace({
  vehicle,
  vehicles,
  onAdd,
  onEdit,
}: {
  vehicle: Vehicle;
  vehicles: Vehicle[];
  onAdd: () => void;
  onEdit: () => void;
}) {
  const prefs = usePreferences();
  const thread = useThread(vehicle.id);
  const records = useRecords(vehicle.id);
  const { pending, failed } = useSparkyState();
  const [panel, setPanel] = useState<"diagnosis" | "service">("diagnosis");
  const [confirmClear, setConfirmClear] = useState(false);
  // Below lg one view shows at a time. The chat stays laid out (only made
  // invisible) so its scroll position and draft survive a switch.
  const [onPanel, setOnPanel] = useState(false);
  const view = onPanel ? panel : "chat";
  const wide = useWide();
  const assessment = assessVehicle(vehicle);
  const latest = latestTriage(thread);

  return (
    <div className="flex h-[calc(100dvh-10rem)] min-h-[460px] flex-col gap-2 md:h-[calc(100dvh-7rem)]">
      <div
        role="group"
        aria-label="View"
        className="grid shrink-0 grid-cols-3 gap-1 rounded-[4px] border border-line bg-deep p-1 lg:hidden"
      >
        {(
          [
            ["chat", "Chat"],
            ["diagnosis", "Report"],
            ["service", "Service log"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            aria-pressed={view === id}
            onClick={() => {
              setOnPanel(id !== "chat");
              if (id !== "chat") setPanel(id);
            }}
            className={cn(
              "rounded-[3px] py-2 font-terminal text-xs tracking-wide uppercase transition-colors",
              view === id ? "bg-plasma text-on-primary" : "text-muted hover:text-text",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="relative min-h-0 flex-1 lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:grid-rows-[minmax(0,1fr)] lg:gap-gutter">
        {/* ── Conversation ─────────────────────────────────────────── */}
        <section
          aria-label="Conversation with Sparky"
          className={cn(
            "glass-panel absolute! inset-0 flex min-h-0 flex-col overflow-hidden bg-void/70 lg:static!",
            onPanel && "max-lg:invisible",
          )}
        >
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface-container-low/80 px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-plasma/15 text-plasma">
                <Icon name="directions_car" className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <label htmlFor="vehicle-switch" className="sr-only">
                  Vehicle
                </label>
                <div className="relative">
                  <select
                    id="vehicle-switch"
                    value={vehicle.id}
                    onChange={(e) => setActiveVehicleId(e.target.value)}
                    className="max-w-full cursor-pointer appearance-none truncate rounded-md bg-transparent py-0.5 pr-6 font-display text-lg font-semibold text-text hover:text-plasma focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma/60"
                  >
                    {vehicles.map((v) => (
                      <option key={v.id} value={v.id} className="bg-deep text-base">
                        {vehicleName(v)} · {v.plate}
                      </option>
                    ))}
                  </select>
                  <Icon
                    name="expand"
                    className="pointer-events-none absolute top-1/2 right-0 h-4 w-4 -translate-y-1/2 text-muted"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-x-2 font-terminal text-[11px] text-muted">
                  <span className="rounded-sm bg-yellow-400 px-1.5 font-bold text-black">
                    {vehicle.plate}
                  </span>
                  <span>{formatDistance(vehicle.mileage, prefs.distanceUnit)}</span>
                  <span>· {records.length} service records</span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <IconButton
                icon="new_chat"
                label="New conversation"
                onClick={() => setConfirmClear(true)}
                disabled={thread.length === 0}
              />
              <IconButton icon="edit" label="Edit vehicle" onClick={onEdit} />
              <IconButton icon="add" label="Add vehicle" onClick={onAdd} />
            </div>
          </header>

          <Conversation
            vehicle={vehicle}
            thread={thread}
            recordCount={records.length}
            hasWarranty={hasActiveWarranty(records)}
          />

          <Composer
            vehicle={vehicle}
            suggestions={lastSuggestions(thread)}
            busy={Boolean(pending[vehicle.id])}
            failed={Boolean(failed[vehicle.id])}
          />
        </section>

        {/* ── Diagnosis and service history ────────────────────────── */}
        <aside
          className={cn(
            "glass-panel absolute! inset-0 flex min-h-0 flex-col overflow-hidden bg-deep/90 lg:static!",
            !onPanel && "max-lg:invisible",
          )}
        >
          <div
            role="tablist"
            aria-label="Vehicle panels"
            onKeyDown={onTabKeys}
            className="grid grid-cols-2 border-b border-line max-lg:hidden"
          >
            {(
              [
                ["diagnosis", "Diagnosis", "troubleshoot"],
                ["service", `Service log (${records.length})`, "history"],
              ] as const
            ).map(([id, label, icon]) => (
              <button
                key={id}
                role="tab"
                aria-selected={panel === id}
                tabIndex={panel === id ? 0 : -1}
                onClick={() => setPanel(id)}
                className={cn(
                  "flex items-center justify-center gap-2 py-3 font-terminal text-xs tracking-wide uppercase transition-colors",
                  panel === id
                    ? "border-b-2 border-plasma text-plasma"
                    : "border-b-2 border-transparent text-muted hover:text-text",
                )}
              >
                <Icon name={icon} className="h-4 w-4" />
                {label}
              </button>
            ))}
          </div>
          <div
            className="flex-1 overflow-y-auto p-4 focus-visible:-outline-offset-2 lg:p-5"
            {...(wide
              ? {
                  role: "tabpanel",
                  "aria-label": panel === "service" ? "Service log" : "Diagnosis",
                }
              : {})}
            tabIndex={0}
          >
            {panel === "service" ? (
              <ServiceLog vehicle={vehicle} />
            ) : (
              <div className="space-y-5">
                <VehicleStatus vehicle={vehicle} assessment={assessment} />
                {latest ? (
                  <TriagePanel triage={latest.triage} at={latest.at} market={prefs.market} />
                ) : (
                  <AwaitingSymptom />
                )}
              </div>
            )}
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={confirmClear}
        onOpenChange={setConfirmClear}
        title="Start a new conversation?"
        description={`This clears the conversation about your ${vehicleName(vehicle)}. Its service log and latest diagnosis are kept.`}
        confirmLabel="Clear conversation"
        onConfirm={() => {
          clearThread(vehicle.id);
          dismissFailure(vehicle.id);
        }}
      />
    </div>
  );
}

/** True from the lg breakpoint, where the report's own tabs are on screen. */
function useWide() {
  return useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia("(min-width: 1024px)");
      query.addEventListener("change", notify);
      return () => query.removeEventListener("change", notify);
    },
    () => window.matchMedia("(min-width: 1024px)").matches,
    () => true,
  );
}

function IconButton({
  icon,
  label,
  onClick,
  disabled,
}: {
  icon: string;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="rounded-lg p-2 text-muted transition-colors hover:bg-surface-container hover:text-ion disabled:pointer-events-none disabled:opacity-35"
    >
      <Icon name={icon} className="h-[18px] w-[18px]" />
    </button>
  );
}

function lastSuggestions(thread: ChatMessage[]): string[] {
  const last = thread[thread.length - 1];
  return last?.role === "assistant" ? (last.suggestions ?? []) : [];
}

function VehicleStatus({
  vehicle,
  assessment,
}: {
  vehicle: Vehicle;
  assessment: ReturnType<typeof assessVehicle>;
}) {
  const open = vehicle.lastDiagnosis;
  return (
    <div className="rounded-xl border border-line bg-surface/50 p-4">
      <div className="flex items-center gap-4">
        <HealthRing value={assessment.health} status={assessment.status} size={60} />
        <div className="min-w-0 flex-1">
          <div className="font-terminal text-[11px] tracking-widest text-muted uppercase">
            Vehicle health
          </div>
          <StatusPill status={assessment.status} label={assessment.label} className="mt-1.5" />
        </div>
      </div>
      {open || vehicle.notes ? (
        <div className="mt-3 border-t border-line/70 pt-3">
          <div className="flex items-center justify-between gap-2 font-terminal text-[11px] text-muted">
            <span className="tracking-widest uppercase">{open ? "Open problem" : "Reported"}</span>
            {open ? <span>{timeAgo(open.at)}</span> : null}
          </div>
          <p className="mt-1.5 text-sm text-text/90">{open ? open.summary : vehicle.notes}</p>
          <div className="mt-2.5 flex items-center justify-between gap-2">
            {open ? <SeverityBadge severity={open.severity} /> : <span />}
            <MarkFixedButton vehicle={vehicle} />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function AwaitingSymptom() {
  return (
    <>
      <CarScan systems={[]} severity="ok" />
      <div className="rounded-xl border border-dashed border-ion/30 bg-ion/5 p-5 text-center">
        <Icon name="troubleshoot" className="mx-auto mb-2 h-7 w-7 text-ion" />
        <p className="font-terminal text-xs tracking-widest text-ion uppercase">
          Awaiting a symptom
        </p>
        <p className="mt-2 text-xs leading-relaxed text-muted">
          Describe what the car is doing. Sparky's assessment appears here: how urgent it is,
          whether it's safe to drive, the likely causes and what the repair should cost.
        </p>
      </div>
    </>
  );
}

// ── Messages ────────────────────────────────────────────────────────────────

function Conversation({
  vehicle,
  thread,
  recordCount,
  hasWarranty,
}: {
  vehicle: Vehicle;
  thread: ChatMessage[];
  recordCount: number;
  hasWarranty: boolean;
}) {
  const { pending, failed } = useSparkyState();
  const waiting = pending[vehicle.id];
  const failure = failed[vehicle.id];
  const scrollerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  // Follow the conversation while the reader is at the end of it, and leave
  // them alone once they scroll up to reread something.
  const pinned = useRef(true);

  useEffect(() => {
    const scroller = scrollerRef.current;
    const content = contentRef.current;
    if (!scroller || !content) return;
    const toBottom = () => {
      if (pinned.current) scroller.scrollTop = scroller.scrollHeight;
    };
    // Only the reader scrolling up unpins. A smooth programmatic scroll passes
    // through positions short of the end, and must not count as leaving it.
    let lastTop = scroller.scrollTop;
    const onScroll = () => {
      const top = scroller.scrollTop;
      if (top < lastTop - 2) pinned.current = false;
      if (scroller.scrollHeight - top - scroller.clientHeight < 48) pinned.current = true;
      lastTop = top;
    };
    // Late reflows (web fonts, the composer growing) change either box.
    const observer = new ResizeObserver(toBottom);
    observer.observe(scroller);
    observer.observe(content);
    scroller.addEventListener("scroll", onScroll, { passive: true });
    toBottom();
    return () => {
      observer.disconnect();
      scroller.removeEventListener("scroll", onScroll);
    };
  }, []);

  // A new message, the thinking indicator or an error always brings the end
  // into view. Scroll the conversation itself, never the page. Skipped on
  // mount: a smooth scroll aimed at the first layout would land short once
  // late reflows have moved the end, undoing the observer's jump.
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    pinned.current = true;
    const scroller = scrollerRef.current;
    scroller?.scrollTo({ top: scroller.scrollHeight, behavior: "smooth" });
  }, [thread.length, waiting, failure]);

  return (
    <div
      ref={scrollerRef}
      className="flex-1 overflow-y-auto px-4 py-5 md:px-6"
      aria-live="polite"
      aria-relevant="additions"
    >
      <div ref={contentRef} className="space-y-5">
        <SparkyBubble>
          <MessageText text={greeting(vehicle, recordCount)} />
          {thread.length === 0 ? (
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {starterPrompts(vehicle, recordCount, hasWarranty).map((p) => (
                <button
                  key={p.label}
                  onClick={() => void ask(vehicle, p.prompt)}
                  disabled={Boolean(waiting)}
                  className="group flex items-center justify-between gap-2 rounded-lg border border-line bg-surface/60 px-3 py-2.5 text-left text-sm text-text/90 transition-colors hover:border-ion hover:text-ion disabled:opacity-70"
                >
                  {p.label}
                  <Icon
                    name="arrow_forward"
                    className="h-4 w-4 shrink-0 text-muted group-hover:text-ion"
                  />
                </button>
              ))}
            </div>
          ) : null}
        </SparkyBubble>

        {thread.map((m) =>
          m.role === "user" ? (
            <UserBubble key={m.id} message={m} />
          ) : (
            <AnswerBubble key={m.id} message={m} />
          ),
        )}

        {waiting ? <Thinking since={waiting.startedAt} /> : null}

        {failure && !waiting ? (
          <FailureNotice
            failure={failure}
            onRetry={() => void ask(vehicle, failure.question, { retry: true })}
            onDismiss={() => dismissFailure(vehicle.id)}
          />
        ) : null}
      </div>
    </div>
  );
}

function SparkyBubble({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-3 animate-in fade-in-0 slide-in-from-bottom-2 duration-300">
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-ion/40 bg-ion/10 text-ion">
        <Icon name="smart_toy" className="h-4 w-4" />
      </div>
      <div className="min-w-0 max-w-[92%] flex-1 md:max-w-[85%]">
        <div className="mb-1.5 font-terminal text-[10px] tracking-widest text-ion uppercase">
          Sparky
        </div>
        {children}
      </div>
    </div>
  );
}

function AnswerBubble({ message }: { message: ChatMessage }) {
  return (
    <SparkyBubble>
      {message.triage ? (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <SeverityBadge severity={message.triage.severity} />
          <span className="text-xs text-muted">{message.triage.summary}</span>
        </div>
      ) : null}
      <MessageText text={message.text} />
      {message.sources && message.sources.length > 0 ? (
        <div className="mt-3 border-t border-line/60 pt-2.5">
          <div className="mb-1.5 font-terminal text-[10px] tracking-widest text-muted uppercase">
            Sources checked
          </div>
          <ul className="space-y-1">
            {message.sources.map((s) => (
              <li key={s.url}>
                <a
                  href={s.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-6 max-w-full items-center gap-1.5 text-xs text-ion/90 hover:text-ion hover:underline"
                >
                  <Icon name="open_in_new" className="h-3 w-3 shrink-0" />
                  <span className="truncate">{s.title}</span>
                  <span className="shrink-0 text-muted">{hostOf(s.url)}</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="mt-1.5 font-terminal text-[10px] text-muted/70">
        {new Date(message.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
      </div>
    </SparkyBubble>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function UserBubble({ message }: { message: ChatMessage }) {
  return (
    <div className="flex justify-end animate-in fade-in-0 slide-in-from-bottom-2 duration-300">
      <div className="max-w-[85%] rounded-2xl rounded-br-sm border border-plasma/40 bg-plasma/10 px-4 py-2.5">
        <p className="text-[15px] whitespace-pre-wrap text-text">{message.text}</p>
        <div className="mt-1 text-right font-terminal text-[10px] text-plasma/60">
          {new Date(message.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
        </div>
      </div>
    </div>
  );
}

function Thinking({ since }: { since: number }) {
  const now = useNow(1000);
  const seconds = Math.max(0, Math.round((now - since) / 1000));
  return (
    <SparkyBubble>
      <div className="flex items-center gap-3 font-terminal text-xs text-ion/80">
        <span className="flex gap-1" aria-hidden="true">
          <span className="thinking-dot" />
          <span className="thinking-dot" />
          <span className="thinking-dot" />
        </span>
        <span>{seconds < 6 ? "Working through it" : "Checking recalls and repair data"}</span>
        <span className="text-muted">{seconds}s</span>
      </div>
    </SparkyBubble>
  );
}

// ── Composer ────────────────────────────────────────────────────────────────

function Composer({
  vehicle,
  suggestions,
  busy,
  failed,
}: {
  vehicle: Vehicle;
  suggestions: string[];
  busy: boolean;
  failed: boolean;
}) {
  const [draft, setDraft] = useState("");
  const plan = usePlan();
  const quota = useQuota();
  const now = useNow(1000);
  const left = questionsLeft(quota);
  const outOfQuestions = left === 0;
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const send = (text: string) => {
    const value = text.trim();
    if (!value || busy || outOfQuestions) return;
    setDraft("");
    void ask(vehicle, value);
  };

  // Grow with the text, up to about six lines.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [draft]);

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send(draft);
    }
  };

  return (
    <div className="border-t border-line bg-deep/80 px-4 pt-3 pb-3 backdrop-blur-md">
      {suggestions.length > 0 && !failed ? (
        <div className="no-scrollbar -mx-1 mb-2.5 flex gap-2 overflow-x-auto px-1">
          {suggestions.map((s) => (
            <button
              key={s}
              onClick={() => send(s)}
              disabled={busy || outOfQuestions}
              className="shrink-0 rounded-full border border-line bg-surface/60 px-3 py-1.5 text-xs whitespace-nowrap text-muted transition-colors hover:border-ion hover:text-ion disabled:opacity-50"
            >
              {s}
            </button>
          ))}
        </div>
      ) : null}

      <div className="flex items-end gap-2 rounded-xl border border-line bg-void/90 p-1.5 pl-3 transition-[border-color,box-shadow] focus-within:border-plasma focus-within:shadow-[0_0_15px_rgba(255,154,31,0.2)]">
        <label htmlFor="sparky-input" className="sr-only">
          Ask Sparky
        </label>
        <textarea
          id="sparky-input"
          ref={textareaRef}
          rows={1}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          maxLength={2000}
          disabled={outOfQuestions}
          placeholder={
            outOfQuestions
              ? "You've used today's questions"
              : `Describe a symptom or fault code for your ${vehicle.make}…`
          }
          className="max-h-40 min-h-[40px] flex-1 resize-none bg-transparent py-2 text-[15px] text-text placeholder:text-muted/60 focus:outline-none disabled:cursor-not-allowed"
        />
        <button
          onClick={() => send(draft)}
          disabled={busy || outOfQuestions || !draft.trim()}
          aria-label="Send"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-plasma text-on-primary shadow-[0_0_15px_rgba(255,154,31,0.4)] transition-shadow hover:shadow-[0_0_25px_rgba(255,154,31,0.7)] disabled:bg-surface-container-high disabled:text-muted disabled:shadow-none"
        >
          <Icon name={busy ? "sync" : "send"} className={cn("h-5 w-5", busy && "animate-spin")} />
        </button>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-terminal text-[11px] text-muted">
        <span>
          {left === null ? (
            <>Unlimited questions on {plan.name}</>
          ) : (
            <>
              <span className={cn(left <= 3 ? "text-hazard" : "text-text")}>{left}</span> of{" "}
              {quota.limit} questions left today · resets in{" "}
              {formatCountdown(
                quota.resetsAt ? Math.max(0, quota.resetsAt - now) : msUntilReset(now),
              )}
              {outOfQuestions ? (
                <>
                  {" "}
                  ·{" "}
                  <Link to="/billing" className="text-plasma hover:underline">
                    Upgrade
                  </Link>
                </>
              ) : null}
            </>
          )}
        </span>
        <span className="hidden sm:inline">Enter to send · Shift+Enter for a new line</span>
      </div>
    </div>
  );
}
