# PartPing build plan

Each milestone ends with typecheck + tests + build + commit.

- **M0 Foundations**: npm workspaces (shared/server/web), CLAUDE.md, design tokens (Tailwind 4 theme), app
  shell with top bar, role switcher and routing, Hono server skeleton with /api/health and SSE /api/events.
- **M1 Data**: Nagpur geography (areas, road graph with speeds and hourly congestion), ~70 fictional holders,
  ~450-part catalogue with interchange graph, ~3,500 messy stock lines, 120 days of history, SQLite seeding,
  `npm run reset`.
- **M2 Engine I**: intake, identify, ingest, freshness, reach (+ isochrones), outlook (convolution), rank.
  Unit tests for each.
- **M3 Engine II**: outreach waves + reply parser, fallback, learning, insights, growth simulation, simulation
  clock. Unit tests. Server-side clock driving simulated replies.
- **M4 Request flow**: API endpoints, /request form (fuzzy autocomplete, machine pick list, inline errors),
  /request/:id with downtime meter, ranked part tags, explain drawer, compare, filtered-out. Screenshots.
- **M5 Map**: R3F map (estate blocks, roads, ring road, holder posts, moving traffic), isochrone rings,
  route line, 2D SVG fallback under 900px / no WebGL. Lazy-loaded, adaptive DPR, paused when hidden.
- **M6 Holder side**: /holder inbox with one-tap answers, text-reply parser box, recount; live two-window
  updates over SSE; outreach waves visible; fallback options. Screenshots.
- **M7 Fulfilment**: /track/:id with moving runner, ETA vs deadline, handover code at gate, "line running",
  summary with rupees saved and "learning updated".
- **M8 Stock + Network**: /stock CSV/paste import, column mapping, cleaning report with inline fixes,
  paper-ledger entry mode, freshness per line, confirm all; /network desk. Screenshots.
- **M9 Insights, Grow, How it works**: charts with filters, network-effect curve from simulation, architecture
  diagram with live pulse showing each module's real output.
- **M10 Polish**: opening sequence (3D + 2D), command palette, empty/loading/error states, keyboard + focus,
  reduced motion, responsive 390/820/1440, performance, scripts/accept.mjs passing, README + DECISIONS.
