// Module 6: outlook. For one option, the distribution of time until the line restarts:
//   reply wait (R) + pickup and travel (D) + fitting (F), combined by convolution,
// times the chance the holder answers and the part is really there. Gives P(restart before deadline),
// expected minutes and rupees, and the factors behind it in percentage points.
import type { Factor, OutlookResult, Condition } from "../types.ts";
import { cdfAt, convolve, lognormalPmf, mean, pointPmf, quantile, sketch, type Pmf } from "../util/dist.ts";
import { fmtDuration } from "../util/time.ts";

export interface OutlookInput {
  now: number;
  deadlineAt: number;
  lineDownAt: number;
  costPerHour: number;
  /** usual wait in this area without PartPing, minutes from line down */
  usualWaitMinutes: number;
  replyRate: number;
  replyMedianMin: number;
  replySigma: number;
  onShelfP: number;
  travelMedianMin: number;
  travelSigma: number;
  fitMinutes: number;
  fit: "exact" | "caveat";
  condition: Condition;
  /** minutes lost before moving on if this option falls through (the wave timeout) */
  timeoutMin: number;
}

/** Extra minutes to adapt a caveat fit (rewire, re-tension, swap a coil). */
export const CAVEAT_EXTRA_MIN = 15;

const r1 = (x: number) => Math.round(x * 10) / 10;

export function outlook(i: OutlookInput): OutlookResult {
  const slack = (i.deadlineAt - i.now) / 60000;
  const R: Pmf = lognormalPmf(Math.max(1, i.replyMedianMin), i.replySigma);
  const D: Pmf = lognormalPmf(Math.max(1, i.travelMedianMin), i.travelSigma);
  const fitMed = i.fitMinutes + (i.fit === "caveat" ? CAVEAT_EXTRA_MIN : 0);
  const F: Pmf = lognormalPmf(fitMed, 0.25);
  const conditionP = i.condition === "new" ? 1 : i.condition === "refurbished" ? 0.93 : 0.95;
  const pSuccess = i.replyRate * i.onShelfP * conditionP;

  const DF = convolve(D, F);
  const T = convolve(R, DF);
  const inTime = (pmf: Pmf, ps: number) => ps * cdfAt(pmf, slack);
  const pInTime = inTime(T, pSuccess);

  const meanT = mean(T);
  const failMinutes = i.timeoutMin + i.usualWaitMinutes * 0.5;
  const expectedMinutes = pSuccess * meanT + (1 - pSuccess) * failMinutes;

  const elapsed = Math.max(0, (i.now - i.lineDownAt) / 60000);
  const baselineRemaining = Math.max(30, i.usualWaitMinutes - elapsed);
  const perMin = i.costPerHour / 60;
  const expectedLossRs = expectedMinutes * perMin;
  const savesRs = (baselineRemaining - expectedMinutes) * perMin;
  const savesShare = Math.max(-1, Math.min(1, savesRs / (baselineRemaining * perMin)));

  // factors: P(in time) with this factor as it is, minus P with the factor at its ideal
  const factors: Factor[] = [];
  const pp = (x: number) => r1(x * 100);
  const shelfIdeal = inTime(T, i.replyRate * conditionP);
  factors.push({
    key: "shelf",
    label: "Chance it is on the shelf",
    impactPp: pp(pInTime - shelfIdeal),
    detail: `${Math.round(i.onShelfP * 100)}% from freshness (age of the count, stock-keeping, track record)`,
  });
  const replyIdeal = inTime(T, i.onShelfP * conditionP);
  factors.push({
    key: "reply-rate",
    label: "Answers pings",
    impactPp: pp(pInTime - replyIdeal),
    detail: `Answers ${Math.round(i.replyRate * 100)}% of pings`,
  });
  const fastReply = inTime(convolve(pointPmf(3), DF), pSuccess);
  factors.push({
    key: "reply-speed",
    label: "Reply speed",
    impactPp: pp(pInTime - fastReply),
    detail: `Usually replies in ${fmtDuration(i.replyMedianMin)}`,
  });
  const noTravel = inTime(convolve(R, F), pSuccess);
  factors.push({
    key: "travel",
    label: "Pickup and travel",
    impactPp: pp(pInTime - noTravel),
    detail: `About ${fmtDuration(i.travelMedianMin)} door to gate at this hour`,
  });
  if (i.fit === "caveat") {
    const noCaveat = inTime(convolve(R, convolve(D, lognormalPmf(i.fitMinutes, 0.25))), pSuccess);
    factors.push({ key: "caveat", label: "Fits with a caveat", impactPp: pp(pInTime - noCaveat), detail: `About ${CAVEAT_EXTRA_MIN} min extra to adapt` });
  }
  if (conditionP < 1) {
    factors.push({
      key: "condition",
      label: i.condition === "refurbished" ? "Refurbished" : "Used part",
      impactPp: pp(pInTime - inTime(T, i.replyRate * i.onShelfP)),
      detail: "Small chance it is rejected at fitting",
    });
  }
  factors.push({
    key: "deadline",
    label: "Time left to deadline",
    impactPp: 0,
    detail: slack > 0 ? `${fmtDuration(slack)} left; median restart in ${fmtDuration(quantile(T, 0.5))}` : "Deadline has passed",
  });

  return {
    pInTime: Math.round(pInTime * 1000) / 1000,
    pSuccess: Math.round(pSuccess * 1000) / 1000,
    expectedMinutes: Math.round(expectedMinutes),
    p10: quantile(T, 0.1),
    p50: quantile(T, 0.5),
    p90: quantile(T, 0.9),
    expectedLossRs: Math.round(expectedLossRs),
    savesRs: Math.round(savesRs),
    savesShare: Math.round(savesShare * 1000) / 1000,
    factors,
    sketch: sketch(T, Math.max(240, Math.min(720, slack + 60)), 10),
    components: [
      { label: "Reply", median: Math.round(i.replyMedianMin) },
      { label: "Pickup and travel", median: Math.round(i.travelMedianMin) },
      { label: "Fitting", median: Math.round(fitMed) },
    ],
  };
}
