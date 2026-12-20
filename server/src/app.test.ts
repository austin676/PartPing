import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { istTime, type RequestView } from "@partping/shared";
import { boot, type Booted } from "./boot.ts";

const dir = mkdtempSync(join(tmpdir(), "partping-test-"));
const dbPath = join(dir, "test.db");
const SEED = istTime(2026, 12, 21, 12, 0);
let b: Booted = boot(dbPath, { seedMs: SEED, startClock: false });
after(() => {
  b.store.close();
  rmSync(dir, { recursive: true, force: true });
});

async function call<T = unknown>(method: string, path: string, data?: unknown): Promise<{ status: number; json: T }> {
  const res = await b.app.request(path, { method, headers: { "content-type": "application/json" }, body: data === undefined ? undefined : JSON.stringify(data) });
  return { status: res.status, json: (await res.json()) as T };
}

let requestId = "";

test("health and meta", async () => {
  const h = await call<{ ok: boolean; holders: number; stock: number }>("GET", "/api/health");
  assert.equal(h.json.ok, true);
  assert.equal(h.json.holders, 70);
  const m = await call<{ areas: unknown[]; holders: unknown[]; clock: { now: number } }>("GET", "/api/meta");
  assert.ok(m.json.areas.length >= 8);
  assert.equal(m.json.clock.now, istTime(2026, 12, 21, 10, 35));
});

test("intake errors come back per field", async () => {
  const now = b.store.clock.now;
  const r = await call<{ fields: { field: string }[] }>("POST", "/api/requests", { factoryId: "f-vainganga", partText: "", qty: 0, lineDownAt: now + 3600_000, costPerHour: 18000, deadlineAt: now + 3600_000 });
  assert.equal(r.status, 422);
  const fields = r.json.fields.map((f) => f.field);
  for (const f of ["partText", "qty", "lineDownAt"]) assert.ok(fields.includes(f), `missing ${f}`);
  const bad = await call("POST", "/api/requests", { factoryId: "f-vainganga" });
  assert.equal(bad.status, 422);
});

test("full flow: request -> rank -> outreach -> text reply -> pickup -> gate -> running -> learning", async () => {
  const lineDownAt = istTime(2026, 12, 21, 8, 10);
  const deadlineAt = istTime(2026, 12, 21, 14, 0);
  const created = await call<RequestView>("POST", "/api/requests", { factoryId: "f-vainganga", partText: "6205 2rs", qty: 1, lineDownAt, costPerHour: 18000, deadlineAt });
  assert.equal(created.status, 201);
  requestId = created.json.request.id;
  assert.ok(created.json.options.length >= 3);
  assert.ok(created.json.filtered.length > 0);

  const certain = await call<RequestView>("POST", `/api/requests/${requestId}/rank`, { mode: "certain" });
  assert.equal(certain.json.request.rankMode, "certain");
  await call("POST", `/api/requests/${requestId}/rank`, { mode: "fastest" });

  const started = await call<RequestView>("POST", `/api/requests/${requestId}/outreach`);
  assert.equal(started.json.request.status, "pinging");
  const pings = started.json.request.outreach!.pings;
  assert.equal(pings.length, 4);
  const target = pings[0]!;
  const holderBefore = b.store.holders.get(target.holderId)!.stats.accuracyEma;

  const inbox = await call<{ ping: { id: string } }[]>("GET", `/api/holders/${target.holderId}/inbox`);
  assert.ok(inbox.json.some((i) => i.ping.id === target.id));
  await call("POST", `/api/pings/${target.id}/seen`);

  const reply = await call<{ status: string; parsed: { qty: number; price: number } }>("POST", `/api/pings/${target.id}/text`, { text: "YES 2 450" });
  assert.equal(reply.status, 200);
  assert.equal(reply.json.parsed.qty, 2);
  assert.equal(reply.json.parsed.price, 450);
  assert.equal(reply.json.status, "yes");

  const v = await call<RequestView>("GET", `/api/requests/${requestId}`);
  assert.equal(v.json.request.status, "confirmed");
  assert.ok(v.json.request.outreach!.pings.filter((p) => p.id !== target.id).every((p) => p.status === "cancelled"));
  const line = b.store.stock.get(v.json.request.confirmed!.stockLineId)!;
  assert.equal(line.reservedFor, requestId);

  const avail = v.json.options.find((o) => o.holderId === target.holderId)?.reach.modes.find((m) => m.available)?.mode ?? "tempo";
  const picked = await call<RequestView>("POST", `/api/requests/${requestId}/pickup`, { mode: avail });
  assert.equal(picked.json.request.status, "dispatched");
  const early = await call("POST", `/api/requests/${requestId}/gate`, { code: picked.json.request.pickup!.handoverCode });
  assert.equal(early.status, 409, "cannot verify before arrival");

  const jump = Math.ceil((picked.json.request.pickup!.arriveAt - b.store.clock.now) / 60000) + 1;
  b.sim.update({ jumpMinutes: jump });
  const wrong = await call("POST", `/api/requests/${requestId}/gate`, { code: "0000" });
  assert.equal(wrong.status, 422);
  const gate = await call<RequestView>("POST", `/api/requests/${requestId}/gate`, { code: picked.json.request.pickup!.handoverCode });
  assert.equal(gate.json.request.status, "fitting");

  const outcomesBefore = b.store.outcomes.length;
  const done = await call<RequestView>("POST", `/api/requests/${requestId}/restart`);
  assert.equal(done.json.request.status, "running");
  const s = done.json.request.summary!;
  assert.ok(s.downtimeMinutes > 0);
  assert.ok(s.learning.length > 0);
  assert.equal(b.store.outcomes.length, outcomesBefore + 1);
  assert.notEqual(b.store.holders.get(target.holderId)!.stats.accuracyEma, holderBefore);

  const pulse = await call<{ modules: Record<string, unknown> }>("GET", `/api/requests/${requestId}/pulse`);
  for (const k of ["intake", "identify", "ingest", "freshness", "reach", "outlook", "rank", "outreach", "fallback", "learning", "insights", "growth"]) assert.ok(pulse.json.modules[k], `pulse missing ${k}`);
});

