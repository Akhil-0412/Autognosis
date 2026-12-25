import { useUser } from "@clerk/clerk-react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/AppShell";
import { Icon } from "@/components/Icon";
import { ApiError, api, errorMessage, type PaidPlanId } from "@/lib/api";
import { UsageGauge } from "@/components/UsageGauge";
import {
  claimSession,
  formatCountdown,
  msUntilReset,
  PLAN_ORDER,
  PLANS,
  refreshEntitlement,
  refreshUsage,
  useBillingHistory,
  usePlan,
  useQuota,
  type Plan,
} from "@/lib/plans";
import { useHydrated } from "@/lib/store";
import { cn } from "@/lib/utils";
import { useVehicles } from "@/lib/vehicles";

interface BillingSearch {
  session_id?: string;
  checkout?: string;
}

export const Route = createFileRoute("/billing")({
  component: BillingPage,
  validateSearch: (search: Record<string, unknown>): BillingSearch => {
    const out: BillingSearch = {};
    if (typeof search["session_id"] === "string") out.session_id = search["session_id"];
    if (typeof search["checkout"] === "string") out.checkout = search["checkout"];
    return out;
  },
  head: () => ({
    meta: [
      { title: "Plans & Billing — Autognosis" },
      {
        name: "description",
        content: "Compare Autognosis plans, track today's usage and see your receipts.",
      },
    ],
  }),
});

