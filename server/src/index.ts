// PartPing server entry. PORT (default 8787), PARTPING_DB (default server/data/partping.db).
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
const { app, store, sim } = boot(dbPath);

const dist = join(here, "..", "..", "web", "dist");
if (existsSync(join(dist, "index.html"))) {
  const root = relative(process.cwd(), dist) || ".";
  app.use("/*", serveStatic({ root }));
  const html = readFileSync(join(dist, "index.html"), "utf8");
  app.get("*", (c) => c.html(html));
}

const server = serve({ fetch: app.fetch, port, hostname: "127.0.0.1" }, (info) => {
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
