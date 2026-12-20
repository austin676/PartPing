# Decisions

Choices made while building PartPing without asking, with the reason for each.

## Platform and tooling
- **Node 24 runs TypeScript directly.** The server runs `node src/index.ts` by type stripping, so there is no emitted server build; `npm run build` typechecks shared and server and builds the web app. Consequence: erasable syntax only (no enums, namespaces or parameter properties) and `.ts` import extensions everywhere.
- **TypeScript pinned to ~5.9.** The newest major changed defaults that the type-stripping setup depends on; 5.9 is stable with `erasableSyntaxOnly`.
- **Hono 4 with @hono/node-server**, `node:sqlite` (DatabaseSync, WAL). No ORM: five tables (kv, holders, stock, requests, outcomes) with JSON columns, plus in-memory maps for speed. Every write goes to SQLite at once, so a restart keeps everything.
- **CSV parser written by hand** (`shared/src/engine/ingest.ts`): RFC-4180 quoting, embedded newlines, delimiter detection (comma, tab, semicolon, pipe).
- **Fonts copied into the repo** (`web/src/assets/fonts`, Hanken Grotesk and JetBrains Mono woff2) instead of adding a font package as a dependency, to keep to the allowed dependency list and make no runtime network calls.
- **Playwright is a root dev dependency** for the screenshot and acceptance scripts only. `scripts/browser.mjs` falls back to any installed Chrome for Testing if the pinned build cannot start (this host blocked a freshly downloaded binary).

## Data
- **Coordinates are approximate.** Areas, roads and plots are drawn from hand-placed points around Nagpur (local km projection, origin 21.08 N, 79.04 E). They are good enough for relative travel times, not for navigation.
- **All businesses, people and phone numbers are invented.** Phones use the `+91 555xx xxxxx` pattern, which is not a real Indian mobile prefix. Part brands (SKF, FAG, NSK, NTN, Gates, Fenni, Omron, Festo, Schneider) appear only as part identities, never as stockists; the acceptance script checks this.
- **Seeded randomness only.** Every random draw comes from mulberry32 seeded with an FNV-1a hash of ids and dates (`shared/src/util/rng.ts`). Same seed, same network.
- **Demo time starts Monday 10:35 IST** (moved off Sunday). At 09:20 most dealer counters were still closed, which made the first search look empty for the wrong reason.
- **Clock defaults to 10x and playing**, so waves, replies and deliveries happen within a demo. 1x and 60x and pause are in the top bar; "Fast-forward to arrival" jumps the clock.
- **History: 120 days, staged joining.** Holders join in five stages (120, 108, 84, 56 and 28 days ago), so early history has a thin network and a lower fill rate. The overall fill rate lands near 89%, not an unrealistic 99%.

## Engine
- **Time is discrete pmfs in 2-minute bins** over 24 hours. Reply, travel and fitting are lognormal; restart time is their convolution. P(in time) = P(holder really has it and answers) × CDF(slack).
- **Expected minutes include failure**: if the holder does not have it, the cost is the wave timeout plus half the area's usual wait. This keeps a fast but unreliable holder from always ranking first.
- **Freshness is a log-odds model**; each factor reports its effect in percentage points so the Explain drawer can show it. A short quantity (list shows fewer than needed) is a strong negative (−3.5 logits).
- **Isochrones are computed over the road graph** (Dijkstra with hourly congestion; off-road at 9 km/h), contoured with marching squares. Rings follow roads, not circles. The opening sequence uses a circle on purpose: it is a stylised scene, not the map.
- **One option per holder.** A dealer with five matching lines shows once, with "Also on this shelf". Filtered-out reasons are also one per holder; "does not fit" is capped at six entries.
- **Waves**: critical urgency pings 4 holders with an 8-minute timeout, high 3 / 10 min, normal 2 / 15 min. A yes reserves the stock for 2 hours and cancels the other pings.
- **Reply parser** accepts English and common Hinglish ("haan", "nahi"), quantities and prices in several forms ("YES 2 450", "Y 3 rs 400", "haan 1 @ 520", "have 6205 ZZ").
- **Learning is an EMA with alpha 0.25** on reply minutes, reply rate and stock accuracy. History is replayed through it at seed time, so scores start where the history leaves them.
- **Growth curve method**: 90 urgent requests spread over a week and across shifts (45% a factory's usual machine parts, 55% weighted catalogue parts). For each network size, P(filled in 4 h) = 1 − ∏(1 − p) over the best 6 member holders, averaged over all requests. Adding a holder can only add stock, so the curve never falls.
- **Imports go in only when certain**: a row is imported when the part is picked by hand or matched with confidence ≥ 0.85, and the quantity is countable. "Needs a look" rows can be fixed inline.

## Server and live updates
- **Simulated holders reply unless a real one is online.** A browser on the Holder inbox registers presence through its SSE connection (`/api/events?holder=`); the simulation never answers for a live holder.
- **Clock is server-side**, ticked every 250 ms and broadcast every second; browsers interpolate between broadcasts.
- **Ranked options are cached for 30 simulated seconds per request**, keyed by stock revision, outcomes, rank mode, status and ping answers, so the view refetched after every live event stays fast.
- **The built server reads `web/dist/index.html` once at start.** Restart `npm start` after a rebuild.

## Web
- **3D map by default on screens 900 px and wider with hardware WebGL; 2D SVG otherwise.** Software WebGL (SwiftShader, llvmpipe) also defaults to 2D, because rendering 3D on the CPU made the requester page slow to show live confirmations. The 2D/3D button switches either way and the choice is remembered (`localStorage.partping-map`).
- **Opening sequence**: about 7 seconds, once per browser session, skippable with the button or Esc, skipped entirely under `prefers-reduced-motion`, 2D on small screens or without WebGL, and switchable off from the Ctrl/Cmd+K palette.
- **Map labels in 3D are plain DOM elements projected each frame**, not drei `<Html>`, which created a React root per label and warned on unmount.
- **Charts use ink marks with one yellow highlight each**, a single axis, hover tooltips and a table view. No categorical palette is needed: every chart is single-series.
- **The handover code is shown on the track page** labelled "Pilot demo", so a single person can complete the gate check. In a real deployment only the holder's slip would show it.
- **Payments appear only on How it works**, as a dashed "later phase" box.