function BillingPage() {
  const hydrated = useHydrated();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/billing" });
  const plan = usePlan();
  const { user } = useUser();
  const [redirecting, setRedirecting] = useState<PaidPlanId | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [retryId, setRetryId] = useState<string | null>(null);
  const handled = useRef<string | null>(null);

  const config = useQuery({
    queryKey: ["billing-config"],
    queryFn: api.billingConfig,
    retry: false,
    staleTime: 60_000,
  });
  const billingMode = config.data?.mode ?? null;

  // Fresh plan and quota from the server whenever the page opens.
  useEffect(() => {
    void refreshEntitlement(true);
    void refreshUsage();
  }, []);

  // Trade the paid Stripe session for a token. The session_id stays in the URL
  // until this succeeds or fails for good (a 4xx), so a transient error can be
  // retried, by reload or with the button below.
  const claim = (sessionId: string) => {
    setConfirming(true);
    setRetryId(null);
    claimSession(sessionId)
      .then((claimed) => {
        if (claimed.id === "free") throw new Error("not paid");
        toast.success(`You're on ${claimed.name}`, {
          description: "Thanks! Your receipt is below.",
        });
        void refreshUsage();
        void navigate({ search: {}, replace: true });
      })
      .catch((e) => {
        const transient = e instanceof ApiError && e.retryable;
        if (transient) setRetryId(sessionId);
        else void navigate({ search: {}, replace: true });
        toast.error(
          transient ? "Couldn't confirm your payment yet" : "That payment hasn't completed",
          {
            description:
              e instanceof Error && e.message === "not paid"
                ? "Your plan is unchanged. If you were charged, the receipt from Stripe has the details."
                : errorMessage(e),
          },
        );
      })
      .finally(() => setConfirming(false));
  };

  // Back from Stripe: confirm the session server side before switching plans.
  useEffect(() => {
    const sessionId = search.session_id;
    if (sessionId && handled.current !== sessionId) {
      handled.current = sessionId;
      claim(sessionId);
    } else if (search.checkout === "cancelled" && handled.current !== "cancelled") {
      handled.current = "cancelled";
      toast("Checkout cancelled", { description: "Nothing was charged." });
      void navigate({ search: {}, replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.session_id, search.checkout, navigate]);

  const upgrade = async (planId: PaidPlanId) => {
    setRedirecting(planId);
    try {
      const { url } = await api.startCheckout(
        planId,
        user?.primaryEmailAddress?.emailAddress ?? null,
      );
      window.location.assign(url);
    } catch (e) {
      toast.error("Couldn't start checkout", { description: errorMessage(e) });
      setRedirecting(null);
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl space-y-stack-lg px-margin-mobile md:px-margin-desktop">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-headline-md text-text md:text-headline-lg">
              Plans &amp; billing
            </h1>
            <p className="mt-2 text-body-md text-muted">
              Every plan gets the same Sparky. Paid plans raise the daily question and vehicle
              limits.
            </p>
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-line bg-surface/60 px-3.5 py-2 font-terminal text-xs text-muted">
            <Icon name="shield" className="h-4 w-4 text-ion" />
            Card payments handled by Stripe. Autognosis never sees your card.
          </div>
        </header>

        {billingMode === "test" ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-hazard/40 bg-hazard/10 p-3.5 text-sm text-hazard">
            <Icon name="info" className="mt-0.5 h-4 w-4" />
            <span>
              Stripe is in test mode, so nothing is really charged. Pay with Stripe's test card{" "}
              <span className="font-terminal">4242 4242 4242 4242</span>, any future date and any
              CVC.
            </span>
          </div>
        ) : null}

        {confirming ? (
          <div className="flex items-center gap-2 rounded-xl border border-plasma/40 bg-plasma/10 p-3.5 text-sm text-plasma">
            <Icon name="sync" className="h-4 w-4 animate-spin" /> Confirming your payment with
            Stripe…
          </div>
        ) : null}

        {retryId && !confirming ? (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-hazard/40 bg-hazard/10 p-3.5 text-sm text-hazard">
            <span>Your payment went through but we couldn't activate the plan yet.</span>
            <button type="button" className="btn btn-ghost" onClick={() => claim(retryId)}>
              Retry activation
            </button>
          </div>
        ) : null}

        <div className="stagger grid grid-cols-1 gap-gutter md:grid-cols-2 xl:grid-cols-4">
          {PLAN_ORDER.map((id) => (
            <PlanCard
              key={id}
              plan={PLANS[id]}
              current={hydrated && plan.id === id}
              currentPrice={plan.price}
              busy={redirecting === id}
              disabled={
                redirecting !== null || confirming || (config.isFetched && billingMode === null)
              }
              onUpgrade={id === "free" ? null : () => void upgrade(id)}
            />
          ))}
        </div>
        {config.isFetched && billingMode === null ? (
          <p className="-mt-4 text-sm text-muted">
            {config.isError
              ? "The billing server can't be reached right now, so upgrades are unavailable."
              : "Billing isn't configured on this server, so upgrades are unavailable."}
          </p>
        ) : null}

        {hydrated ? <UsagePanel plan={plan} /> : <div className="skeleton h-64 rounded" />}
        {hydrated ? <History /> : null}
      </div>
    </AppShell>
  );
}

function PlanCard({
  plan,
  current,
  currentPrice,
  busy,
  disabled,
  onUpgrade,
}: {
  plan: Plan;
  current: boolean;
  currentPrice: number;
  busy: boolean;
  disabled: boolean;
  onUpgrade: (() => void) | null;
}) {
  const featured = plan.id === "pro";
  const isDowngrade = plan.price < currentPrice;
  return (
    <div
      className={cn(
        "glass-panel relative flex flex-col p-6 transition-colors duration-300",
        current
          ? "border-plasma shadow-[0_0_25px_rgba(255,154,31,0.25)]"
          : featured
            ? "border-plasma/50"
            : "hover:border-line hover:bg-surface/40",
      )}
    >
      {featured && !current ? (
        <div className="absolute -top-3 right-5 rounded-full border border-plasma bg-plasma px-3 py-0.5 font-terminal text-[11px] font-semibold text-on-primary shadow-[0_0_12px_rgba(255,154,31,0.5)]">
          Most popular
        </div>
      ) : null}
      {current ? (
        <div className="absolute -top-3 right-5 rounded-full border border-safe/60 bg-void px-3 py-0.5 font-terminal text-[11px] font-semibold text-safe">
          Your plan
        </div>
      ) : null}

      <h2 className={cn("font-display text-headline-sm", featured ? "text-plasma" : "text-text")}>
        {plan.name}
      </h2>
      <div className="mt-3 mb-6 flex items-baseline">
        <span className="font-display text-headline-md font-bold text-text">${plan.price}</span>
        <span className="ml-1 text-body-sm text-muted">/month</span>
      </div>
      <ul className="mb-8 flex-1 space-y-3">
        {plan.features.map((f) => (
          <li key={f} className="flex items-start gap-2 text-body-sm text-text">
            <Icon name="check" className="mt-0.5 h-4 w-4 text-ion" /> {f}
          </li>
        ))}
      </ul>

      {current ? (
        <div className="btn w-full cursor-default border border-safe/40 bg-safe/10 text-safe">
          <Icon name="check_circle" className="h-4 w-4" /> Current plan
        </div>
      ) : !onUpgrade ? (
        <div className="btn w-full cursor-default border border-line text-muted">Included free</div>
      ) : isDowngrade ? (
        <div className="btn w-full cursor-default border border-line text-muted">
          Below your plan
        </div>
      ) : (
        <button
          onClick={onUpgrade}
          disabled={disabled}
          className={cn("btn w-full", featured ? "btn-primary" : "btn-ghost")}
        >
          {busy ? (
            <Icon name="sync" className="h-4 w-4 animate-spin" />
          ) : (
            <Icon name="credit_card" className="h-4 w-4" />
          )}
          {busy ? "Opening Stripe" : `Upgrade to ${plan.name}`}
        </button>
      )}
    </div>
  );
}

function Meter({
  label,
  value,
  max,
  tone,
}: {
  label: string;
  value: number;
  max: number | null;
  tone: string;
}) {
  const pct = max === null ? 6 : Math.min(100, (value / Math.max(1, max)) * 100);
  return (
    <div className="space-y-2">
      <div className="flex justify-between font-terminal text-sm">
        <span className="text-text">{label}</span>
        <span className="text-muted">
          <span className="text-text">{value.toLocaleString()}</span> /{" "}
          {max === null ? "unlimited" : max.toLocaleString()}
        </span>
      </div>
      <div
        className="h-2 w-full overflow-hidden rounded-full border border-line bg-deep"
        role="progressbar"
        aria-label={label}
        aria-valuenow={value}
        aria-valuemin={0}
        {...(max !== null ? { "aria-valuemax": max } : {})}
      >
        <div
          className={cn("h-full rounded-full transition-[width] duration-500", tone)}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function UsagePanel({ plan }: { plan: Plan }) {
  const quota = useQuota();
  const vehicles = useVehicles();
  const own = vehicles.filter((v) => !v.demo).length;
  const hot = quota.limit !== null && quota.limit - quota.used <= 3;

  return (
    <section className="glass-panel p-6">
      <h2 className="mb-6 flex items-center gap-2 font-display text-headline-sm text-text">
        <Icon name="troubleshoot" className="h-6 w-6 text-plasma" /> Today's usage
      </h2>
      <div className="grid grid-cols-1 items-center gap-8 md:grid-cols-[minmax(0,260px)_1fr]">
        <UsageGauge />
        <div className="space-y-6">
          <Meter label="Your vehicles" value={own} max={plan.maxVehicles} tone="bg-safe" />
          <p className="font-terminal text-xs text-muted">
            {quota.limit === null
              ? `${plan.name} has no daily question limit.`
              : hot
                ? "Nearly out of questions for today. Paid plans raise the limit."
                : "Quota resets every day at 00:00 UTC."}
          </p>
        </div>
      </div>
    </section>
  );
}

function History() {
  const history = useBillingHistory();
  return (
    <section className="glass-panel overflow-hidden">
      <div className="border-b border-line p-6">
        <h2 className="font-display text-headline-sm text-text">Receipts</h2>
      </div>
      {history.length === 0 ? (
        <div className="flex flex-col items-center gap-2 p-10 text-center">
          <Icon name="receipt" className="h-8 w-8 text-muted" />
          <p className="text-sm text-muted">
            No payments yet. Receipts from Stripe appear here after you upgrade.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-line bg-surface-container-low font-terminal text-xs tracking-wide text-muted uppercase">
                <th className="p-4 font-medium">Date</th>
                <th className="p-4 font-medium">Plan</th>
                <th className="p-4 font-medium">Amount</th>
                <th className="p-4 font-medium">Status</th>
                <th className="p-4 text-right font-medium">Invoice</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line font-terminal text-sm">
              {history.map((entry) => (
                <tr key={entry.sessionId} className="transition-colors hover:bg-surface/50">
                  <td className="p-4 text-text">{entry.date}</td>
                  <td className="p-4 text-text">{PLANS[entry.planId].name}, monthly</td>
                  <td className="p-4 font-bold text-text">
                    {new Intl.NumberFormat(undefined, {
                      style: "currency",
                      currency: entry.currency,
                    }).format(entry.amount / 100)}
                  </td>
                  <td className="p-4">
                    <span className="inline-flex items-center gap-1.5 rounded border border-safe/30 bg-safe/10 px-2 py-0.5 text-xs text-safe">
                      <span className="h-1.5 w-1.5 rounded-full bg-safe" /> Paid
                    </span>
                  </td>
                  <td className="p-4 text-right">
                    {entry.invoiceUrl || entry.invoicePdf ? (
                      <span className="inline-flex gap-3">
                        {entry.invoiceUrl ? (
                          <a
                            href={entry.invoiceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-ion hover:text-plasma"
                          >
                            View
                          </a>
                        ) : null}
                        {entry.invoicePdf ? (
                          <a
                            href={entry.invoicePdf}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-8 items-center gap-1 text-ion hover:text-plasma"
                          >
                            <Icon name="download" className="h-4 w-4" /> PDF
                          </a>
                        ) : null}
                      </span>
                    ) : (
                      <span className="text-muted">Emailed by Stripe</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
