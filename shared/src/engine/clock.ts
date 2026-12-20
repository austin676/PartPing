// Module 13: simulation clock (pure part). The server owns one clock; it advances by real elapsed time
// times the speed while playing. Simulated holder replies and deliveries are scheduled on this clock.
import type { ClockState } from "../types.ts";
import { istParts, istTime } from "../util/time.ts";

export const SPEEDS = [1, 10, 60] as const;

export function advanceClock(c: ClockState, realDeltaMs: number): ClockState {
  if (!c.playing || realDeltaMs <= 0) return c;
  return { ...c, now: c.now + realDeltaMs * c.speed };
}

export function setClock(c: ClockState, patch: Partial<ClockState>): ClockState {
  const speed = patch.speed !== undefined && (SPEEDS as readonly number[]).includes(patch.speed) ? patch.speed : c.speed;
  return { now: patch.now ?? c.now, playing: patch.playing ?? c.playing, speed };
}

/** Demo day start: 10:35 in Nagpur on the seed date (dealers are open), moved to Monday if it is a Sunday. */
export function demoStart(seedMs: number): number {
  const p = istParts(seedMs);
  let start = istTime(p.year, p.month, p.day, 10, 35);
  if (p.dow === 0) start += 24 * 3600_000;
  return start;
}

/** Shift end deadlines for a factory: next shift end after `now`. */
export function nextShiftEnd(shiftEnds: number[], now: number): number {
  const p = istParts(now);
  const day = istTime(p.year, p.month, p.day);
  const sorted = [...shiftEnds].sort((a, b) => a - b);
  for (const m of sorted) {
    const t = day + m * 60000;
    if (t > now + 30 * 60000) return t;
  }
  return day + 24 * 3600_000 + sorted[0]! * 60000;
}
