// npm run reset: delete the database and seed it again for today's date.
import { existsSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Store } from "./db.ts";

const here = dirname(fileURLToPath(import.meta.url));
const dbPath = process.env["PARTPING_DB"] ?? join(here, "..", "data", "partping.db");
for (const suffix of ["", "-wal", "-shm"]) if (existsSync(dbPath + suffix)) rmSync(dbPath + suffix);
const store = new Store(dbPath);
const t = performance.now();
store.seed(Date.now());
store.load();
console.log(`[partping] reset: ${store.holders.size} holders, ${store.stock.size} stock lines, ${store.outcomes.length} past outcomes in ${Math.round(performance.now() - t)} ms`);
store.close();
