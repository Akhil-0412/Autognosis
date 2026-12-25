# Autognosis Repository Guidelines

## Coding Conventions

- **Frontend**: TanStack Start (TypeScript, React 19, Tailwind CSS v4 tokens), built as a static SPA (`vite.config.ts`).
- **Backend**: FastAPI (Python 3.12, Uvicorn, Pydantic v2) in `ai_backend/`, every route under `/api`.
- **Styles**: Defined in `src/styles.css`. Design language: workshop instrument cluster / service manual. Warm-black graphite panels (`void` #0d0c0a, `deep`, `surface-container-*`), gauge-amber primary (`plasma` #ff9a1f), teal `ion` secondary, bone-white text (`text` #f1ebdd), `hazard`/`critical`/`safe` status colours, hairline `line` rules, near-square corners. Type: Barlow Condensed (`font-display`, uppercase headings), IBM Plex Sans (body), IBM Plex Mono (`font-terminal` labels). Use the shared `glass-panel`, `glass-float` (dialogs/popovers), `field`, `btn`, `btn-primary`, `btn-ghost` and `btn-danger` utilities. Motion lives in CSS (`page-enter`, `stagger`, `lift`, `skeleton`, `expand`): animate transform/opacity only, and keep the global `prefers-reduced-motion` rule working (`scan-draw` and `scan-ping` belong to `CarScan`, which lights the affected systems on a car schematic; positions are in `src/lib/car-zones.ts`). Navigation is labelled links in `AppShell`: header from `md`, bottom bar below it. Tab lists use `onTabKeys` and state-opened dialogs `useReturnFocus` (`src/lib/a11y.ts`). Custom type-scale classes are registered with tailwind-merge in `src/lib/utils.ts`.
- **Plan and quota**: the server is authoritative. The plan comes from `/api/billing/entitlement` using the `X-Entitlement` token (kept via `store.ts`, attached in `src/lib/api.ts`); never trust a plan stored in the browser. `src/lib/plans.ts` limits are display only.
- **State**: Browser data goes through `src/lib/store.ts` (`readJSON`, `writeJSON`, `useStored`), never `localStorage` directly.
- **Dependencies**: Use `npm install` for frontend packages and `uv run` for Python dependencies (pinned in the root `requirements.txt`).
- **Line endings**: LF everywhere (`.gitattributes`).

## Commands

- `npm run dev` + `npm run dev:api`: site on :8080 proxying `/api` to FastAPI on :8001.
- `npm run check`: typecheck, lint (zero warnings) and backend tests. Run it before handing work back.
