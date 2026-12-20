# PartPing

A factory line around Nagpur stops for one small part: a bearing, a belt, a sensor. PartPing finds that part nearby, in other factories' stores, at dealer counters and in repair shops across MIDC Hingna, MIDC Butibori and MIHAN-SEZ.

It identifies the part and its interchangeable equivalents. It searches outward ring by ring in travel time and ranks each option by its chance of getting the line running before the deadline. It pings holders in parallel waves and tracks the part to the factory gate. A live Downtime Meter shows the rupees lost until the line runs again.

> **Pilot network: businesses and stock are illustrative.** Every business, person and phone number is invented (+91 555xx numbers). Messages to holders are previews inside the app: nothing is sent by SMS or WhatsApp, and no courier is booked.

## Install and run

You need Node 24 or later. On Windows, use `npm.cmd` if PowerShell blocks `npm`.

```
npm install
npm run dev        # API on http://localhost:8787, web on http://localhost:5173
```

The server seeds its database (`server/data/partping.db`) on first start and keeps it across restarts.

| Command | What it does |
|---|---|
| `npm run dev` | Server with watch, plus the Vite dev server (proxies `/api`) |
| `npm run build` | Typechecks shared and server, builds the web app into `web/dist` |
| `npm start` | Server only, also serving `web/dist` on http://localhost:8787 (restart it after a rebuild) |
| `npm test` | node:test suites in shared, server and web |
| `npm run typecheck` | `tsc --noEmit` in all three workspaces |
| `npm run reset` | Deletes the database and re-seeds it (stop the server first) |
| `node scripts/shots.mjs [tag] --widths 1440,820,390` | Screenshots of every page into `docs/shots/<tag>/` |
| `node scripts/accept.mjs` | Acceptance checklist in real browsers. Run `npm run build` first; it starts its own server on port 8799 with a temporary database |

The scripts need a Playwright Chromium: `npx playwright install chromium`.

## Demo walkthrough (about 5 minutes)

1. **Opening.** A 7-second scene: a conveyor stops, a bearing glows, a ring spreads and three holders light up. Press Esc to skip. Ctrl/Cmd+K, then "Turn off the opening sequence", disables it.
2. **Report the line down** at `/request`.
   - Leave the factory as *Vainganga Fab Works, Hingna* (Rs 18,000/h).
   - Type `6205 2rs`, set the stop time to `08:10`, keep "End of shift" and press **Find the part**.
3. **Read the options** at `/request/:id`.
   - The hazard band and the Downtime Meter run live.
   - The map spreads travel-time rings along the roads; holders light up as the rings reach them.
   - Each manila tag shows: expected time to restart, P(in time), the loss it saves, price, last confirmed, holder record, and an EXACT or FITS WITH CAVEAT stamp.
   - Switch **Most certain** or **Lowest total cost** to reorder the options. Open **Explain** on any tag to see why it scores as it does. Tick two tags to compare them. Expand **Filtered out** to see every holder that was skipped, and why.
4. **Answer as a holder in a second window.**
   - Open http://localhost:5173/holder in another browser or a private window.
   - Pick the top option's holder under "You are answering as".
   - Back in the first window, press **Ping best 3 holders**. The ping lands in the inbox within a second.
   - Tap **Have it**, or type a reply such as `YES 2 450`; the parser shows how it reads the reply before you send it.
   - The requester sees CONFIRMED. Holders without a live window are answered by the simulation.
5. **Get it to the gate.**
   - Choose a pickup mode to open `/track/:id`, where the runner moves along the route.
   - Press **Fast-forward to arrival**, enter the handover code (shown as "Pilot demo") and press **Line is running again**.
   - The meter stops. The summary shows the time and money saved and what the network learned: reply speed, reliability, and a holder's freshness score.
6. **Stock** at `/stock`.
   - **Load the sample messy list (40 rows)** to read `fixtures/messy-stock.csv`. The cleaning report shows rows that were clean, fixed automatically, need a look, or rejected. Fix rows inline, then import.
   - Use the **Find ...** buttons to search for an imported part straight away.
   - **Ledger entry** reads paper-register lines as you type. **Freshness** lists what is probably no longer on the shelf.
