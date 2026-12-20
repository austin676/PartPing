// Shared seeded dataset for engine tests (built once per test process).
import { buildSeed, type SeedData } from "../data/seed.ts";
import { istTime } from "../util/time.ts";

let cached: SeedData | null = null;
export const SEED_MS = istTime(2026, 12, 21, 12, 0); // a Monday

export function seed(): SeedData {
  if (!cached) cached = buildSeed(SEED_MS);
  return cached;
}

export function holderMap() {
  return new Map(seed().holders.map((h) => [h.id, h]));
}
