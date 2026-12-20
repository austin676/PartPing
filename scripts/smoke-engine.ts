// Quick engine smoke run: node scripts/smoke-engine.ts
import { buildSeed, CATALOGUE, identify, rankOptions, istTime, demoStart, fmtTime, fmtDuration, growthCurve, computeInsights, DAY, PART_BY_ID } from "../shared/src/index.ts";

const t0 = performance.now();
const seed = buildSeed(istTime(2026, 12, 20, 12, 0));
const t1 = performance.now();
console.log(`seed ${Math.round(t1 - t0)} ms: holders ${seed.holders.length}, parts ${CATALOGUE.length}, lines ${seed.stock.length}, outcomes ${seed.outcomes.length}`);
const matched = seed.stock.filter((l) => l.partId).length;
console.log(`matched lines ${matched}/${seed.stock.length}`);
console.log("clock", new Date(seed.clock.now).toISOString(), fmtTime(seed.clock.now));
for (const q of ["6205 2rs", "6205-2RS1", "6205DDU", "skf 6205 2rsh", "62O5 zz", "B-52 fenni belt", "LC1D18", "e3z d61", "oil seal 35x52x7", "MY2N 24", "dsnu 25 100"]) {
  const id = identify(q);
  console.log(q.padEnd(20), "->", id.partId, id.confidence, id.matchedOn, "eq:", id.equivalents.length);
}
const holders = new Map(seed.holders.map((h) => [h.id, h]));
const factory = holders.get("f-vainganga")!;
const now = seed.clock.now;
const p = istTime(2026, 12, 21, 8, 10);
const t2 = performance.now();
const res = rankOptions({
  request: { id: "r-test", partId: "brg-gen-6205-2rs", qty: 1, lineDownAt: p, costPerHour: 18000, deadlineAt: istTime(2026, 12, 21, 14, 0) },
  factory,
  holders,
  lines: seed.stock,
  now,
  mode: "fastest",
});
console.log(`rank ${Math.round(performance.now() - t2)} ms`);
for (const o of res.options) console.log(o.rank, o.holderName.padEnd(34), (o.brand ?? "") + " " + o.mpn, o.fit, "P", o.outlook.pInTime, "E", o.outlook.expectedMinutes, o.mode, "fresh", o.freshness.p);
for (const f of res.filtered) console.log("  x", f.holderName.padEnd(34), f.mpn, f.reasonCode, f.reason);
const t3 = performance.now();
const g = growthCurve(seed.holders, seed.stock, now);
console.log(`growth ${Math.round(performance.now() - t3)} ms`, g.points.filter((_, i) => i % 6 === 0 || i === g.points.length - 1).map((x) => `${x.n}:${x.pFilled4h}`).join(" "));
const ins = computeInsights(seed.outcomes, seed.holders, seed.stock, { from: now - 120 * DAY, to: now }, now);
console.log("insights", JSON.stringify(ins.totals), ins.pooled.slice(0, 3).map((x) => x.label + " " + x.areaId));
void demoStart; void fmtDuration; void PART_BY_ID;
