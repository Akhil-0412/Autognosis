import { createFileRoute, Link } from "@tanstack/react-router";

import { Logo } from "@/components/AppShell";
import { Icon } from "@/components/Icon";
import { TriagePanel } from "@/components/TriagePanel";
import type { Triage } from "@/lib/api";
import { setDemoMode } from "@/lib/vehicles";

export const Route = createFileRoute("/")({
  component: LandingPage,
  head: () => ({
    meta: [
      { title: "Autognosis — Your AI Mechanic, Always Under the Hood" },
      {
        name: "description",
        content:
          "Describe a symptom or a fault code. Sparky tells you the likely cause, how urgent it is and what the repair should cost, using your car's own service history.",
      },
    ],
  }),
});

// A real assessment from the demo BMW, shown with the same component the app uses.
const EXAMPLE: Triage = {
  severity: "stop",
  summary: "Cylinder 3 misfire, likely the ignition coil",
  safe_to_drive: "no",
  likely_causes: [
    { name: "Ignition coil, cylinder 3", likelihood: "high" },
    { name: "Spark plug (still under warranty)", likelihood: "medium" },
    { name: "Fuel injector", likelihood: "low" },
  ],
  systems: ["Ignition", "Fuel"],
  fault_codes: ["P0303"],
  cost_low: 150,
  cost_high: 250,
  next_steps: [
    "Swap coils 3 and 2 to confirm",
    "Claim the plug under warranty if faulty",
    "Avoid driving until fixed",
  ],
};

const STEPS = [
  {
    icon: "directions_car",
    title: "Register your vehicle",
    body: "Year, model and mileage. Import garage receipts and Sparky reads the work, parts and warranties off them.",
  },
  {
    icon: "smart_toy",
    title: "Describe what it's doing",
    body: "A noise, a warning light, a smell, or the fault code from any OBD2 reader. Plain words are fine.",
  },
  {
    icon: "troubleshoot",
    title: "Get a straight answer",
    body: "The likely cause, how to confirm it, whether it's safe to drive and what an independent garage should charge.",
  },
] as const;

const FEATURES = [
  {
    icon: "shield_alert",
    tone: "text-critical border-critical/30 bg-critical/10",
    title: "Triage, not just chat",
    body: "Every diagnosis comes with an urgency rating, a safe-to-drive call, ranked causes and a cost range.",
  },
  {
    icon: "history",
    tone: "text-ion border-ion/30 bg-ion/10",
    title: "Knows your service history",
    body: "Sparky checks what's been replaced and what's still under warranty before it suggests paying for anything.",
  },
  {
    icon: "public",
    tone: "text-plasma border-plasma/30 bg-plasma/10",
    title: "Checks recalls and bulletins",
    body: "When it matters, Sparky searches recall notices and service bulletins for your exact model and cites them.",
  },
  {
    icon: "speed",
    tone: "text-safe border-safe/30 bg-safe/10",
    title: "Your whole fleet at a glance",
    body: "Health scores that update with each diagnosis, and alerts for every vehicle that needs attention.",
  },
] as const;

