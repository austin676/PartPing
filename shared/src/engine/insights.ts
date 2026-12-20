// Module 11: insights. Downtime and rupees saved against the area's usual wait, fill rate, median time to
// confirm, shortage heatmap by part family and area, idle stock by holder, and parts to pool as shared spares.
import { AREAS } from "../data/geography.ts";
import { FAMILIES, PART_BY_ID, partLabel } from "../data/catalogue.ts";
import type { Family, Holder, HolderKind, Outcome, StockLine } from "../types.ts";
import { DAY, startOfIstDay } from "../util/time.ts";

export interface InsightsFilter {
  from: number;
  to: number;
  areaId?: string | null;
  family?: Family | null;
}

export interface Insights {
  filter: InsightsFilter;
  totals: {
    requests: number;
    filled: number;
    fillRate: number;
    medianConfirmMin: number | null;
    medianDowntimeMin: number | null;
    downtimeSavedHours: number;
    rupeesSaved: number;
    liveRequests: number;
  };
  weekly: { weekStart: number; requests: number; filled: number; fillRate: number; savedRs: number; savedHours: number; medianConfirmMin: number | null }[];
  responseByKind: { kind: HolderKind; medianReplyMin: number | null; replyRate: number; pings: number }[];
  confirmHistogram: { bucket: string; count: number }[];
  heatmap: { families: Family[]; areas: string[]; cells: { family: Family; areaId: string; requests: number; unfilled: number; slow: number; score: number }[] };
  idleStock: { holderId: string; holderName: string; kind: HolderKind; valueRs: number; lines: number }[];
  pooled: { partId: string; label: string; family: Family; areaId: string; requests: number; factories: number; unfilledOrSlow: number; coverage: number; suggestQty: number; rationale: string }[];
}

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

const SLOW_MIN = 180;

