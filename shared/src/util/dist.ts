// Discrete probability distributions over minutes, used by the outlook engine.
// A Pmf is a Float64Array of probability mass on bins of BIN minutes; the last bin holds the tail.

export const BIN = 2;
export const NBINS = 720; // 1440 minutes = 24 h horizon

export type Pmf = Float64Array;

export function emptyPmf(): Pmf {
  return new Float64Array(NBINS);
}

function binOf(minutes: number): number {
  return Math.min(NBINS - 1, Math.max(0, Math.round(minutes / BIN)));
}

/** All mass at one point. */
export function pointPmf(minutes: number): Pmf {
  const p = emptyPmf();
  p[binOf(minutes)] = 1;
  return p;
}

/** Lognormal discretised by CDF differences. median > 0, sigma > 0. */
export function lognormalPmf(median: number, sigma: number, shift = 0): Pmf {
  const p = emptyPmf();
  if (median <= 0 || sigma <= 0) return pointPmf(Math.max(0, median) + shift);
  const mu = Math.log(median);
  let prev = 0;
  for (let i = 0; i < NBINS; i++) {
    const upper = (i + 0.5) * BIN - shift;
    const c = upper <= 0 ? 0 : normCdf((Math.log(upper) - mu) / sigma);
    p[i] = Math.max(0, c - prev);
    prev = c;
  }
  p[NBINS - 1]! += Math.max(0, 1 - prev);
  return p;
}

/** Uniform between a and b minutes. */
export function uniformPmf(a: number, b: number): Pmf {
  const p = emptyPmf();
  const lo = binOf(Math.min(a, b));
  const hi = binOf(Math.max(a, b));
  const w = 1 / (hi - lo + 1);
  for (let i = lo; i <= hi; i++) p[i] = w;
  return p;
}

/** Sum of two independent variables. Skips zero bins; tail folds into the last bin. */
export function convolve(a: Pmf, b: Pmf): Pmf {
  const out = emptyPmf();
  const nzB: number[] = [];
  for (let j = 0; j < NBINS; j++) if (b[j]! > 1e-12) nzB.push(j);
  for (let i = 0; i < NBINS; i++) {
    const ai = a[i]!;
    if (ai <= 1e-12) continue;
    for (const j of nzB) {
      const k = i + j;
      out[k < NBINS ? k : NBINS - 1]! += ai * b[j]!;
    }
  }
  return out;
}

export function convolveAll(parts: Pmf[]): Pmf {
  return parts.reduce((acc, p) => convolve(acc, p), pointPmf(0));
}

/** P(X <= minutes) */
export function cdfAt(p: Pmf, minutes: number): number {
  if (minutes < 0) return 0;
  const last = Math.min(NBINS - 1, Math.floor(minutes / BIN + 0.5));
  let s = 0;
  for (let i = 0; i <= last; i++) s += p[i]!;
  return Math.min(1, s);
}

export function mean(p: Pmf): number {
  let s = 0;
  let m = 0;
  for (let i = 0; i < NBINS; i++) {
    s += p[i]! * i * BIN;
    m += p[i]!;
  }
  return m > 0 ? s / m : 0;
}

export function quantile(p: Pmf, q: number): number {
  let s = 0;
  for (let i = 0; i < NBINS; i++) {
    s += p[i]!;
    if (s >= q) return i * BIN;
  }
  return (NBINS - 1) * BIN;
}

/** Downsample a pmf to a compact array of [minute, mass] pairs for the UI. */
export function sketch(p: Pmf, upTo = 480, step = 10): { m: number; p: number }[] {
  const out: { m: number; p: number }[] = [];
  const per = Math.max(1, Math.round(step / BIN));
  for (let i = 0; i < Math.min(NBINS, Math.ceil(upTo / BIN)); i += per) {
    let s = 0;
    for (let k = 0; k < per && i + k < NBINS; k++) s += p[i + k]!;
    out.push({ m: i * BIN, p: s });
  }
  return out;
}

/** Abramowitz-Stegun approximation of the standard normal CDF. */
export function normCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804014327 * Math.exp((-z * z) / 2);
  const prob =
    d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - prob : prob;
}
