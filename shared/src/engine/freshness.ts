// Module 4: freshness. How likely a stock line is really on the shelf right now.
// A small additive model in log-odds, so each factor's contribution can be shown in percentage points.
import { PART_BY_ID } from "../data/catalogue.ts";
import type { Factor, FreshnessResult, Holder, MoveRate, StockLine, StockStyle } from "../types.ts";
import { DAY } from "../util/time.ts";

const STYLE_LOGIT: Record<StockStyle, number> = { tidy: 0.55, spreadsheet: 0.1, paper: -0.45 };
const STYLE_TEXT: Record<StockStyle, string> = {
  tidy: "Keeps a tidy, up-to-date stock list",
  spreadsheet: "Keeps a basic spreadsheet, updated now and then",
  paper: "Keeps stock in a paper ledger",
};
/** Days for confidence in an unconfirmed count to fall by about half, by how fast the part moves. */
const HALF_LIFE: Record<MoveRate, number> = { fast: 30, medium: 60, slow: 120 };

const logit = (p: number) => Math.log(p / (1 - p));
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

export interface FreshnessInput {
  line: Pick<StockLine, "partId" | "qty" | "qtyRaw" | "qtyApprox" | "lastConfirmedAt" | "condition">;
  holder: Pick<Holder, "stockStyle" | "stats" | "habits">;
  now: number;
  qtyNeeded?: number;
}

export function freshness(input: FreshnessInput): FreshnessResult {
  const { line, holder, now } = input;
  const need = input.qtyNeeded ?? 1;
  const part = line.partId ? PART_BY_ID[line.partId] : undefined;
  const move: MoveRate = part?.moveRate ?? "medium";
  const days = Math.max(0, (now - line.lastConfirmedAt) / DAY);

  const terms: { key: string; label: string; x: number; detail: string }[] = [];
  terms.push({ key: "base", label: "Listed in stock", x: 1.6, detail: "Starting point for a listed line" });
  terms.push({ key: "style", label: "Stock-keeping", x: STYLE_LOGIT[holder.stockStyle], detail: STYLE_TEXT[holder.stockStyle] });

  // age: confidence decays with days since confirmed, faster for fast-moving parts
  const half = HALF_LIFE[move];
  const ageX = -1.6 * (1 - Math.pow(0.5, days / half));
  terms.push({
    key: "age",
    label: "Last confirmed",
    x: ageX,
    detail: days < 1 ? "Confirmed today" : `Confirmed ${Math.round(days)} days ago; ${move}-moving part (half-life ${half} days)`,
  });

  // holder's recorded accuracy (learned): said yes and had it
  const acc = holder.stats.accuracyEma;
  const accX = 2.2 * (acc - 0.8);
  terms.push({
    key: "accuracy",
    label: "Holder's track record",
    x: accX,
    detail: holder.stats.yes > 0 ? `Had the part ${Math.round(acc * 100)}% of the times they said yes (${holder.stats.yes} answers)` : `No history yet; assumed ${Math.round(acc * 100)}%`,
  });

  // quantity clarity
  let qtyX = 0;
  let qtyDetail = `Count ${line.qtyRaw || "blank"}`;
  if (line.qty === null) {
    qtyX = -0.9;
    qtyDetail = `Count recorded as "${line.qtyRaw || "blank"}": not a number`;
  } else if (line.qty < need) {
    qtyX = -3.5;
    qtyDetail = `Has ${line.qty}, need ${need}`;
  } else if (line.qtyApprox) {
    qtyX = -0.25;
    qtyDetail = `Count is approximate ("${line.qtyRaw}")`;
  } else if (line.qty >= need + 2) {
    qtyX = 0.35;
    qtyDetail = `${line.qty} listed, need ${need}: spare margin`;
  }
  terms.push({ key: "qty", label: "Quantity", x: qtyX, detail: qtyDetail });

  // demand pressure: a fast mover with a single unit has likely gone
  if (move === "fast" && line.qty !== null && line.qty <= need && days > 7) {
    terms.push({ key: "demand", label: "Demand", x: -0.4, detail: "Fast-moving part with no spare count; may have been sold" });
  }

  const total = terms.reduce((a, t) => a + t.x, 0);
  const p = sigmoid(total);
  // impact of each factor in percentage points: p minus p without that term
  const factors: Factor[] = terms
    .filter((t) => t.key !== "base")
    .map((t) => ({ key: t.key, label: t.label, impactPp: Math.round((p - sigmoid(total - t.x)) * 1000) / 10, detail: t.detail }));

  const label: FreshnessResult["label"] = p >= 0.8 ? "fresh" : p >= 0.6 ? "likely" : p >= 0.35 ? "doubtful" : "stale";
  return { p: Math.round(p * 1000) / 1000, daysSinceConfirmed: Math.round(days * 10) / 10, factors, label };
}

export const _internals = { logit, sigmoid };
