// Build the complete initial dataset for a seed date. Deterministic: same seed date, same data.
import type { ClockState, Holder, Outcome, StockLine } from "../types.ts";
import { demoStart } from "../engine/clock.ts";
import { replay } from "../engine/learning.ts";
import { seedHistory } from "./history.ts";
import { seedHolders } from "./holders.ts";
import { seedStock } from "./stock.ts";

export interface SeedData {
  seedDay: number;
  clock: ClockState;
  holders: Holder[];
  stock: StockLine[];
  outcomes: Outcome[];
}

export function buildSeed(seedMs: number): SeedData {
  const start = demoStart(seedMs);
  const holders = seedHolders(start);
  const stock = seedStock(holders, start);
  const outcomes = seedHistory(holders, stock, start);
  const stats = replay(holders, outcomes, start);
  for (const h of holders) h.stats = stats.get(h.id)!;
  return { seedDay: seedMs, clock: { now: start, playing: true, speed: 10 }, holders, stock, outcomes };
}