function LandingPage() {
  return (
    <div className="min-h-screen bg-void">
      <a
        href="#top"
        className="sr-only z-[60] rounded bg-plasma px-4 py-2 text-on-primary focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <header className="fixed top-0 z-50 flex h-16 w-full items-center justify-between border-b border-line bg-glass px-margin-mobile md:px-margin-desktop">
        <Logo />
        <nav className="hidden items-center gap-6 md:flex" aria-label="Main">
          <a
            href="#how"
            className="font-terminal text-label-md text-muted transition-colors hover:text-ion"
          >
            How it works
          </a>
          <Link
            to="/billing"
            className="font-terminal text-label-md text-muted transition-colors hover:text-ion"
          >
            Pricing
          </Link>
        </nav>
        <Link to="/ai-mechanic" className="btn btn-primary">
          Open Sparky
        </Link>
      </header>

      <main id="top">
        <section className="relative overflow-hidden pt-28 pb-20 md:pt-36 md:pb-28">
          <div className="bg-hero-glow absolute inset-0 opacity-60" />
          <div className="bg-grid absolute inset-0 opacity-30 [mask-image:radial-gradient(ellipse_at_center,black_40%,transparent_75%)]" />
          <div className="relative container mx-auto grid items-center gap-14 lg:items-start px-margin-mobile md:px-margin-desktop lg:grid-cols-[1.1fr_0.9fr]">
            <div className="stagger">
              <div className="mb-6 inline-flex items-center gap-2 rounded-sm border border-plasma/50 bg-plasma/10 px-3 py-1.5">
                <Icon name="smart_toy" className="h-4 w-4 text-plasma" aria-hidden />
                <span className="font-terminal text-label-sm tracking-widest text-plasma uppercase">
                  AI mechanic for your car
                </span>
              </div>
              <h1 className="font-display text-[48px] leading-[0.95] font-bold md:text-[88px]">
                Your AI mechanic, <br className="hidden sm:block" />
                <span className="text-gradient">always under the hood.</span>
              </h1>
              <p className="mt-6 max-w-xl text-body-lg text-muted">
                Describe a symptom or read a fault code off any OBD2 reader. Sparky tells you the
                likely cause, how urgent it is and what the repair should cost, using your car's own
                service history.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Link to="/ai-mechanic" className="btn btn-primary px-7 py-3 text-sm">
                  <Icon name="bolt" className="h-4 w-4" /> Start a diagnosis
                </Link>
                <Link
                  to="/fleet"
                  onClick={() => setDemoMode(true)}
                  className="btn btn-ghost px-7 py-3 text-sm"
                >
                  Explore the demo fleet
                </Link>
              </div>
              <p className="mt-4 font-terminal text-xs text-muted">
                Free to start · 15 questions a day · No card needed
              </p>
            </div>

            <div className="relative [animation:rise_600ms_220ms_cubic-bezier(0.22,0.61,0.36,1)_both]">
              <div
                className="hazard-stripe absolute -top-2 right-6 left-6 h-2 opacity-80"
                aria-hidden
              />
              <div className="glass-panel relative p-5 shadow-[0_20px_60px_rgba(0,0,0,0.5)]">
                <div className="mb-4 flex items-center justify-between border-b border-line pb-3">
                  <div>
                    <div className="font-display text-text">2021 BMW 330i</div>
                    <div className="font-terminal text-[11px] text-muted">
                      "Engine light flashing, P0303, shudders"
                    </div>
                  </div>
                  <span className="rounded border border-line px-2 py-0.5 font-terminal text-[10px] text-muted uppercase">
                    Example
                  </span>
                </div>
                <TriagePanel triage={EXAMPLE} at={Date.now() - 4 * 60_000} market="uk" />
              </div>
            </div>
          </div>
        </section>

        <section id="how" className="relative border-t border-line bg-deep/40 py-24">
          <div className="container mx-auto px-margin-mobile md:px-margin-desktop">
            <h2 className="mb-12 text-center font-display text-headline-md text-text">
              How it works
            </h2>
            <ol className="grid gap-gutter md:grid-cols-3">
              {STEPS.map((step, i) => (
                <li key={step.title} className="glass-panel relative p-6">
                  <span className="absolute top-5 right-5 font-terminal text-3xl font-bold text-line">
                    0{i + 1}
                  </span>
                  <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-lg border border-plasma/30 bg-plasma/10 text-plasma">
                    <Icon name={step.icon} className="h-5 w-5" />
                  </div>
                  <h3 className="mb-2 font-display text-lg text-text">{step.title}</h3>
                  <p className="text-body-sm text-muted">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="py-24">
          <div className="container mx-auto px-margin-mobile md:px-margin-desktop">
            <div className="grid gap-gutter sm:grid-cols-2 lg:grid-cols-4">
              {FEATURES.map((f) => (
                <div key={f.title} className="glass-panel lift p-6 hover:border-plasma/60">
                  <div
                    className={`mb-4 flex h-11 w-11 items-center justify-center rounded-lg border ${f.tone}`}
                  >
                    <Icon name={f.icon} className="h-5 w-5" />
                  </div>
                  <h3 className="mb-2 font-display text-lg text-text">{f.title}</h3>
                  <p className="text-body-sm text-muted">{f.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="relative overflow-hidden border-t-8 border-hazard/0 bg-deep py-24">
          <div className="hazard-stripe absolute inset-x-0 top-0 h-2" aria-hidden />
          <div className="bg-hero-glow absolute inset-0 opacity-30" />
          <div className="relative container mx-auto px-margin-mobile text-center md:px-margin-desktop">
            <h2 className="font-display text-headline-md">
              <span className="text-gradient">Ready to meet Sparky?</span>
            </h2>
            <p className="mx-auto mt-4 mb-8 max-w-xl text-body-lg text-muted">
              Try it on the demo fleet in seconds, or register your own car.
            </p>
            <div className="flex flex-col justify-center gap-3 sm:flex-row">
              <Link to="/ai-mechanic" className="btn btn-primary px-7 py-3 text-sm">
                <Icon name="smart_toy" className="h-4 w-4" /> Open Sparky
              </Link>
              <Link to="/billing" className="btn btn-ghost px-7 py-3 text-sm">
                See plans
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-void py-8 text-center text-body-sm text-muted">
        <p>© 2026 Autognosis. AI guidance, not a substitute for a qualified mechanic.</p>
      </footer>
    </div>
  );
}
