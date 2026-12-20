// Module 7: rank. Builds options from stock lines of the wanted part and its equivalents, filters out
// those that miss the deadline, sit below a confidence floor, don't fit, are short or closed (with reasons),
// and ranks the rest by the chosen preference.
import { AREA_BY_ID } from "../data/geography.ts";
import { CATALOGUE, PART_BY_ID, partLabel } from "../data/catalogue.ts";
import type { FilteredOption, Holder, Part, RankMode, SearchOption, StockLine } from "../types.ts";
import { fmtDuration } from "../util/time.ts";
import { freshness } from "./freshness.ts";
import { equivalentsOf, fitBetween } from "./identify.ts";
import { outlook } from "./outlook.ts";
import { PICKUP_LABEL, reach } from "./reach.ts";
import { urgencyOf } from "./urgency.ts";

export const CONFIDENCE_FLOOR = 0.3;
export const MIN_P_IN_TIME = 0.05;

export interface RankRequest {
  id: string;
  partId: string;
  qty: number;
  lineDownAt: number;
  costPerHour: number;
  deadlineAt: number;
}

export interface RankInput {
  request: RankRequest;
  factory: Holder;
  holders: Map<string, Holder>;
  lines: StockLine[];
  now: number;
  mode: RankMode;
  /** holders that already said no / did not reply for this request */
  excludeHolders?: Map<string, string>;
}

export interface RankResult {
  options: SearchOption[];
  filtered: FilteredOption[];
  usualWaitMinutes: number;
  partIds: string[];
  nearMissIds: string[];
}

/** Parts that look related but do not fit: same bore in another series, neighbouring sizes, other thread. */
export function nearMisses(partId: string): string[] {
  const p = PART_BY_ID[partId];
  if (!p) return [];
  const fits = new Set([partId, ...equivalentsOf(partId).map((e) => e.partId)]);
  const out: Part[] = [];
  if (p.family === "bearing") {
    const d = String(p.spec["designation"]);
    const series = d.slice(0, 2);
    const size = Number(d.slice(2));
    const want = new Set([`${series}${String(size + 1).padStart(2, "0")}`, `${series}${String(size - 1).padStart(2, "0")}`, `${series === "62" ? "63" : "62"}${d.slice(2)}`, `60${d.slice(2)}`]);
    for (const q of CATALOGUE) if (q.family === "bearing" && want.has(String(q.spec["designation"])) && q.spec["seal"] === p.spec["seal"]) out.push(q);
  } else if (p.family === "v-belt") {
    const len = Number(p.spec["length"]);
    for (const q of CATALOGUE)
      if (q.family === "v-belt" && q.spec["section"] === p.spec["section"] && Math.abs(Number(q.spec["length"]) - len) >= 2 && Math.abs(Number(q.spec["length"]) - len) <= 3) out.push(q);
  } else {
    for (const q of CATALOGUE) if (q.family === p.family && q.id !== p.id && !fits.has(q.id) && q.brand === p.brand) out.push(q);
  }
  return out.filter((q) => !fits.has(q.id)).slice(0, 12).map((q) => q.id);
}

function noFitReason(wanted: Part, got: Part): string {
  if (wanted.family === "bearing" && got.family === "bearing") {
    const [wb, wo, ww] = [wanted.spec["bore"], wanted.spec["od"], wanted.spec["width"]];
    const [gb, go, gw] = [got.spec["bore"], got.spec["od"], got.spec["width"]];
    if (wb === gb) return `${got.mpn}: same ${gb} mm bore but ${go}x${gw} mm outside; will not fit a ${wo}x${ww} mm housing`;
    return `${got.mpn}: ${gb} mm bore, shaft is ${wb} mm`;
  }
  if (wanted.family === "v-belt") return `${got.mpn}: ${Math.abs(Number(got.spec["length"]) - Number(wanted.spec["length"]))} sizes off; beyond normal take-up travel`;
  return `${partLabel(got)}: different specification, not interchangeable with ${partLabel(wanted)}`;
}

