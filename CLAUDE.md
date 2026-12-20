# PartPing: working rules

PartPing finds a stopped line's missing part in nearby factories, dealers and repair shops around Nagpur
(MIDC Hingna, MIDC Butibori, MIHAN-SEZ), ranks options by expected time to restart, pings holders in waves,
and tracks the part to the factory gate. Read PLAN.md for milestones and DECISIONS.md for choices made.

## Commands (Windows: use `npm.cmd` if PowerShell blocks `npm`)
- `npm install`: install all workspaces
- `npm run dev`: server (http://localhost:8787) + web (http://localhost:5173, proxies /api)
- `npm run build`: shared typecheck, server typecheck, web production build (web/dist)
- `npm start`: server only, also serves web/dist (after build) on http://localhost:8787
- `npm test`: node:test suites in shared, server and web
- `npm run typecheck`: tsc --noEmit in all three workspaces
- `npm run reset`: delete server/data/partping.db and re-seed
- `node scripts/shots.mjs [tag]`: Playwright screenshots of every page into docs/shots/<tag>/
- `node scripts/accept.mjs`: acceptance checklist (section 10) in real browsers; needs `npm run build` first
  (it starts its own server on port 8799 with a temporary database)

## Architecture
- `/shared`: types, zod schemas, seed data generators and the pure engine. No I/O, no Date.now(), no Math.random.
  Randomness comes from `util/rng.ts` (mulberry32 seeded from string hashes of ids and dates).
  Imports use explicit `.ts` extensions (Node 24 runs TypeScript by type stripping: erasable syntax only,
  no enums, no parameter properties, no namespaces).
- `/server`: Hono on @hono/node-server, `node:sqlite` (DatabaseSync), zod validation, SSE at /api/events.
  The simulation clock (`server/src/sim.ts`) drives simulated holder replies and delivery movement.
- `/web`: React + Vite + Tailwind 4 + zustand + framer-motion + lenis + fuse.js + d3-scale/d3-shape + R3F.

## Architecture-to-UI map (every row must be visible somewhere)
| Layer | Engine module(s) | Where it shows |
|---|---|---|
| User Interface | (all) | every page |
| API and validation layer | intake + zod | inline errors on /request and /stock |
| Part identification | identify | autocomplete on /request, fit stamps on part tags |
| Inventory ingestion | ingest | /stock cleaning report |
| Freshness and confidence | freshness | "last confirmed" on tags, Explain drawer |
| Reach and routing | reach, isochrone | rings on the map, ETAs, route line |
| Outlook and ranking | outlook, rank | P(in time), order, "Filtered out" |
| Outreach | outreach | wave statuses on /request/:id, /holder inbox |
| Fallback | fallback | fallback panel: equivalents, repair, workaround |
| Fulfilment tracking | (server tracking) | /track/:id |
| Learning | learning | summary note on /track, shifting scores |
| Insights and growth | insights, growth | /insights and /grow |

## Design rules (non-negotiable)
- Feel: a well-kept stores ledger and a parts tag. Not a dashboard template.
- Paper #FAFAF7 with fine horizontal ruled lines (1px ink at 6%). Strong 1px ink rules between sections.
- Ink #111418, secondary #5E6670. Signal: safety yellow #F2C200, ONLY as a fill behind ink text (tags, active ring,
  primary button). Never yellow text on white. Red #C8322B only for "line down" and the live meter.
- Hazard stripes (yellow/ink, 45deg) ONLY on a stopped line's status band.
- Type: Hanken Grotesk (UI), JetBrains Mono (part numbers, quantities, money, times). Bundled locally in
  web/src/assets/fonts. Tabular numerals everywhere. Part numbers mono and uppercase.
- Option cards are manila stock tags: punched hole, mono part number, fit stamp (EXACT / FITS WITH CAVEAT).
- 0-2px radius, 1px borders. No shadows, gradients, glass, emoji, stock art. 8px spacing grid.
- WCAG AA contrast. Focus: 2px ink outline with yellow offset. Everything keyboard reachable.
- Motion: Lenis, damped easing, honour prefers-reduced-motion. Opening ~7s, skippable (button + Esc),
  2D variant on small screens / no WebGL, can be disabled from the Ctrl/Cmd+K palette.
- Plain microcopy with specific numbers. Footer: "Pilot network: businesses and stock are illustrative".
- No outside network calls at runtime, no external images or tiles. Messages to holders are in-app previews only.
- All businesses, people and phone numbers are fictional (+91 555xx numbers). Part brands only as part identities.

## Workflow
After each milestone: `npm run typecheck`, `npm test`, `npm run build`, fix everything, commit.
Screenshots after M4, M6, M8, M10 (1440x900; plus 390 and 820 at the end). Never run `git config user.*`.
