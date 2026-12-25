import { defineConfig } from "@lovable.dev/vite-tanstack-config";

// The app runs entirely in the browser (vehicles, conversations and service
// records live in localStorage), so it ships as a static SPA: the build
// prerenders one HTML shell to dist/client/index.html and Vercel serves it
// for every route. That keeps /api/* free for the Python function. A Nitro
// server build would claim every path, /api included, and the AI backend
// would never be reached.
export default defineConfig({
  nitro: false,
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    server: { entry: "server" },
    spa: {
      enabled: true,
      prerender: { outputPath: "/index.html", crawlLinks: false },
    },
  },
  vite: {
    server: {
      // `npm run dev:api` serves the FastAPI backend here. Proxying keeps the
      // browser on one origin in development, exactly as in production.
      proxy: { "/api": { target: "http://127.0.0.1:8001", changeOrigin: false } },
    },
  },
});
