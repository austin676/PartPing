// Isochrones: travel time from a factory to every point of the map over the road graph (not circles),
// and contour polylines at chosen minutes via marching squares.
import { MAP_BOUNDS, NODES } from "../data/geography.ts";
import type { XY } from "../util/geo.ts";
import { distKm } from "../util/geo.ts";
import { shortestTree, type Place, type Vehicle } from "./reach.ts";

export interface TravelField {
  minX: number;
  minY: number;
  cell: number;
  cols: number;
  rows: number;
  values: Float32Array;
}

/** Off-road speed from the nearest road to a point (km/h): lanes inside estates and markets. */
const OFFROAD_KMH = 9;

export function travelField(origin: Place & XY, hour: number, v: Vehicle = "bike", cols = 72): TravelField {
  const tree = shortestTree(origin.nodeId, hour, v);
  const b = MAP_BOUNDS;
  const cell = (b.maxX - b.minX) / (cols - 1);
  const rows = Math.ceil((b.maxY - b.minY) / cell) + 1;
  const values = new Float32Array(cols * rows);
  const startLag = (origin.lastMileKm / OFFROAD_KMH) * 60;
  const nodeT = NODES.map((n) => ({ x: n.x, y: n.y, t: (tree.minutes.get(n.id) ?? Infinity) + startLag }));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p = { x: b.minX + c * cell, y: b.minY + r * cell };
      let best = (distKm(p, origin) / OFFROAD_KMH) * 60;
      for (const n of nodeT) {
        const t = n.t + (Math.hypot(p.x - n.x, p.y - n.y) / OFFROAD_KMH) * 60;
        if (t < best) best = t;
      }
      values[r * cols + c] = best;
    }
  }
  return { minX: b.minX, minY: b.minY, cell, cols, rows, values };
}

export function fieldAt(f: TravelField, p: XY): number {
  const c = Math.max(0, Math.min(f.cols - 1, Math.round((p.x - f.minX) / f.cell)));
  const r = Math.max(0, Math.min(f.rows - 1, Math.round((p.y - f.minY) / f.cell)));
  return f.values[r * f.cols + c]!;
}

/**
 * Marching squares. Returns polylines (closed where possible) where the field equals `level`.
 * The grid is padded with +Infinity so every contour closes inside the map.
 */
export function contour(f: TravelField, level: number): XY[][] {
  const { cols, rows } = f;
  const val = (c: number, r: number) => (c < 0 || r < 0 || c >= cols || r >= rows ? Infinity : f.values[r * cols + c]!);
  const pt = (c: number, r: number): XY => ({ x: f.minX + c * f.cell, y: f.minY + r * f.cell });
  const interp = (c1: number, r1: number, c2: number, r2: number): XY => {
    const v1 = val(c1, r1);
    const v2 = val(c2, r2);
    let t = 0.5;
    if (Number.isFinite(v1) && Number.isFinite(v2) && v1 !== v2) t = (level - v1) / (v2 - v1);
    else if (!Number.isFinite(v2)) t = 0.5;
    else if (!Number.isFinite(v1)) t = 0.5;
    t = Math.max(0, Math.min(1, t));
    const a = pt(c1, r1);
    const b = pt(c2, r2);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  };
  const segs: [XY, XY][] = [];
  for (let r = -1; r < rows; r++) {
    for (let c = -1; c < cols; c++) {
      // corners: 0 = (c,r) bottom-left, 1 = (c+1,r), 2 = (c+1,r+1), 3 = (c,r+1); inside = value < level
      const i0 = val(c, r) < level ? 1 : 0;
      const i1 = val(c + 1, r) < level ? 1 : 0;
      const i2 = val(c + 1, r + 1) < level ? 1 : 0;
      const i3 = val(c, r + 1) < level ? 1 : 0;
      const idx = i0 | (i1 << 1) | (i2 << 2) | (i3 << 3);
      if (idx === 0 || idx === 15) continue;
      const eB = () => interp(c, r, c + 1, r);
      const eR = () => interp(c + 1, r, c + 1, r + 1);
      const eT = () => interp(c, r + 1, c + 1, r + 1);
      const eL = () => interp(c, r, c, r + 1);
      switch (idx) {
        case 1: case 14: segs.push([eL(), eB()]); break;
        case 2: case 13: segs.push([eB(), eR()]); break;
        case 3: case 12: segs.push([eL(), eR()]); break;
        case 4: case 11: segs.push([eR(), eT()]); break;
        case 6: case 9: segs.push([eB(), eT()]); break;
        case 7: case 8: segs.push([eL(), eT()]); break;
        case 5: segs.push([eL(), eT()], [eB(), eR()]); break;
        case 10: segs.push([eL(), eB()], [eR(), eT()]); break;
      }
    }
  }
  return joinSegments(segs);
}

function joinSegments(segs: [XY, XY][]): XY[][] {
  const key = (p: XY) => `${Math.round(p.x * 1000)},${Math.round(p.y * 1000)}`;
  const byPoint = new Map<string, number[]>();
  segs.forEach(([a, b], i) => {
    for (const k of [key(a), key(b)]) {
      const l = byPoint.get(k) ?? [];
      l.push(i);
      byPoint.set(k, l);
    }
  });
  const used = new Uint8Array(segs.length);
  const lines: XY[][] = [];
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const line: XY[] = [segs[i]![0], segs[i]![1]];
    // extend forward
    for (let guard = 0; guard < segs.length; guard++) {
      const end = line[line.length - 1]!;
      const next = (byPoint.get(key(end)) ?? []).find((j) => !used[j]);
      if (next === undefined) break;
      used[next] = 1;
      const [a, b] = segs[next]!;
      line.push(key(a) === key(end) ? b : a);
    }
    // extend backward
    for (let guard = 0; guard < segs.length; guard++) {
      const start = line[0]!;
      const next = (byPoint.get(key(start)) ?? []).find((j) => !used[j]);
      if (next === undefined) break;
      used[next] = 1;
      const [a, b] = segs[next]!;
      line.unshift(key(a) === key(start) ? b : a);
    }
    if (line.length > 3) lines.push(line);
  }
  return lines;
}

/** Contours for several levels at once: { minutes, lines }[] */
export function isochrones(f: TravelField, levels: number[]): { minutes: number; lines: XY[][] }[] {
  return levels.map((m) => ({ minutes: m, lines: contour(f, m) }));
}