export function computeInsights(outcomes: Outcome[], holders: Holder[], lines: StockLine[], filter: InsightsFilter, now: number): Insights {
  const hById = new Map(holders.map((h) => [h.id, h]));
  const sel = outcomes.filter(
    (o) => o.requestedAt >= filter.from && o.requestedAt <= filter.to && (!filter.areaId || o.areaId === filter.areaId) && (!filter.family || o.family === filter.family),
  );
  const filled = sel.filter((o) => o.filled);
  const confirmMins = filled.filter((o) => o.confirmedAt).map((o) => (o.confirmedAt! - o.requestedAt) / 60000);
  const savedHours = filled.reduce((a, o) => a + Math.max(0, o.usualWaitMinutes - o.downtimeMinutes) / 60, 0);
  const totals = {
    requests: sel.length,
    filled: filled.length,
    fillRate: sel.length ? filled.length / sel.length : 0,
    medianConfirmMin: median(confirmMins),
    medianDowntimeMin: median(filled.map((o) => o.downtimeMinutes)),
    downtimeSavedHours: Math.round(savedHours * 10) / 10,
    rupeesSaved: filled.reduce((a, o) => a + Math.max(0, o.savedRs), 0),
    liveRequests: sel.filter((o) => o.source === "live").length,
  };

  // weekly series (weeks starting Monday)
  const weekly: Insights["weekly"] = [];
  const startDay = startOfIstDay(filter.from);
  for (let w = startDay; w <= filter.to; w += 7 * DAY) {
    const ws = sel.filter((o) => o.requestedAt >= w && o.requestedAt < w + 7 * DAY);
    const wf = ws.filter((o) => o.filled);
    weekly.push({
      weekStart: w,
      requests: ws.length,
      filled: wf.length,
      fillRate: ws.length ? wf.length / ws.length : 0,
      savedRs: wf.reduce((a, o) => a + Math.max(0, o.savedRs), 0),
      savedHours: Math.round(wf.reduce((a, o) => a + Math.max(0, o.usualWaitMinutes - o.downtimeMinutes) / 60, 0) * 10) / 10,
      medianConfirmMin: median(wf.filter((o) => o.confirmedAt).map((o) => (o.confirmedAt! - o.requestedAt) / 60000)),
    });
  }

  // response by holder kind
  const kinds: HolderKind[] = ["dealer", "factory", "repair"];
  const responseByKind = kinds.map((kind) => {
    const pings = sel.flatMap((o) => o.pinged).filter((p) => hById.get(p.holderId)?.kind === kind);
    const replies = pings.filter((p) => p.replied && p.replyMinutes !== null);
    return { kind, medianReplyMin: median(replies.map((p) => p.replyMinutes!)), replyRate: pings.length ? replies.length / pings.length : 0, pings: pings.length };
  });

  const buckets: [string, number, number][] = [["< 5 min", 0, 5], ["5-10", 5, 10], ["10-20", 10, 20], ["20-40", 20, 40], ["40+", 40, Infinity]];
  const confirmHistogram = buckets.map(([bucket, lo, hi]) => ({ bucket, count: confirmMins.filter((m) => m >= lo && m < hi).length }));

  // shortage heatmap: family x area
  const areas = AREAS.filter((a) => a.kind !== "market").map((a) => a.id);
  const cells: Insights["heatmap"]["cells"] = [];
  for (const family of FAMILIES) {
    for (const areaId of areas) {
      const os = outcomes.filter((o) => o.requestedAt >= filter.from && o.requestedAt <= filter.to && o.family === family && o.areaId === areaId);
      const unfilled = os.filter((o) => !o.filled).length;
      const slow = os.filter((o) => o.filled && o.downtimeMinutes > SLOW_MIN).length;
      cells.push({ family, areaId, requests: os.length, unfilled, slow, score: os.length ? (unfilled + 0.5 * slow) / os.length : 0 });
    }
  }

  // idle stock value: not moved in 90+ days
  const idle = new Map<string, { valueRs: number; lines: number }>();
  for (const l of lines) {
    if (!l.partId || now - l.lastMovedAt < 90 * DAY) continue;
    const h = hById.get(l.holderId);
    if (!h || (filter.areaId && h.areaId !== filter.areaId)) continue;
    const p = PART_BY_ID[l.partId]!;
    if (filter.family && p.family !== filter.family) continue;
    const v = (l.qty ?? 1) * (l.price ?? p.price);
    const cur = idle.get(l.holderId) ?? { valueRs: 0, lines: 0 };
    idle.set(l.holderId, { valueRs: cur.valueRs + v, lines: cur.lines + 1 });
  }
  const idleStock = [...idle.entries()]
    .map(([holderId, v]) => ({ holderId, holderName: hById.get(holderId)!.name, kind: hById.get(holderId)!.kind, valueRs: Math.round(v.valueRs), lines: v.lines }))
    .sort((a, b) => b.valueRs - a.valueRs)
    .slice(0, 12);

  // pooled spares: a part asked for repeatedly by several factories in one area
  const groups = new Map<string, Outcome[]>();
  for (const o of sel) {
    const key = `${o.areaId}|${o.partId}`;
    const g = groups.get(key) ?? [];
    g.push(o);
    groups.set(key, g);
  }
  const spanDays = Math.max(7, (filter.to - filter.from) / DAY);
  const pooled: Insights["pooled"] = [];
  for (const [key, os] of groups) {
    const [areaId, partId] = key.split("|") as [string, string];
    const factories = new Set(os.map((o) => o.factoryId)).size;
    const unfilledOrSlow = os.filter((o) => !o.filled || o.downtimeMinutes > SLOW_MIN).length;
    if (os.length < 3 || factories < 2) continue;
    const p = PART_BY_ID[partId]!;
    const coverage = new Set(lines.filter((l) => l.partId === partId && hById.get(l.holderId)?.areaId === areaId).map((l) => l.holderId)).size;
    const perMonth = (os.length / spanDays) * 30;
    pooled.push({
      partId,
      label: partLabel(p),
      family: p.family,
      areaId,
      requests: os.length,
      factories,
      unfilledOrSlow,
      coverage,
      suggestQty: Math.max(2, Math.ceil(perMonth * 1.5)),
      rationale: `${os.length} requests from ${factories} factories; ${unfilledOrSlow} slow or unfilled; ${coverage} holder${coverage === 1 ? "" : "s"} in the area stock it`,
    });
  }
  pooled.sort((a, b) => b.unfilledOrSlow * 2 + b.requests - (a.unfilledOrSlow * 2 + a.requests) || a.partId.localeCompare(b.partId));

  return { filter, totals, weekly, responseByKind, confirmHistogram, heatmap: { families: FAMILIES, areas, cells }, idleStock, pooled: pooled.slice(0, 10) };
}