export function rankOptions(input: RankInput): RankResult {
  const { request, factory, holders, lines, now, mode } = input;
  const wanted = PART_BY_ID[request.partId];
  const area = AREA_BY_ID[factory.areaId];
  const usualWaitMinutes = (area?.usualWaitHours ?? 6) * 60;
  if (!wanted) return { options: [], filtered: [], usualWaitMinutes, partIds: [], nearMissIds: [] };
  const urgency = urgencyOf(request, now);
  const equivalents = equivalentsOf(request.partId);
  const partIds = [request.partId, ...equivalents.map((e) => e.partId)];
  const nearMissIds = nearMisses(request.partId);
  const fitSet = new Set(partIds);
  const nearSet = new Set(nearMissIds);

  const options: SearchOption[] = [];
  const filtered: FilteredOption[] = [];
  const bestPerHolderPart = new Map<string, StockLine>();

  for (const line of lines) {
    if (!line.partId || line.holderId === factory.id) continue;
    if (!fitSet.has(line.partId) && !nearSet.has(line.partId)) continue;
    const key = `${line.holderId}|${line.partId}`;
    const prev = bestPerHolderPart.get(key);
    const usable = (l: StockLine) => (l.qty ?? 1) - (l.reservedUntil && l.reservedUntil > now && l.reservedFor !== request.id ? l.reservedQty : 0);
    if (!prev || usable(line) > usable(prev) || (usable(line) === usable(prev) && line.lastConfirmedAt > prev.lastConfirmedAt)) bestPerHolderPart.set(key, line);
  }

  for (const line of bestPerHolderPart.values()) {
    const holder = holders.get(line.holderId);
    if (!holder) continue;
    const part = PART_BY_ID[line.partId!]!;
    const base = { id: line.id, holderId: holder.id, holderName: holder.name, holderKind: holder.kind, partId: part.id, mpn: part.mpn };
    if (nearSet.has(part.id)) {
      filtered.push({ ...base, reasonCode: "no-fit", reason: noFitReason(wanted, part) });
      continue;
    }
    const excluded = input.excludeHolders?.get(holder.id);
    if (excluded) {
      filtered.push({ ...base, reasonCode: "already-declined", reason: excluded });
      continue;
    }
    const fit = fitBetween(request.partId, part.id);
    if (fit.fit === "no") continue;
    if (mode === "exact" && fit.fit !== "exact") {
      filtered.push({ ...base, reasonCode: "not-exact", reason: `Fits with a caveat; hidden by "Exact part only"` });
      continue;
    }
    const reserved = line.reservedUntil && line.reservedUntil > now && line.reservedFor !== request.id ? line.reservedQty : 0;
    const qtyAvail = line.qty === null ? null : line.qty - reserved;
    if (qtyAvail !== null && qtyAvail < request.qty) {
      filtered.push({
        ...base,
        reasonCode: reserved > 0 ? "reserved" : "short-qty",
        reason: reserved > 0 ? `Reserved for another line down until later; ${Math.max(0, qtyAvail)} free` : `Has ${line.qty}, need ${request.qty}`,
      });
      continue;
    }
    const r = reach({ holder, factory, now, partId: part.id });
    if (!r.open) {
      filtered.push({ ...base, reasonCode: "closed", reason: r.closedReason ?? "Closed" });
      continue;
    }
    const fr = freshness({ line: { ...line, qty: qtyAvail }, holder, now, qtyNeeded: request.qty });
    if (fr.p < CONFIDENCE_FLOOR) {
      const days = Math.round(fr.daysSinceConfirmed);
      filtered.push({
        ...base,
        reasonCode: "low-confidence",
        reason: `${Math.round(fr.p * 100)}% chance it is on the shelf: last confirmed ${days} days ago${holder.stockStyle === "paper" ? " in a paper ledger" : ""}`,
      });
      continue;
    }
    if (!r.best) {
      filtered.push({ ...base, reasonCode: "closed", reason: "No pickup option available" });
      continue;
    }
    // choose the pickup mode with the best expected time
    let best: { mode: SearchOption["mode"]; o: ReturnType<typeof outlook>; cost: number } | null = null;
    for (const m of r.modes) {
      if (!m.available) continue;
      const o = outlook({
        now,
        deadlineAt: request.deadlineAt,
        lineDownAt: request.lineDownAt,
        costPerHour: request.costPerHour,
        usualWaitMinutes,
        replyRate: holder.stats.replyRateEma,
        replyMedianMin: holder.stats.responseMinEma,
        replySigma: holder.habits.replySigma,
        onShelfP: fr.p,
        travelMedianMin: m.minutes,
        travelSigma: m.sigma,
        fitMinutes: part.fitMinutes,
        fit: fit.fit,
        condition: line.condition,
        timeoutMin: urgency.timeoutMin,
      });
      if (!best || o.expectedMinutes < best.o.expectedMinutes) best = { mode: m.mode, o, cost: m.costRs };
    }
    if (!best) continue;
    if (best.o.pInTime < MIN_P_IN_TIME) {
      const slack = (request.deadlineAt - now) / 60000;
      const lowYes = best.o.pSuccess < 0.25 && best.o.p50 < slack;
      filtered.push({
        ...base,
        reasonCode: "misses-deadline",
        reason:
          slack <= 0
            ? "Deadline has passed"
            : lowYes
              ? `Only ${Math.round(best.o.pSuccess * 100)}% chance of a usable yes (answers ${Math.round(holder.stats.replyRateEma * 100)}% of pings): ${Math.round(best.o.pInTime * 100)}% in time`
              : `Median restart in ${fmtDuration(best.o.p50)}; deadline in ${fmtDuration(slack)} (${Math.round(best.o.pInTime * 100)}% in time)`,
      });
      continue;
    }
    const unitPrice = line.price ?? Math.round(part.price * 1.1);
    options.push({
      id: line.id,
      holderId: holder.id,
      holderName: holder.name,
      holderKind: holder.kind,
      holderSubtype: holder.subtype,
      areaId: holder.areaId,
      stockLineId: line.id,
      partId: part.id,
      mpn: part.mpn,
      brand: part.brand,
      partName: part.name,
      fit: fit.fit,
      caveat: fit.caveat,
      qtyAvailable: qtyAvail,
      qtyRaw: line.qtyRaw,
      qtyApprox: line.qtyApprox,
      price: line.price,
      condition: line.condition,
      lastConfirmedAt: line.lastConfirmedAt,
      reliability: Math.round(holder.stats.accuracyEma * holder.stats.replyRateEma * 100) / 100,
      replyMinutes: Math.round(holder.stats.responseMinEma),
      replyRate: holder.stats.replyRateEma,
      freshness: fr,
      reach: r,
      mode: best.mode,
      outlook: best.o,
      totalCostRs: Math.round(unitPrice * request.qty + best.cost + best.o.expectedLossRs),
      rank: 0,
      alsoHas: [],
    });
  }

  // one option per holder (a holder is pinged once): keep their best line under this preference
  sortOptions(options, mode);
  const perHolder = new Map<string, SearchOption>();
  for (const o of options) {
    const kept = perHolder.get(o.holderId);
    if (!kept) perHolder.set(o.holderId, o);
    else kept.alsoHas.push(`${o.brand ? `${o.brand} ` : ""}${o.mpn}`);
  }
  const deduped = sortOptions([...perHolder.values()], mode);

  // filtered: one entry per holder and reason; near misses capped to the closest few
  const seen = new Set<string>();
  const keptHolders = new Set(deduped.map((o) => o.holderId));
  let noFit = 0;
  const outFiltered: FilteredOption[] = [];
  for (const f of filtered) {
    const key = `${f.holderId}|${f.reasonCode}`;
    if (seen.has(key)) continue;
    if (f.reasonCode !== "no-fit" && keptHolders.has(f.holderId)) continue;
    if (f.reasonCode === "no-fit" && ++noFit > 6) continue;
    seen.add(key);
    outFiltered.push(f);
  }
  const ORDER: FilteredOption["reasonCode"][] = ["misses-deadline", "low-confidence", "short-qty", "reserved", "closed", "no-fit", "not-exact", "already-declined"];
  outFiltered.sort((a, b) => ORDER.indexOf(a.reasonCode) - ORDER.indexOf(b.reasonCode) || a.holderName.localeCompare(b.holderName));
  return { options: deduped, filtered: outFiltered, usualWaitMinutes, partIds, nearMissIds };
}

export function sortOptions(options: SearchOption[], mode: RankMode): SearchOption[] {
  const cmp: Record<RankMode, (a: SearchOption, b: SearchOption) => number> = {
    fastest: (a, b) => a.outlook.expectedMinutes - b.outlook.expectedMinutes || b.outlook.pInTime - a.outlook.pInTime,
    certain: (a, b) => b.outlook.pInTime - a.outlook.pInTime || a.outlook.expectedMinutes - b.outlook.expectedMinutes,
    cost: (a, b) => a.totalCostRs - b.totalCostRs || a.outlook.expectedMinutes - b.outlook.expectedMinutes,
    exact: (a, b) => a.outlook.expectedMinutes - b.outlook.expectedMinutes,
  };
  options.sort((a, b) => cmp[mode](a, b) || a.id.localeCompare(b.id));
  options.forEach((o, i) => (o.rank = i + 1));
  return options;
}

export function pickupLabel(mode: SearchOption["mode"]): string {
  return PICKUP_LABEL[mode];
}
