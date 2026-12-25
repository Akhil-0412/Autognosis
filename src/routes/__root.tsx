import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { ClerkProvider } from "@clerk/clerk-react";
import { Toaster } from "sonner";

import appCss from "../styles.css?url";
import { reportError } from "../lib/error-reporting";

// A publishable key is public by design; the fallback is the project's dev instance.
const CLERK_PUBLISHABLE_KEY =
  (import.meta.env["VITE_CLERK_PUBLISHABLE_KEY"] as string | undefined) ||
  "pk_test_c21vb3RoLXNsdWctNjIuY2xlcmsuYWNjb3VudHMuZGV2JA";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <p className="font-terminal text-xs tracking-widest text-plasma uppercase">Fault code</p>
        <h1 className="font-display text-8xl font-bold text-foreground">404</h1>
        <h2 className="mt-2 font-display text-2xl text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you’re looking for doesn’t exist or has been moved.
        </p>
        <div className="mt-6">
          <Link to="/" className="btn btn-primary">
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: unknown; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="font-display text-3xl text-foreground">This page didn’t load</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="btn btn-primary"
          >
            Try again
          </button>
          <a href="/" className="btn btn-ghost">
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "theme-color", content: "#0d0c0a" },
      { title: "Autognosis — Your AI Mechanic" },
      {
        name: "description",
        content:
          "Describe a symptom or a fault code and Sparky, the Autognosis AI mechanic, tells you what's wrong, how urgent it is and what it costs.",
      },
      { property: "og:title", content: "Autognosis — Your AI Mechanic" },
      {
        property: "og:description",
        content: "AI vehicle diagnosis that knows your car's service history.",
      },
      { property: "og:type", content: "website" },
      { property: "og:image", content: "/og.png" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: "/og.png" },
    ],
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@400;500;600&family=Barlow+Condensed:wght@500;600;700&display=swap",
      },
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.svg?v=4", type: "image/svg+xml" },
      { rel: "alternate icon", href: "/favicon.ico?v=4", type: "image/x-icon" },
      { rel: "apple-touch-icon", href: "/favicon.png?v=4" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <ClerkProvider
      publishableKey={CLERK_PUBLISHABLE_KEY}
      appearance={{
        variables: {
          colorPrimary: "#FF9A1F",
          colorBackground: "#151310",
          colorText: "#F1EBDD",
          colorInputBackground: "#0D0C0A",
          colorInputText: "#F1EBDD",
          borderRadius: "3px",
        },
        elements: {
          card: "border border-line bg-deep shadow-2xl",
          navbar: "border-b border-line",
          headerTitle: "font-display text-2xl uppercase text-text",
          headerSubtitle: "text-muted font-terminal text-sm",
          formButtonPrimary:
            "bg-plasma hover:bg-primary-container text-on-primary font-terminal uppercase",
        },
      }}
    >
      <QueryClientProvider client={queryClient}>
        <Outlet />
        <Toaster
          theme="dark"
          position="top-center"
          toastOptions={{
            className: "!border-line !bg-deep !text-text !font-body",
          }}
        />
      </QueryClientProvider>
    </ClerkProvider>
  );
}
