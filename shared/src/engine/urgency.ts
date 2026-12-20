// Urgency drives wave size and reply timeout in outreach, and the "if it falls through" cost in outlook.
export type UrgencyLevel = "critical" | "high" | "normal";

export interface Urgency {
  level: UrgencyLevel;
  waveSize: number;
  timeoutMin: number;
  reason: string;
}

export function urgencyOf(r: { costPerHour: number; deadlineAt: number }, now: number): Urgency {
  const slack = (r.deadlineAt - now) / 60000;
  if (r.costPerHour >= 15000 || slack <= 180)
    return { level: "critical", waveSize: 4, timeoutMin: 8, reason: r.costPerHour >= 15000 ? `Rs ${r.costPerHour.toLocaleString("en-IN")}/h at stake` : "Under 3 h to deadline" };
  if (r.costPerHour >= 8000 || slack <= 360)
    return { level: "high", waveSize: 3, timeoutMin: 10, reason: r.costPerHour >= 8000 ? "Costly line" : "Under 6 h to deadline" };
  return { level: "normal", waveSize: 2, timeoutMin: 15, reason: "Standard urgency" };
}
