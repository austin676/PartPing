import { test } from "node:test";
import assert from "node:assert/strict";
import { freshness } from "./freshness.ts";
import { outlook, type OutlookInput } from "./outlook.ts";
import { openState, reach, travel } from "./reach.ts";
import { contour, fieldAt, travelField } from "./isochrone.ts";
import { convolve, lognormalPmf, mean, pointPmf, cdfAt } from "../util/dist.ts";
import { DAY, HOUR, istTime } from "../util/time.ts";
import { holderMap, seed } from "./fixtures.test-helper.ts";
import { MAP_BOUNDS } from "../data/geography.ts";

const NOW = istTime(2026, 12, 21, 10, 35);

test("convolution adds means and conserves mass", () => {
  const a = lognormalPmf(20, 0.3);
  const b = lognormalPmf(40, 0.3);
  const c = convolve(a, b);
  assert.ok(Math.abs(mean(c) - (mean(a) + mean(b))) < 1.5);
  assert.ok(Math.abs(c.reduce((x, y) => x + y, 0) - 1) < 1e-6);
  assert.equal(cdfAt(pointPmf(30), 27), 0);
  assert.equal(cdfAt(pointPmf(30), 30), 1);
});

test("freshness falls with age, paper ledgers and poor track record; factors explain it", () => {
  const h = holderMap().get("d-wanadongri")!;
  const line = { partId: "brg-gen-6205-2rs", qty: 4, qtyRaw: "4", qtyApprox: false, condition: "new" as const };
  const fresh = freshness({ line: { ...line, lastConfirmedAt: NOW - DAY }, holder: h, now: NOW });
  const old = freshness({ line: { ...line, lastConfirmedAt: NOW - 200 * DAY }, holder: h, now: NOW });
  assert.ok(fresh.p > old.p);
  const paper = freshness({ line: { ...line, lastConfirmedAt: NOW - DAY }, holder: { ...h, stockStyle: "paper" }, now: NOW });
  assert.ok(paper.p < fresh.p);
  const liar = freshness({ line: { ...line, lastConfirmedAt: NOW - DAY }, holder: { ...h, stats: { ...h.stats, accuracyEma: 0.4 } }, now: NOW });
  assert.ok(liar.p < fresh.p);
  assert.ok(old.factors.find((f) => f.key === "age")!.impactPp < 0);
  const short = freshness({ line: { ...line, qty: 1, lastConfirmedAt: NOW }, holder: h, now: NOW, qtyNeeded: 2 });
  assert.ok(short.p < 0.5);
});

test("reach: rush hour is slower than night; closed holders give a reason", () => {
  const hs = holderMap();
  const f = hs.get("f-vainganga")!;
  const itwari = hs.get("d-itwari-brg")!;
  const rush = travel(f, itwari, 18.5, "tempo").minutes;
  const night = travel(f, itwari, 2, "tempo").minutes;
  assert.ok(rush > night * 1.2, `rush ${rush} night ${night}`);
  const near = travel(f, hs.get("d-wanadongri")!, 11, "bike").minutes;
  assert.ok(near < travel(f, itwari, 11, "bike").minutes);
  const early = openState(itwari, istTime(2026, 12, 21, 7, 0));
  assert.equal(early.open, false);
  assert.match(early.reason!, /opens at/);
  const r = reach({ holder: itwari, factory: f, now: NOW, partId: "brg-gen-6205-2rs" });
  assert.equal(r.modes.length, 3);
  assert.ok(r.route.length >= 2);
});

test("isochrones follow roads: equal minutes reach further along the highway", () => {
  const f = holderMap().get("f-vainganga")!;
  const field = travelField(f, 11, "bike", 56);
  const rings = contour(field, 30);
  assert.ok(rings.length >= 1);
  for (const line of rings) for (const p of line) assert.ok(p.x >= MAP_BOUNDS.minX - 0.01 && p.x <= MAP_BOUNDS.maxX + 0.01);
  // a point on the Hingna road east of the factory is closer in time than one the same distance off-road
  const onRoad = fieldAt(field, { x: f.x + 4, y: f.y + 0.6 });
  const offRoad = fieldAt(field, { x: f.x, y: f.y - 4 });
  assert.ok(onRoad < offRoad, `on road ${onRoad} off road ${offRoad}`);
});

test("outlook: P(in time) grows with deadline and never exceeds P(success)", () => {
  const base: OutlookInput = {
    now: NOW, deadlineAt: NOW + 3 * HOUR, lineDownAt: NOW - 2 * HOUR, costPerHour: 18000, usualWaitMinutes: 390,
    replyRate: 0.9, replyMedianMin: 6, replySigma: 0.5, onShelfP: 0.85, travelMedianMin: 40, travelSigma: 0.3, fitMinutes: 50,
    fit: "exact", condition: "new", timeoutMin: 8,
  };
  const a = outlook(base);
  const b = outlook({ ...base, deadlineAt: NOW + 6 * HOUR });
  const c = outlook({ ...base, deadlineAt: NOW + 70 * 60000 });
  assert.ok(b.pInTime >= a.pInTime && a.pInTime > c.pInTime);
  assert.ok(b.pInTime <= b.pSuccess + 1e-9);
  assert.ok(a.p10 <= a.p50 && a.p50 <= a.p90);
  assert.ok(a.factors.some((f) => f.key === "travel" && f.impactPp <= 0));
  const caveat = outlook({ ...base, fit: "caveat" });
  assert.ok(caveat.p50 > a.p50);
  assert.ok(a.savesRs > 0, "saves money against the usual wait");
});

test("seed is deterministic and the right size", () => {
  const s = seed();
  assert.equal(s.holders.length, 70);
  assert.equal(s.holders.filter((h) => h.kind === "factory").length, 30);
  assert.equal(s.holders.filter((h) => h.kind === "dealer").length, 25);
  assert.equal(s.holders.filter((h) => h.kind === "repair").length, 15);
  assert.ok(s.stock.length >= 3200 && s.stock.length <= 3900, `stock ${s.stock.length}`);
  const messy = s.stock.filter((l) => l.qty === null || l.qtyApprox).length;
  assert.ok(messy > 150, "stock is deliberately messy");
  assert.ok(s.stock.some((l) => l.partId === null), "some lines are not catalogue parts");
  const oldest = Math.max(...s.stock.map((l) => (s.clock.now - l.lastConfirmedAt) / DAY));
  assert.ok(oldest > 200 && oldest <= 245);
  assert.ok(s.outcomes.length > 250);
  const days = (s.clock.now - Math.min(...s.outcomes.map((o) => o.requestedAt))) / DAY;
  assert.ok(days > 110 && days <= 121);
  for (const h of s.holders) assert.match(h.contact.phone, /^\+91 555/);
});
