// Display helpers for the web app (pure; unit tested).
import { fmtDuration, fmtInr, fmtTime, DAY } from "@partping/shared";

export const pct = (p: number) => `${Math.round(p * 100)}%`;

export function agoLabel(at: number, now: number): string {
  const d = (now - at) / DAY;
  if (d < 1 / 24) return "just now";
  if (d < 1) return `${Math.round(d * 24)} h ago`;
  if (d < 2) return "yesterday";
  if (d < 60) return `${Math.round(d)} days ago`;
  return `${Math.round(d / 30)} months ago`;
}

export function kindLabel(kind: string): string {
  return kind === "factory" ? "Factory stores" : kind === "dealer" ? "Dealer counter" : kind === "repair" ? "Repair shop" : kind;
}

export function styleLabel(s: string): string {
  return s === "paper" ? "Paper ledger" : s === "spreadsheet" ? "Basic spreadsheet" : "Tidy list";
}

export function modeLabel(m: string): string {
  return m === "runner" ? "Own runner (bike)" : m === "holder-delivers" ? "Holder delivers" : m === "tempo" ? "Local tempo" : m;
}

export function rankLabel(m: string): string {
  return m === "fastest" ? "Fastest restart" : m === "certain" ? "Most certain" : m === "cost" ? "Lowest total cost" : "Exact part only";
}

export function statusLabel(s: string): string {
  const map: Record<string, string> = {
    searching: "Searching",
    pinging: "Pinging holders",
    confirmed: "Confirmed",
    dispatched: "On the way",
    "at-gate": "At the gate",
    fitting: "Fitting",
    running: "Line running",
    unfilled: "No confirmation",
    sent: "Sent",
    seen: "Seen",
    yes: "Yes",
    equivalent: "Equivalent",
    no: "No",
    "no-reply": "No reply",
    cancelled: "Cancelled",
    queued: "Queued",
  };
  return map[s] ?? s;
}

/** Split text into [text, highlighted] runs from inclusive index ranges (fuse.js match indices). */
export function highlightRuns(text: string, ranges: readonly (readonly [number, number])[]): { t: string; hit: boolean }[] {
  if (!ranges.length) return [{ t: text, hit: false }];
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  const out: { t: string; hit: boolean }[] = [];
  let i = 0;
  for (const [s, e] of sorted) {
    if (e < i) continue;
    const start = Math.max(s, i);
    if (start > i) out.push({ t: text.slice(i, start), hit: false });
    out.push({ t: text.slice(start, e + 1), hit: true });
    i = e + 1;
  }
  if (i < text.length) out.push({ t: text.slice(i), hit: false });
  return out.filter((r) => r.t.length > 0);
}

export function meterValues(lineDownAt: number, now: number, costPerHour: number) {
  const minutes = Math.max(0, (now - lineDownAt) / 60000);
  return { minutes, rupees: (minutes / 60) * costPerHour };
}

export { fmtDuration, fmtInr, fmtTime };
