# Deploying PartPing

## Why Vercel alone is not enough

PartPing's server has to keep running all the time:

- It runs a **simulation clock** that ticks every 250 ms and moves replies and deliveries along.
- It keeps **live SSE connections** open to every browser, which is how pings and confirmations arrive in under a second.
- It stores everything in a **SQLite file**.

Vercel runs code as short-lived functions, with no file that survives between requests and no shared memory between instances. The plan:

| Part | Where | Why |
|---|---|---|
| Web app (`web/dist`, static files) | **Vercel** | Fast CDN, free, what you asked for |
| API server (`server/`) | **Railway** (or Render or Fly.io) | Always-on Node process with a disk |

The code is ready for this split:

- `VITE_API_BASE` tells the web app where the API is.
- `CORS_ORIGIN` lets the API accept calls from the Vercel domain.
- `HOST=0.0.0.0` makes the server reachable on a host.
- `vercel.json` holds the Vercel build settings.

This setup was tested locally with the web app and API on different origins. The live clock streams over SSE and there are no errors.

---

## Step 0: Push the code to GitHub

```
git push origin main
```

The repo is `github.com/austin676/PartPing`.

## Step 1: Deploy the API on Railway

1. Go to https://railway.com, then **New Project → Deploy from GitHub repo → PartPing**.
2. Open the service, then **Settings**:
   - **Root directory**: leave empty (repo root).
   - **Build command**: `npm install`
   - **Start command**: `npm run start -w server`
   - Node version: Railway reads `"engines": { "node": ">=24" }` from `package.json`. Node **24 or later is required**, because the server uses `node:sqlite` and runs TypeScript directly. If the build log shows Node 22 or older, add the variable `RAILPACK_NODE_VERSION=24` (older builders use `NIXPACKS_NODE_VERSION=24`).
3. **Variables** tab:

   | Name | Value |
   |---|---|
   | `HOST` | `0.0.0.0` |
   | `PARTPING_DB` | `/data/partping.db` |
   | `CORS_ORIGIN` | fill in after Step 2, e.g. `https://partping.vercel.app` |

   Railway sets `PORT` itself. Do not set it.
4. **Add a Volume** (right-click the service → Attach volume) with mount path **`/data`**. Without it, the database re-seeds from scratch on every deploy. That is acceptable for a demo, but your test requests disappear.
5. **Settings → Networking → Generate Domain**. You get something like `https://partping-api-production.up.railway.app`.
6. Check it: open `https://<your-railway-domain>/api/health`. You should see JSON with `"ok": true` and `"holders": 70`. The first start seeds the database, which takes about a second.

## Step 2: Deploy the web app on Vercel

1. Go to https://vercel.com, then **Add New → Project → Import** the PartPing repo.
2. Project settings:
   - **Framework preset**: Other. `vercel.json` already sets the rest:
     - install `npm install`
     - build `npm run build -w web`
     - output `web/dist`
     - single-page app fallback
   - **Root Directory**: leave as the repo root. It must be the root, because the web app imports `shared/` from the workspace.
   - **Node.js version** (Settings → General): 22.x or 24.x.
3. **Environment Variables**:

   | Name | Value | Environments |
   |---|---|---|
   | `VITE_API_BASE` | `https://<your-railway-domain>` (no trailing slash) | Production and Preview |

   It is baked in at **build time**. If you change it, redeploy.
4. **Deploy**. Note the domain, e.g. `https://partping.vercel.app`.

## Step 3: Connect the two

1. Back in Railway, set `CORS_ORIGIN` to your Vercel domain, exactly as the browser shows it: `https://partping.vercel.app`, no trailing slash.
   - To also allow Vercel preview URLs, list them comma-separated.
   - A custom domain needs its own entry too: `https://partping.vercel.app,https://partping.in`
2. Railway restarts the service when variables change. CORS is read at start.

## Step 4: Check the live site

- [ ] The site loads and the clock in the top bar ticks. Ticking means SSE works.
- [ ] No "Server not reachable" banner.
- [ ] Report a line down at `/request` with `6205 2rs`; options appear.
- [ ] Open `/holder` in a second browser, pick the top option's holder, and ping it from the first. The ping should arrive within about a second.
- [ ] Refresh: data is still there. After a Railway redeploy it is still there, if you attached the volume.
- [ ] In DevTools → Console, no red errors. In Network, the API calls go to your Railway domain.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| "Server not reachable" banner on Vercel | `VITE_API_BASE` is missing or wrong (redeploy Vercel after setting it), or the Railway service is down (check `/api/health`) |
| Console: "blocked by CORS policy" | `CORS_ORIGIN` on Railway does not exactly match the site's origin: check `https`, `www.` and the trailing slash |
| Railway build log: `node:sqlite` not found, or a syntax error in `.ts` files | Node is older than 24; set `RAILPACK_NODE_VERSION=24` |
| Railway: "Application failed to respond" | `HOST` is not `0.0.0.0` |
| A deep link such as `/track/r-abc` gives a 404 on Vercel | `vercel.json` is not at the repo root, or Root Directory was set to `web` |
| Clock stops ticking after a while | A proxy is closing the idle SSE connection. The app reconnects automatically; if it keeps happening, check Railway's logs |
| Data resets after each deploy | No volume at `/data`, or `PARTPING_DB` is not `/data/partping.db` |
| You want a fresh demo network | In Railway, delete `/data/partping.db` (shell into the service, or detach and reattach the volume), then restart; the server re-seeds |

## Simpler option: everything on Railway (no Vercel)

If you don't need Vercel specifically, one Railway service can serve both the web app and the API from one URL, with no CORS and no `VITE_API_BASE`:

- Build command: `npm install && npm run build`
- Start command: `npm start`
- Variables: `HOST=0.0.0.0` and `PARTPING_DB=/data/partping.db`, plus a volume at `/data`

## Costs and limits

- **Vercel Hobby** is free for this static site.
- **Railway** needs a plan with always-on services. The trial credit is enough for a demo.
- **Render's free tier** also works (Start command `npm run start -w server`, same variables), but it has two drawbacks:
  - It **sleeps after 15 minutes idle**, so the first visit takes about a minute.
  - It has **no disk**, so the network re-seeds on every wake.
- **Fly.io** works with a volume. You would need to write a Dockerfile based on `node:24-slim`.
