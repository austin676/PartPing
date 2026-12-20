// Module 5: reach. Travel time over the road graph at the time of day, pickup options, and opening hours.
import { EDGES, FREE_SPEED, NODES, NODE_BY_ID, congestionFactor } from "../data/geography.ts";
import { PART_BY_ID } from "../data/catalogue.ts";
import type { Holder, PickupMode, ReachMode, ReachResult, RoadEdge } from "../types.ts";
import { dayName, fmtMinuteOfDay, istHour, istMinuteOfDay, istParts } from "../util/time.ts";

export type Vehicle = "bike" | "tempo";

const VEHICLE: Record<Vehicle, { mult: number; congestion: number; cap: number; lastMileKmh: number }> = {
  // a bike slips through traffic: feels congestion at half strength
  bike: { mult: 0.95, congestion: 0.5, cap: 45, lastMileKmh: 16 },
  tempo: { mult: 0.85, congestion: 1, cap: 42, lastMileKmh: 12 },
};

export function edgeMinutes(e: RoadEdge, hour: number, v: Vehicle): number {
  const spec = VEHICLE[v];
  const f = congestionFactor(hour, e.type);
  const eff = 1 - (1 - f) * spec.congestion;
  const kmh = Math.min(spec.cap, FREE_SPEED[e.type] * spec.mult * eff);
  return (e.km / kmh) * 60;
}

const ADJ: Map<string, { to: string; edge: RoadEdge }[]> = (() => {
  const m = new Map<string, { to: string; edge: RoadEdge }[]>();
  for (const n of NODES) m.set(n.id, []);
  for (const e of EDGES) {
    m.get(e.a)!.push({ to: e.b, edge: e });
    m.get(e.b)!.push({ to: e.a, edge: e });
  }
  return m;
})();

export interface ShortestTree {
  minutes: Map<string, number>;
  km: Map<string, number>;
  prev: Map<string, string>;
}

const treeCache = new Map<string, ShortestTree>();

/** Dijkstra from a road node at a given hour of day (15-minute buckets are cached). */
export function shortestTree(origin: string, hour: number, v: Vehicle): ShortestTree {
  const bucket = Math.round(hour * 4) / 4;
  const key = `${origin}|${bucket}|${v}`;
  const hit = treeCache.get(key);
  if (hit) return hit;
  const minutes = new Map<string, number>();
  const km = new Map<string, number>();
  const prev = new Map<string, string>();
  const done = new Set<string>();
  minutes.set(origin, 0);
  km.set(origin, 0);
  // graph is small (~45 nodes): a linear scan priority queue is fine
  while (done.size < NODES.length) {
    let u: string | null = null;
    let best = Infinity;
    for (const [id, t] of minutes) if (!done.has(id) && t < best) {
      best = t;
      u = id;
    }
    if (u === null) break;
    done.add(u);
    for (const { to, edge } of ADJ.get(u)!) {
      if (done.has(to)) continue;
      const t = best + edgeMinutes(edge, bucket, v);
      if (t < (minutes.get(to) ?? Infinity)) {
        minutes.set(to, t);
        km.set(to, km.get(u)! + edge.km);
        prev.set(to, u);
      }
    }
  }
  const tree = { minutes, km, prev };
  if (treeCache.size > 2000) treeCache.clear();
  treeCache.set(key, tree);
  return tree;
}

export function routeNodes(tree: ShortestTree, target: string): string[] {
  const out: string[] = [target];
  let cur = target;
  while (tree.prev.has(cur)) {
    cur = tree.prev.get(cur)!;
    out.push(cur);
  }
  return out.reverse();
}

export interface Place {
  nodeId: string;
  lastMileKm: number;
}

/** Door-to-door travel between two places. Route is listed from `from` to `to`. */
export function travel(from: Place, to: Place, hour: number, v: Vehicle): { minutes: number; km: number; route: string[] } {
  const tree = shortestTree(from.nodeId, hour, v);
  const mid = tree.minutes.get(to.nodeId) ?? Infinity;
  const lm = ((from.lastMileKm + to.lastMileKm) / VEHICLE[v].lastMileKmh) * 60;
  return {
    minutes: mid + lm,
    km: (tree.km.get(to.nodeId) ?? 0) + from.lastMileKm + to.lastMileKm,
    route: routeNodes(tree, to.nodeId),
  };
}

export interface OpenState {
  open: boolean;
  reason: string | null;
}

