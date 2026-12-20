// Local flat projection around Nagpur. x grows east, y grows north, both in kilometres.
// Accurate to well under 1% over the ~40 km the pilot covers.

export const ORIGIN = { lat: 21.08, lon: 79.04 };
const KM_PER_DEG_LAT = 110.57;
const KM_PER_DEG_LON = 111.32 * Math.cos((ORIGIN.lat * Math.PI) / 180);

export interface XY {
  x: number;
  y: number;
}

export function project(lat: number, lon: number): XY {
  return {
    x: (lon - ORIGIN.lon) * KM_PER_DEG_LON,
    y: (lat - ORIGIN.lat) * KM_PER_DEG_LAT,
  };
}

export function unproject(p: XY): { lat: number; lon: number } {
  return { lat: ORIGIN.lat + p.y / KM_PER_DEG_LAT, lon: ORIGIN.lon + p.x / KM_PER_DEG_LON };
}

export function distKm(a: XY, b: XY): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function lerpXY(a: XY, b: XY, t: number): XY {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/** Point at fraction t (0..1) along a polyline, by length. */
export function alongPolyline(pts: XY[], t: number): XY {
  if (pts.length === 0) return { x: 0, y: 0 };
  if (pts.length === 1 || t <= 0) return pts[0]!;
  const lens: number[] = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const l = distKm(pts[i - 1]!, pts[i]!);
    lens.push(l);
    total += l;
  }
  if (t >= 1 || total === 0) return pts[pts.length - 1]!;
  let target = t * total;
  for (let i = 0; i < lens.length; i++) {
    if (target <= lens[i]!) return lerpXY(pts[i]!, pts[i + 1]!, lens[i] ? target / lens[i]! : 0);
    target -= lens[i]!;
  }
  return pts[pts.length - 1]!;
}