7. **Network desk** at `/network`: open requests, coverage by part family and area, the onboarding pipeline and prospects.
8. **Insights** at `/insights`: fill rate, loss avoided, time to a yes, who answers fastest, where the network is thin, spares to pool, and idle stock. Filter by period, area and family.
9. **Grow** at `/grow`: the chance a request is filled within 4 hours as holders join. It is simulated from the network's own stock and travel times, and it rises from 28% with one member to 97% with 70.
10. **How it works** at `/how-it-works`: the architecture layer by layer. **Run with my last request** lights each layer and shows what it really produced.

The top bar switches role (Requester, Holder, Network desk) and controls the simulation clock (pause, 1x, 10x, 60x). Ctrl/Cmd+K opens the command palette for pages, parts, holders and actions.

## Structure

```
shared/   types, zod schemas, seed data and the pure engine (no I/O, no Date.now, no Math.random)
  src/util/      rng (seeded), time (IST), geo (km projection), dist (discrete distributions)
  src/data/      geography (areas, road graph), catalogue (491 parts + interchange), holders (70),
                 stock (~3,500 messy lines), history (120 days), seed
  src/engine/    intake, identify, ingest, freshness, reach, isochrone, outlook, urgency, rank,
                 outreach, fallback, learning, insights, growth, clock
server/   Hono + node:sqlite + SSE; simulation clock (sim.ts) drives simulated holders and deliveries
web/      React + Vite + Tailwind 4 + zustand + framer-motion + lenis + fuse.js + d3 + React Three Fiber
fixtures/ messy-stock.csv (40 rows covering all four cleaning outcomes)
scripts/  dev.mjs, shots.mjs, accept.mjs, browser.mjs
docs/shots/  screenshots (final/ at 1440, 820 and 390 px)
```

## What is modelled, and how

| Layer | Module | Model |
|---|---|---|
| Part identification | `identify` | Normalises messy text, fixes digit typos, parses bearing and belt designations, fuzzy-matches (edit distance) and walks an interchange graph with EXACT and CAVEAT edges (for example ZZ shield for a 2RS seal, PNP for NPN, one belt size off) |
| Inventory ingestion | `ingest` | Delimiter detection, CSV parsing, column auto-mapping, quantity, price, date and condition cleaning ("approx 12", "5+", "see shelf", "110/-", 31/02 rejected), duplicate and junk detection |
| Freshness | `freshness` | Log-odds of the part really being on the shelf: days since confirmed (half-life by how fast the part moves), stock-keeping style, past accuracy, approximate or short quantity |
| Reach | `reach`, `isochrone` | Dijkstra over about 40 road nodes with hourly congestion by road type; three pickup modes (own runner, holder delivers, local tempo) with opening hours and weekly off days |
| Outlook | `outlook` | Reply, travel and fitting time as lognormal distributions, convolved; P(in time) = P(has it and answers) × P(time ≤ deadline); expected loss and the saving against the area's usual wait |
| Ranking | `rank` | Fastest restart, most certain, lowest total cost, or exact only; one option per holder; every exclusion recorded with a reason |
| Outreach | `outreach` | Waves sized by urgency, timeouts, 2-hour reservation, cancelling the other pings, one-line reply parser |
| Fallback | `fallback` | Equivalents with a caveat, repair routes, a safe workaround per part family, an out-of-area dealer |
| Learning | `learning` | Moving averages of reply time, reply rate and stock accuracy; the restart summary lists every change |
| Insights and growth | `insights`, `growth` | Aggregates over all outcomes; the network-effect curve replays 90 requests against the network at every size |

What is not modelled: real geography beyond approximate points, real stock, real messaging, payments (shown only as a later phase), and real courier booking.

Deploying: [docs/DEPLOY.md](docs/DEPLOY.md) (Vercel for the web app, Railway for the API). Recording a demo: [docs/DEMO_VIDEO_SCRIPT.md](docs/DEMO_VIDEO_SCRIPT.md).

See [DECISIONS.md](DECISIONS.md) for the choices made along the way and [PLAN.md](PLAN.md) for the milestones.