/** Is the holder able to hand over a part now? Closes 15 minutes before closing time for new handovers. */
export function openState(h: Pick<Holder, "opensAt" | "closesAt" | "offDay">, at: number): OpenState {
  const p = istParts(at);
  const m = istMinuteOfDay(at);
  if (h.offDay !== null && p.dow === h.offDay) return { open: false, reason: `Closed today (weekly off: ${dayName(h.offDay)})` };
  if (m < h.opensAt) return { open: false, reason: `Closed now, opens at ${fmtMinuteOfDay(h.opensAt)}` };
  if (m > h.closesAt - 15) return { open: false, reason: `Closed for the day at ${fmtMinuteOfDay(h.closesAt)}` };
  return { open: true, reason: null };
}

const BULKY = (partId: string) => {
  const p = PART_BY_ID[partId];
  if (!p) return false;
  return (p.family === "cylinder" && Number(p.spec["bore"]) >= 50) || (p.family === "v-belt" && p.spec["section"] === "C" && Number(p.spec["length"]) >= 100) || p.id.includes("winding-wire");
};

export interface ReachInput {
  holder: Holder;
  factory: Place & { id?: string };
  now: number;
  partId: string;
}

export const PICKUP_LABEL: Record<PickupMode, string> = {
  runner: "Own runner on a bike",
  "holder-delivers": "Holder delivers",
  tempo: "Local tempo",
};

export function reach(input: ReachInput): ReachResult {
  const { holder, factory, now, partId } = input;
  const hour = istHour(now);
  const open = openState(holder, now);
  const prep = holder.habits.prepMinutes;
  const bulky = BULKY(partId);
  const bikeTo = travel(factory, holder, hour, "bike");
  const bikeBack = travel(holder, factory, hour + bikeTo.minutes / 60, "bike");
  const tempoBack = travel(holder, factory, hour, "tempo");
  const km = Math.round(bikeBack.km * 10) / 10;

  const modes: ReachMode[] = [];
  // own runner: out and back on a bike
  {
    const minutes = 5 + bikeTo.minutes + Math.max(5, prep * 0.6) + bikeBack.minutes;
    const available = !bulky && km <= 35;
    modes.push({
      mode: "runner",
      available,
      reason: bulky ? "Too bulky for a bike" : km > 35 ? "Too far for a bike runner" : null,
      minutes: Math.round(minutes),
      sigma: 0.22,
      km: Math.round((bikeTo.km + bikeBack.km) * 10) / 10,
      costRs: Math.round((bikeTo.km + bikeBack.km) * 6 + 60),
      detail: `5 min to leave, ${Math.round(bikeTo.minutes)} min out, ~${Math.round(Math.max(5, prep * 0.6))} min at the counter, ${Math.round(bikeBack.minutes)} min back`,
    });
  }
  // holder delivers with their own bike or tempo
  {
    const v: Vehicle = holder.deliveryVehicle ?? "bike";
    const back = v === "bike" ? bikeBack : tempoBack;
    const minutes = prep + back.minutes;
    const available = holder.delivers && !(bulky && v === "bike");
    modes.push({
      mode: "holder-delivers",
      available,
      reason: !holder.delivers ? "This holder does not deliver" : bulky && v === "bike" ? "Holder delivers by bike; part too bulky" : null,
      minutes: Math.round(minutes),
      sigma: 0.3,
      km: Math.round(back.km * 10) / 10,
      costRs: back.km <= 10 ? 0 : Math.round(back.km * 10),
      detail: `${prep} min to pack, ${Math.round(back.minutes)} min by ${v}`,
    });
  }
  // local tempo booked near the holder
  {
    const minutes = 15 + 10 + prep * 0.5 + tempoBack.minutes;
    modes.push({
      mode: "tempo",
      available: true,
      reason: null,
      minutes: Math.round(minutes),
      sigma: 0.35,
      km: Math.round(tempoBack.km * 10) / 10,
      costRs: Math.round(250 + tempoBack.km * 18),
      detail: `15 min to book, 10 min to reach the holder, ${Math.round(prep * 0.5)} min loading, ${Math.round(tempoBack.minutes)} min drive`,
    });
  }
  const usable = modes.filter((m) => m.available).sort((a, b) => a.minutes - b.minutes);
  return {
    holderId: holder.id,
    open: open.open,
    closedReason: open.reason,
    km,
    route: bikeBack.route,
    modes,
    best: usable[0]?.mode ?? null,
  };
}

export function clearReachCache() {
  treeCache.clear();
}

export { NODE_BY_ID };
