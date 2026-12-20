import { test } from "node:test";
import assert from "node:assert/strict";
import { rankOptions, type RankInput } from "./rank.ts";
import { applyReply, parseReply, queueFromOptions, startOutreach, tickOutreach, RESERVE_MS } from "./outreach.ts";
import { buildFallback } from "./fallback.ts";
import { learn, initialStats } from "./learning.ts";
import { validateIntake } from "./intake.ts";
import { urgencyOf } from "./urgency.ts";
import { HOUR, MIN, istTime } from "../util/time.ts";
import { holderMap, seed } from "./fixtures.test-helper.ts";
import { advanceClock, demoStart, nextShiftEnd, setClock } from "./clock.ts";

const NOW = istTime(2026, 12, 21, 10, 35);
const LINE_DOWN = istTime(2026, 12, 21, 8, 10);
const SHIFT_END = istTime(2026, 12, 21, 14, 0);

function input(mode: RankInput["mode"]): RankInput {
  const hs = holderMap();
  return {
    request: { id: "r-test", partId: "brg-gen-6205-2rs", qty: 1, lineDownAt: LINE_DOWN, costPerHour: 18000, deadlineAt: SHIFT_END },
    factory: hs.get("f-vainganga")!,
    holders: hs,
    lines: seed().stock,
    now: NOW,
    mode,
  };
}

test("acceptance scenario: 6205-2RS at Hingna returns 3+ options incl. a brand equivalent, and filtered reasons", () => {
  const r = rankOptions(input("fastest"));
  assert.ok(r.options.length >= 3);
  assert.ok(r.options.slice(0, 12).some((o) => o.brand !== null), "an equivalent brand is offered");
  for (const o of r.options) {
    assert.ok(o.outlook.expectedMinutes > 0 && o.outlook.pInTime > 0 && o.outlook.pInTime <= 1);
    assert.ok(o.fit === "exact" || o.fit === "caveat");
  }
  assert.equal(new Set(r.options.map((o) => o.holderId)).size, r.options.length, "one option per holder");
  const codes = new Set(r.filtered.map((f) => f.reasonCode));
  assert.ok(codes.has("low-confidence") && codes.has("no-fit"), `codes ${[...codes]}`);
  for (const f of r.filtered) assert.ok(f.reason.length > 10);
});

test("ranking preference reorders options and can change the top one", () => {
  const fastest = rankOptions(input("fastest")).options;
  const certain = rankOptions(input("certain")).options;
  const cost = rankOptions(input("cost")).options;
  const exact = rankOptions(input("exact")).options;
  assert.notDeepEqual(fastest.map((o) => o.id), certain.map((o) => o.id));
  const tops = new Set([fastest[0]!.id, certain[0]!.id, cost[0]!.id]);
  assert.ok(tops.size >= 2, "top option changes for some preference");
  assert.ok(exact.every((o) => o.fit === "exact"));
  for (let i = 1; i < certain.length; i++) assert.ok(certain[i - 1]!.outlook.pInTime >= certain[i]!.outlook.pInTime);
});

test("outreach: waves, decline and timeout start the next wave; yes confirms and cancels", () => {
  const options = rankOptions(input("fastest")).options;
  const req = { id: "r-test", costPerHour: 18000, deadlineAt: SHIFT_END };
  let s = startOutreach(req, queueFromOptions(options), NOW).state;
  assert.equal(s.waveSize, 4, "critical urgency gives waves of 4");
  assert.equal(s.waves.length, 1);
  assert.equal(s.pings.length, 4);
  // everyone in wave 1 declines -> wave 2 starts
  for (const p of s.pings) s = applyReply(s, p.id, { answer: "no", by: "holder" }, "brg-gen-6205-2rs", 1, NOW + MIN).state;
  s = tickOutreach(s, req.id, NOW + 2 * MIN).state;
  assert.equal(s.waves.length, 2);
  assert.equal(s.waves[0]!.closedReason, "all declined");
  // nobody answers wave 2 -> timeout -> wave 3
  s = tickOutreach(s, req.id, NOW + 2 * MIN + s.timeoutMin * MIN + 1).state;
  assert.equal(s.waves.length, 3);
  assert.ok(s.pings.filter((p) => p.wave === 2).every((p) => p.status === "no-reply"));
  // a yes in wave 3 confirms and cancels the rest
  const w3 = s.pings.filter((p) => p.wave === 3);
  const step = applyReply(s, w3[0]!.id, { answer: "yes", qty: 2, price: 450, by: "holder" }, "brg-gen-6205-2rs", 1, NOW + 20 * MIN);
  s = step.state;
  assert.equal(s.confirmedPingId, w3[0]!.id);
  assert.ok(s.pings.filter((p) => p.wave === 3 && p.id !== w3[0]!.id).every((p) => p.status === "cancelled"));
  assert.ok(step.events.some((e) => e.kind === "confirmed"));
  assert.equal(RESERVE_MS, 2 * HOUR);
  // no duplicate holders across waves
  assert.equal(new Set(s.pings.map((p) => p.holderId)).size, s.pings.length);
});

