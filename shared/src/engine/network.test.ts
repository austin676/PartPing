import { test } from "node:test";
import assert from "node:assert/strict";
import { computeInsights, median } from "./insights.ts";
import { growthCurve } from "./growth.ts";
import { DAY } from "../util/time.ts";
import { seed } from "./fixtures.test-helper.ts";

test("insights are populated from 120 days of history", () => {
  const s = seed();
  const ins = computeInsights(s.outcomes, s.holders, s.stock, { from: s.clock.now - 120 * DAY, to: s.clock.now }, s.clock.now);
  assert.ok(ins.totals.requests > 250);
  assert.ok(ins.totals.fillRate > 0.6 && ins.totals.fillRate < 0.98);
  assert.ok(ins.totals.rupeesSaved > 0);
  assert.ok(ins.totals.medianConfirmMin! > 0);
  assert.ok(ins.weekly.length >= 17);
  assert.ok(ins.heatmap.cells.some((c) => c.requests > 0));
  assert.ok(ins.idleStock.length > 0 && ins.idleStock[0]!.valueRs > 0);
  assert.ok(ins.pooled.length > 0);
  // filters narrow the set
  const hingna = computeInsights(s.outcomes, s.holders, s.stock, { from: s.clock.now - 120 * DAY, to: s.clock.now, areaId: "hingna" }, s.clock.now);
  assert.ok(hingna.totals.requests < ins.totals.requests && hingna.totals.requests > 0);
  const bearings = computeInsights(s.outcomes, s.holders, s.stock, { from: s.clock.now - 120 * DAY, to: s.clock.now, family: "bearing" }, s.clock.now);
  assert.ok(bearings.totals.requests > 0 && bearings.totals.requests < ins.totals.requests);
  assert.equal(median([3, 1, 2]), 2);
});

test("network-effect curve comes from the simulation and rises with network size", () => {
  const s = seed();
  const g = growthCurve(s.holders, s.stock, s.clock.now, 40);
  assert.equal(g.points.length, 70);
  for (let i = 1; i < g.points.length; i++) assert.ok(g.points[i]!.pFilled4h >= g.points[i - 1]!.pFilled4h - 1e-9, `falls at n=${i + 1}`);
  const first5 = g.points[4]!.pFilled4h;
  const all = g.points[69]!.pFilled4h;
  assert.ok(all > first5 + 0.25, `rises: ${first5} -> ${all}`);
  assert.equal(g.points[0]!.holderId, "f-vainganga");
  assert.deepEqual(g.points.slice(0, 5).map((p) => p.stage), [1, 1, 1, 1, 1]);
  assert.equal(g.stages.length, 5);
});
