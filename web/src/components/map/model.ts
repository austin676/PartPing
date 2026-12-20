// Map data shared by the 2D and 3D maps: estate plots, isochrone cache, route geometry. Pure.
import { AREAS, EDGES, MAP_BOUNDS, NODE_BY_ID, contour, fieldAt, rngFor, travelField, type TravelField, type XY, type RoadType } from "@partping/shared";

export interface Plot {
  x: number;
  y: number;
  w: number;
  d: number;
  h: number;
  areaId: string;
}

const ESTATES = ["hingna", "butibori", "mihan", "kapsi", "wadi"];

/** Deterministic factory plots inside each estate (heights seeded from the plot id). */
export const PLOTS: Plot[] = (() => {
  const out: Plot[] = [];
  for (const id of ESTATES) {
    const a = AREAS.find((x) => x.id === id)!;
    const step = 0.42;
    const n = Math.ceil(a.radiusKm / step);
    for (let i = -n; i <= n; i++)
      for (let j = -n; j <= n; j++) {
        const x = a.x + i * step;
        const y = a.y + j * step * 0.82;
        if (Math.hypot(x - a.x, (y - a.y) / 0.9) > a.radiusKm) continue;
        const r = rngFor("plot", id, i, j);
        if (r.chance(0.22)) continue;
        out.push({ x: x + r.range(-0.05, 0.05), y: y + r.range(-0.04, 0.04), w: r.range(0.18, 0.32), d: r.range(0.14, 0.26), h: r.range(0.04, 0.22), areaId: id });
      }
  }
  return out;
})();

export const ROAD_WIDTH: Record<RoadType, number> = { highway: 0.16, ring: 0.14, outer: 0.12, arterial: 0.09, link: 0.08, inner: 0.06, estate: 0.05 };

export const ROADS = EDGES.map((e) => ({ ...e, from: NODE_BY_ID[e.a]!, to: NODE_BY_ID[e.b]! }));

export const BOUNDS = MAP_BOUNDS;

export interface Origin extends XY {
  nodeId: string;
  lastMileKm: number;
}

const fieldCache = new Map<string, TravelField>();
export function getField(origin: Origin, hour: number): TravelField {
  const key = `${origin.nodeId}|${origin.x.toFixed(3)}|${origin.y.toFixed(3)}|${Math.round(hour * 4) / 4}`;
  let f = fieldCache.get(key);
  if (!f) {
    f = travelField(origin, hour, "bike", 72);
    if (fieldCache.size > 20) fieldCache.clear();
    fieldCache.set(key, f);
  }
  return f;
}

const contourCache = new WeakMap<TravelField, Map<number, XY[][]>>();
export function contourAt(field: TravelField, minutes: number): XY[][] {
  const m = Math.max(1, Math.round(minutes));
  let c = contourCache.get(field);
  if (!c) contourCache.set(field, (c = new Map()));
  let lines = c.get(m);
  if (!lines) {
    lines = contour(field, m);
    c.set(m, lines);
  }
  return lines;
}

export function minutesTo(field: TravelField, p: XY): number {
  return fieldAt(field, p);
}

export function routePoints(nodeIds: string[], from?: XY, to?: XY): XY[] {
  const pts: XY[] = nodeIds.map((id) => NODE_BY_ID[id]).filter(Boolean).map((n) => ({ x: n!.x, y: n!.y }));
  if (from) pts.unshift(from);
  if (to) pts.push(to);
  return pts;
}

export const RING_LEVELS = [15, 30, 45, 60, 90];