test("an offered equivalent that does not fit counts as no", () => {
  const options = rankOptions(input("fastest")).options;
  let s = startOutreach({ id: "r", costPerHour: 5000, deadlineAt: NOW + 10 * HOUR }, queueFromOptions(options), NOW).state;
  assert.equal(s.waveSize, 2);
  s = applyReply(s, s.pings[0]!.id, { answer: "equivalent", partText: "6206 2RS", by: "holder" }, "brg-gen-6205-2rs", 1, NOW).state;
  assert.equal(s.pings[0]!.status, "no");
  s = applyReply(s, s.pings[1]!.id, { answer: "equivalent", partText: "6205 ZZ", by: "holder" }, "brg-gen-6205-2rs", 1, NOW).state;
  assert.equal(s.pings[1]!.status, "equivalent");
});

test("text replies are parsed", () => {
  const y = parseReply("YES 2 450");
  assert.deepEqual([y.answer, y.qty, y.price], ["yes", 2, 450]);
  assert.deepEqual([parseReply("haan 1 @ 520").qty, parseReply("haan 1 @ 520").price], [1, 520]);
  assert.equal(parseReply("Y 3 rs 400").price, 400);
  assert.equal(parseReply("no").answer, "no");
  assert.equal(parseReply("nahi").answer, "no");
  const eq = parseReply("have 6205 ZZ");
  assert.equal(eq.answer, "equivalent");
  assert.equal(eq.partId, "brg-gen-6205-zz");
  assert.equal(parseReply("what?").answer, "unknown");
});

test("urgency grows wave size", () => {
  assert.equal(urgencyOf({ costPerHour: 18000, deadlineAt: NOW + 8 * HOUR }, NOW).waveSize, 4);
  assert.equal(urgencyOf({ costPerHour: 9000, deadlineAt: NOW + 8 * HOUR }, NOW).waveSize, 3);
  assert.equal(urgencyOf({ costPerHour: 5000, deadlineAt: NOW + 8 * HOUR }, NOW).waveSize, 2);
});

test("fallback offers caveat equivalents, repair, workaround and an out-of-area dealer", () => {
  const hs = holderMap();
  const options = rankOptions(input("fastest")).options;
  const fb = buildFallback({ partId: "brg-gen-6205-2rs", factory: hs.get("f-vainganga")!, holders: [...hs.values()], options, now: NOW });
  assert.ok(fb.equivalents.length > 0 && fb.equivalents.every((e) => e.caveat.length > 0));
  assert.ok(fb.repair.length > 0);
  assert.ok(fb.workaround.length > 20);
  assert.ok(fb.outOfArea.hours > 1);
});

test("learning moves accuracy, reply rate and response time by moving average", () => {
  const h = holderMap().get("d-wanadongri")!;
  const s0 = initialStats(h, NOW);
  const good = learn(s0, { replied: true, replyMinutes: 2, saidYes: true, hadIt: true, filled: true, family: "bearing" }, NOW).stats;
  const bad = learn(s0, { replied: true, replyMinutes: 30, saidYes: true, hadIt: false, filled: false, family: "bearing" }, NOW).stats;
  assert.ok(good.accuracyEma > s0.accuracyEma && bad.accuracyEma < s0.accuracyEma);
  assert.ok(good.responseMinEma < s0.responseMinEma && bad.responseMinEma > s0.responseMinEma);
  assert.equal(good.demandByFamily.bearing, 1);
  const silent = learn(s0, { replied: false, replyMinutes: null, saidYes: false, hadIt: null, filled: false, family: "bearing" }, NOW).stats;
  assert.ok(silent.replyRateEma < s0.replyRateEma);
});

test("intake returns typed inline errors", () => {
  const factories = holderMap();
  const ok = validateIntake({ factoryId: "f-vainganga", partText: "6205 2rs", qty: 1, lineDownAt: LINE_DOWN, costPerHour: 18000, deadlineAt: SHIFT_END }, { now: NOW, factories });
  assert.equal(ok.ok, true);
  const bad = validateIntake({ factoryId: "f-vainganga", partText: "", qty: 0, lineDownAt: NOW + HOUR, costPerHour: 100, deadlineAt: NOW - HOUR }, { now: NOW, factories });
  assert.equal(bad.ok, false);
  if (!bad.ok) {
    const fields = bad.errors.map((e) => e.field).sort();
    assert.deepEqual(fields, ["costPerHour", "deadlineAt", "lineDownAt", "partText", "qty"]);
    assert.ok(bad.errors.find((e) => e.field === "lineDownAt")!.message.includes("future"));
  }
  const dealer = validateIntake({ factoryId: "d-itwari-brg", partText: "6205", qty: 1, lineDownAt: LINE_DOWN, costPerHour: 18000, deadlineAt: SHIFT_END }, { now: NOW, factories });
  assert.equal(dealer.ok, false);
});

test("simulation clock advances only while playing, at the chosen speed", () => {
  const c = { now: NOW, playing: true, speed: 10 };
  assert.equal(advanceClock(c, 1000).now, NOW + 10_000);
  assert.equal(advanceClock({ ...c, playing: false }, 1000).now, NOW);
  assert.equal(setClock(c, { speed: 7 }).speed, 10, "only 1x/10x/60x allowed");
  assert.equal(setClock(c, { speed: 60 }).speed, 60);
  assert.equal(demoStart(istTime(2026, 12, 20, 9, 0)), istTime(2026, 12, 21, 10, 35), "Sunday seeds move to Monday");
  assert.equal(nextShiftEnd([840, 1320], NOW), SHIFT_END);
});
