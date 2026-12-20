// Module 12: growth. Adds holders in the order a pilot would onboard them (5 factories in Hingna, then
// city dealers, then repair shops, then Butibori and MIHAN, then the rest). For each network size, estimates
// the chance a random urgent request from a member factory is filled within 4 hours. The rising curve is the
// evidence for the scaling story: every holder added is stock other members can now see.
import { PART_BY_ID, CATALOGUE } from "../data/catalogue.ts";
import type { Holder, StockLine } from "../types.ts";
import { rngFor } from "../util/rng.ts";
import { HOUR, MIN, startOfIstDay } from "../util/time.ts";
import { freshness } from "./freshness.ts";
import { equivalentsOf } from "./identify.ts";
import { outlook } from "./outlook.ts";
import { reach } from "./reach.ts";

export interface GrowthPoint {
  n: number;
  stage: number;
  holderId: string;
  holderName: string;
  kind: Holder["kind"];
  areaId: string;
  pFilled4h: number;
  memberFactories: number;
}

export interface GrowthStage {
  stage: number;
  label: string;
  adds: string;
  needs: string;
  holders: number;
  pFilled4h: number;
  target: string;
}

export interface GrowthResult {
  points: GrowthPoint[];
  stages: GrowthStage[];
  samples: number;
  method: string;
}

const STAGES: { stage: number; label: string; adds: string; needs: string }[] = [
  { stage: 1, label: "Anchor factories", adds: "5 factories in MIDC Hingna share their stores", needs: "One champion maintenance head; a 30-minute stores walk-through each; agreement to answer pings" },
  { stage: 2, label: "City dealers", adds: "Dealers on Hingna Road, Itwari, Gandhibagh, Central Avenue and Wardha Road", needs: "Counter staff on the one-tap inbox; stock lists imported from their billing exports or paper ledgers" },
  { stage: 3, label: "Repair shops + Hingna", adds: "Rewinding, pump and gearbox shops; remaining Hingna factories", needs: "Repair lead times listed; refurbished stock tagged honestly" },
  { stage: 4, label: "Butibori and MIHAN", adds: "Factories and dealers in MIDC Butibori and MIHAN-SEZ", needs: "A second coordinator; tempo partners on the NH44 corridor" },
  { stage: 5, label: "City-wide", adds: "Wadi, Kapsi and Kamptee Road", needs: "Pooled critical spares in each estate; monthly recount drives" },
];

export function growthCurve(holders: Holder[], lines: StockLine[], at: number, samples = 90): GrowthResult {
  const ordered = [...holders].sort((a, b) => a.onboardOrder - b.onboardOrder);
  const factories = ordered.filter((h) => h.kind === "factory");
  const linesByPart = new Map<string, StockLine[]>();
  for (const l of lines) if (l.partId) (linesByPart.get(l.partId) ?? linesByPart.set(l.partId, []).get(l.partId)!).push(l);
  const weights = CATALOGUE.map((p) => ({ A: 3, B: 2, C: 1 })[p.criticality] * ({ fast: 3, medium: 2, slow: 1 })[p.moveRate]);

  // fixed pool of urgent requests, each from some factory
  const r = rngFor("growth", "pool");
  const pool = Array.from({ length: samples }, (_, i) => {
    const f = factories[i % factories.length]!;
    const partId = f.machines.length && r.chance(0.45) ? r.pick(r.pick(f.machines).usualParts) : r.weighted(CATALOGUE, weights).id;
    // line-downs happen across all three shifts and every day of the week
    const now = startOfIstDay(at) - r.int(0, 6) * 24 * HOUR + r.range(6.5, 21) * HOUR;
    return { factory: f, partId, qty: 1, now };
  });

  // P(this holder fills request i within 4 h), computed once against the full network
  const pMatrix: Map<string, number>[] = pool.map((req) => {
    const now = req.now;
    const m = new Map<string, number>();
    const fitIds = [req.partId, ...equivalentsOf(req.partId).map((e) => e.partId)];
    for (const pid of fitIds) {
      for (const l of linesByPart.get(pid) ?? []) {
        if (l.holderId === req.factory.id || (l.qty !== null && l.qty < 1)) continue;
        const h = holders.find((x) => x.id === l.holderId)!;
        const rr = reach({ holder: h, factory: req.factory, now, partId: pid });
        if (!rr.open || !rr.best) continue;
        const mode = rr.modes.find((x) => x.mode === rr.best)!;
        const fr = freshness({ line: l, holder: h, now, qtyNeeded: 1 });
        const o = outlook({
          now,
          deadlineAt: now + 4 * HOUR,
          lineDownAt: now - 20 * MIN,
          costPerHour: req.factory.costPerHour ?? 12000,
          usualWaitMinutes: 360,
          replyRate: h.stats.replyRateEma,
          replyMedianMin: h.stats.responseMinEma,
          replySigma: h.habits.replySigma,
          onShelfP: fr.p,
          travelMedianMin: mode.minutes,
          travelSigma: mode.sigma,
          fitMinutes: PART_BY_ID[pid]!.fitMinutes,
          fit: pid === req.partId ? "exact" : "caveat",
          condition: l.condition,
          timeoutMin: 10,
        });
        const p = o.pInTime;
        if (p > (m.get(h.id) ?? 0)) m.set(h.id, p);
      }
    }
    return m;
  });

  const points: GrowthPoint[] = [];
  const members = new Set<string>();
  for (let i = 0; i < ordered.length; i++) {
    const h = ordered[i]!;
    members.add(h.id);
    // every urgent request in the belt is in the pool; the network fills it if members hold the part
    let sum = 0;
    for (let j = 0; j < pool.length; j++) {
      // only the first two waves (about 6 holders) can still restart the line within 4 h
      const ps = [...pMatrix[j]!.entries()].filter(([id]) => members.has(id)).map(([, p]) => p).sort((a, b) => b - a).slice(0, 6);
      sum += 1 - ps.reduce((acc, p) => acc * (1 - p), 1);
    }
    const memberFactories = factories.filter((f) => members.has(f.id)).length;
    points.push({
      n: i + 1,
      stage: h.onboardStage,
      holderId: h.id,
      holderName: h.name,
      kind: h.kind,
      areaId: h.areaId,
      pFilled4h: Math.round((sum / pool.length) * 1000) / 1000,
      memberFactories,
    });
  }

  const stages: GrowthStage[] = STAGES.map((s) => {
    const last = [...points].reverse().find((p) => p.stage <= s.stage);
    const p = last?.pFilled4h ?? 0;
    return {
      ...s,
      holders: points.filter((x) => x.stage <= s.stage).length,
      pFilled4h: p,
      target: `${Math.max(5, Math.floor(p * 20) * 5)}% of urgent requests filled within 4 h`,
    };
  });

  return {
    points,
    stages,
    samples,
    method: `${samples} urgent requests spread over a week and across shifts (06:30-21:00) (45% a factory's usual parts, 55% any catalogue part weighted by criticality and demand). For each network size, P(filled in 4 h) = 1 - product of (1 - P(in time)) over the best 6 member holders (two waves), averaged over all requests from the belt. Adding a holder can only add stock, so the curve never falls.`,
  };
}
