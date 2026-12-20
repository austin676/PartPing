// Module 10: learning. After each request, update each pinged holder's response time, reply rate,
// stock accuracy (said yes and had it?) and demand by part family, using exponential moving averages.
import type { Family, Holder, HolderStats, Outcome } from "../types.ts";

export const ALPHA = 0.25;
const ema = (prev: number, x: number, a = ALPHA) => prev + a * (x - prev);
const r3 = (x: number) => Math.round(x * 1000) / 1000;

export function initialStats(h: Pick<Holder, "habits">, now: number): HolderStats {
  return {
    pings: 0,
    replies: 0,
    yes: 0,
    hadIt: 0,
    fills: 0,
    responseMinEma: h.habits.medianReplyMin,
    accuracyEma: h.habits.accuracy,
    replyRateEma: h.habits.replyRate,
    demandByFamily: {},
    lastUpdatedAt: now,
  };
}

export interface PingOutcome {
  replied: boolean;
  replyMinutes: number | null;
  saidYes: boolean;
  /** null when it never got to a pickup */
  hadIt: boolean | null;
  filled: boolean;
  family: Family;
}

export interface StatChange {
  field: "responseMinEma" | "accuracyEma" | "replyRateEma";
  before: number;
  after: number;
  text: string;
}

export function learn(stats: HolderStats, o: PingOutcome, now: number): { stats: HolderStats; changes: StatChange[] } {
  const s: HolderStats = { ...stats, demandByFamily: { ...stats.demandByFamily } };
  const changes: StatChange[] = [];
  s.pings += 1;
  const rrBefore = s.replyRateEma;
  s.replyRateEma = r3(ema(s.replyRateEma, o.replied ? 1 : 0));
  changes.push({ field: "replyRateEma", before: rrBefore, after: s.replyRateEma, text: o.replied ? "Answered the ping" : "Did not answer in time" });
  if (o.replied && o.replyMinutes !== null) {
    s.replies += 1;
    const before = s.responseMinEma;
    s.responseMinEma = Math.round(ema(s.responseMinEma, Math.max(0.5, o.replyMinutes)) * 10) / 10;
    changes.push({ field: "responseMinEma", before, after: s.responseMinEma, text: `Replied in ${Math.round(o.replyMinutes)} min` });
  }
  if (o.saidYes && o.hadIt !== null) {
    s.yes += 1;
    if (o.hadIt) s.hadIt += 1;
    const before = s.accuracyEma;
    s.accuracyEma = r3(ema(s.accuracyEma, o.hadIt ? 1 : 0));
    changes.push({ field: "accuracyEma", before, after: s.accuracyEma, text: o.hadIt ? "Said yes and the part was there" : "Said yes but the part was not there" });
  }
  if (o.filled) s.fills += 1;
  s.demandByFamily[o.family] = (s.demandByFamily[o.family] ?? 0) + 1;
  s.lastUpdatedAt = now;
  return { stats: s, changes };
}

/** Replay a list of outcomes (oldest first) into holder stats. */
export function replay(holders: Holder[], outcomes: Outcome[], now: number): Map<string, HolderStats> {
  const stats = new Map<string, HolderStats>(holders.map((h) => [h.id, initialStats(h, now)]));
  const sorted = [...outcomes].sort((a, b) => a.requestedAt - b.requestedAt);
  for (const o of sorted) {
    for (const p of o.pinged) {
      const cur = stats.get(p.holderId);
      if (!cur) continue;
      const { stats: next } = learn(cur, { replied: p.replied, replyMinutes: p.replyMinutes, saidYes: p.saidYes, hadIt: p.hadIt, filled: o.holderId === p.holderId && o.filled, family: o.family }, o.requestedAt);
      stats.set(p.holderId, next);
    }
  }
  return stats;
}
