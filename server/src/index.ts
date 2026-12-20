// PartPing server entry. PORT (default 8787), HOST (default 127.0.0.1), PARTPING_DB (default server/data/partping.db),
// CORS_ORIGIN (comma-separated origins allowed to call /api, when the web app is hosted elsewhere).
// In production it also serves the built web app from web/dist with an SPA fallback.
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, relative } from "node:path";
import { boot } from "./boot.ts";

const here = dirname(fileURLToPath(import.meta.url));
const dbPath = process.env["PARTPING_DB"] ?? join(here, "..", "data", "partping.db");
const port = Number(process.env["PORT"] ?? 8787);
// 127.0.0.1 locally; set HOST=0.0.0.0 on a hosting platform so the platform can reach the server.
const hostname = process.env["HOST"] ?? "127.0.0.1";
const { app, store, sim } = boot(dbPath);

const dist = join(here, "..", "..", "web", "dist");
if (existsSync(join(dist, "index.html"))) {
  const root = relative(process.cwd(), dist) || ".";
  app.use("/*", serveStatic({ root }));
  const html = readFileSync(join(dist, "index.html"), "utf8");
  app.get("*", (c) => c.html(html));
}

const server = serve({ fetch: app.fetch, port, hostname }, (info) => {
  console.log(`[partping] API on http://localhost:${info.port}  (db: ${dbPath})`);
});

function shutdown() {
  sim.stop();
  store.saveClock(store.clock);
  store.close();
  server.close();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