test("simulated holders reply and waves advance when the clock runs", async () => {
  const now = b.store.clock.now;
  const created = await call<RequestView>("POST", "/api/requests", { factoryId: "f-nilgiri", partText: "B52 fenni", qty: 1, lineDownAt: now - 30 * 60000, costPerHour: 9000, deadlineAt: now + 5 * 3600_000 });
  assert.equal(created.status, 201);
  await call("POST", `/api/requests/${created.json.request.id}/outreach`);
  b.sim.update({ jumpMinutes: 45 });
  const v = await call<RequestView>("GET", `/api/requests/${created.json.request.id}`);
  const st = v.json.request.status;
  assert.ok(["confirmed", "unfilled"].includes(st) || v.json.request.outreach!.waves.length > 1, `status ${st}`);
  assert.ok(v.json.request.outreach!.pings.some((p) => p.reply?.by === "sim" || p.status === "no-reply"));
});

test("stock import: preview reports all four outcomes; commit makes the part searchable", async () => {
  const { readFileSync } = await import("node:fs");
  const text = readFileSync(new URL("../../fixtures/messy-stock.csv", import.meta.url), "utf8");
  const prev = await call<{ report: { counts: Record<string, number>; rows: { row: number; partText: string; partId: string | null; qtyRaw: string; priceRaw: string; shelf: string; outcome: string; confirmedAt: number | null }[] } }>("POST", "/api/stock/import/preview", { holderId: "d-hingna-spares", text });
  for (const k of ["clean", "fixed", "needs-look", "rejected"]) assert.ok(prev.json.report.counts[k]! > 0, k);
  const rows = prev.json.report.rows.filter((r) => r.outcome === "clean" || r.outcome === "fixed").map((r) => ({ row: r.row, partText: r.partText, partId: r.partId, qtyRaw: r.qtyRaw, priceRaw: r.priceRaw, shelf: r.shelf, confirmedAt: r.confirmedAt }));
  const commit = await call<{ imported: number }>("POST", "/api/stock/import/commit", { holderId: "d-hingna-spares", rows });
  assert.ok(commit.json.imported >= 15);
  const now = b.store.clock.now;
  const search = await call<RequestView>("POST", "/api/requests", { factoryId: "f-tarang", partText: "E3Z-T81", qty: 1, lineDownAt: now - 10 * 60000, costPerHour: 15000, deadlineAt: now + 4 * 3600_000 });
  assert.equal(search.status, 201);
  assert.ok(search.json.options.some((o) => o.holderId === "d-hingna-spares"), "imported line is found");
});

test("restarting the server keeps requests and stock", async () => {
  const stockCount = b.store.stock.size;
  const reqCount = b.store.requests.size;
  b.store.close();
  b = boot(dbPath, { seedMs: SEED, startClock: false });
  assert.equal(b.store.stock.size, stockCount);
  assert.equal(b.store.requests.size, reqCount);
  const v = await call<RequestView>("GET", `/api/requests/${requestId}`);
  assert.equal(v.json.request.status, "running");
});
