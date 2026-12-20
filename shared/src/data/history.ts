// 120 days of past requests and outcomes, simulated from holder habits and the seeded stock, so that
// Insights and holder reliability are populated at first launch.
import type { Holder, Outcome, StockLine } from "../types.ts";
import { rngFor } from "../util/rng.ts";
import { DAY, MIN, istParts, startOfIstDay } from "../util/time.ts";
import { AREA_BY_ID } from "./geography.ts";
import { CATALOGUE, PART_BY_ID } from "./catalogue.ts";
import { equivalentsOf } from "../engine/identify.ts";
import { openState, reach } from "../engine/reach.ts";

export const HISTORY_DAYS = 120;

export function seedHistory(holders: Holder[], lines: StockLine[], endAt: number, days = HISTORY_DAYS): Outcome[] {
  const allFactories = holders.filter((h) => h.kind === "factory");
  const weights = CATALOGUE.map((p) => ({ A: 3, B: 2, C: 1 })[p.criticality] * ({ fast: 3, medium: 2, slow: 1 })[p.moveRate]);
  const byId = new Map(holders.map((h) => [h.id, h]));
  const linesByPart = new Map<string, StockLine[]>();
  for (const l of lines) {
    if (!l.partId) continue;
    const list = linesByPart.get(l.partId) ?? [];
    list.push(l);
    linesByPart.set(l.partId, list);
  }
  const outcomes: Outcome[] = [];
  const firstDay = startOfIstDay(endAt) - days * DAY;

  for (let d = 0; d < days; d++) {
    const dayStart = firstDay + d * DAY;
    const r = rngFor("history", d, dayStart);
    const dow = istParts(dayStart + 12 * 3600_000).dow;
    // only holders that had joined the pilot by this day take part
    const factories = allFactories.filter((f) => f.joinedAt <= dayStart);
    const members = new Set(holders.filter((h) => h.joinedAt <= dayStart).map((h) => h.id));
    const scale = Math.min(1, factories.length / 12);
    const count = dow === 0 ? r.int(0, 1) : Math.round(r.int(2, 6) * (0.4 + 0.6 * scale));
    for (let k = 0; k < count; k++) {
      const factory = r.weighted(factories, factories.map((f) => (f.areaId === "hingna" ? 2.2 : f.areaId === "butibori" ? 1.4 : 1)));
      const machinePart = factory.machines.length && r.chance(0.5) ? r.pick(r.pick(factory.machines).usualParts) : r.weighted(CATALOGUE, weights).id;
      const part = PART_BY_ID[machinePart]!;
      const lineDownAt = dayStart + r.range(6.5 * 60, 20 * 60) * MIN;
      const requestedAt = lineDownAt + r.range(5, 30) * MIN;
      const area = AREA_BY_ID[factory.areaId]!;
      const usualWaitMinutes = area.usualWaitHours * 60;
      const id = `h-${d}-${k}`;

      const fitIds = new Set([part.id, ...equivalentsOf(part.id).map((e) => e.partId)]);
      const cands = new Map<string, { holder: Holder; line: StockLine; minutes: number }>();
      for (const pid of fitIds) {
        for (const l of linesByPart.get(pid) ?? []) {
          if (l.holderId === factory.id || !members.has(l.holderId) || (l.qty !== null && l.qty < 1)) continue;
          const h = byId.get(l.holderId)!;
          if (!openState(h, requestedAt).open) continue;
          const rr = reach({ holder: h, factory, now: requestedAt, partId: pid });
          const best = rr.modes.filter((m) => m.available).sort((a, b) => a.minutes - b.minutes)[0];
          if (!best) continue;
          const score = best.minutes + h.habits.medianReplyMin + (pid === part.id ? 0 : 15);
          const prev = cands.get(h.id);
          if (!prev || score < prev.minutes) cands.set(h.id, { holder: h, line: l, minutes: score });
        }
      }
      const ranked = [...cands.values()].sort((a, b) => a.minutes - b.minutes).slice(0, 9);
      const pinged: Outcome["pinged"] = [];
      let confirmedAt: number | null = null;
      let restartedAt: number | null = null;
      let holderId: string | null = null;
      let t = requestedAt;
      for (let w = 0; w < 2 && confirmedAt === null; w++) {
        const wave = ranked.slice(w * 3, w * 3 + 3);
        if (!wave.length) break;
        const answers = wave
          .map((c) => {
            const rr = rngFor("history-ping", id, c.holder.id);
            const replied = rr.chance(c.holder.habits.replyRate);
            const replyMinutes = replied ? Math.min(60, rr.lognormal(c.holder.habits.medianReplyMin, c.holder.habits.replySigma)) : null;
            const ageDays = (requestedAt - c.line.lastConfirmedAt) / DAY;
            const hasIt = rr.chance(c.holder.habits.accuracy * Math.pow(0.5, ageDays / 150));
            const saidYes = replied && (hasIt || rr.chance(0.07));
            return { c, replied, replyMinutes, hasIt, saidYes };
          })
          .sort((a, b) => (a.replyMinutes ?? 999) - (b.replyMinutes ?? 999));
        let done = false;
        for (const a of answers) {
          // late replies still count for learning (they did answer), but only in-window yeses can confirm
          const counted = a.replied && a.replyMinutes !== null && a.replyMinutes <= 20;
          if (done) {
            pinged.push({ holderId: a.c.holder.id, replied: a.replied, replyMinutes: a.replyMinutes, saidYes: false, hadIt: null });
            continue;
          }
          pinged.push({ holderId: a.c.holder.id, replied: a.replied, replyMinutes: a.replyMinutes, saidYes: counted && a.saidYes, hadIt: counted && a.saidYes ? a.hasIt : null });
          if (counted && a.saidYes) {
            if (a.hasIt) {
              confirmedAt = t + a.replyMinutes! * MIN;
              holderId = a.c.holder.id;
              const travel = (a.c.minutes - a.c.holder.habits.medianReplyMin) * rngFor("history-travel", id).range(0.85, 1.35);
              restartedAt = confirmedAt + (travel + part.fitMinutes * rngFor("history-fit", id).range(0.8, 1.4)) * MIN;
              done = true;
            } else {
              t += 30 * MIN; // went to collect, not there
            }
          }
        }
        t += 10 * MIN;
      }
      const filled = restartedAt !== null;
      const downtimeMinutes = filled
        ? (restartedAt! - lineDownAt) / MIN
        : usualWaitMinutes * rngFor("history-unfilled", id).range(0.8, 1.5);
      outcomes.push({
        requestId: id,
        source: "history",
        factoryId: factory.id,
        areaId: factory.areaId,
        partId: part.id,
        family: part.family,
        costPerHour: factory.costPerHour ?? 10000,
        lineDownAt,
        requestedAt,
        confirmedAt,
        restartedAt: filled ? restartedAt : lineDownAt + downtimeMinutes * MIN,
        filled,
        holderId,
        downtimeMinutes: Math.round(downtimeMinutes),
        usualWaitMinutes,
        savedRs: filled ? Math.round(((usualWaitMinutes - downtimeMinutes) / 60) * (factory.costPerHour ?? 10000)) : 0,
        pinged,
      });
    }
  }
  return outcomes;
}
