// Module 3: ingest. Turns a pasted/uploaded CSV, an Excel paste (tab separated) or rows typed from a paper
// ledger into stock lines. Auto-maps columns, cleans quantities/prices/dates, matches part text to the
// catalogue with a confidence score, and reports every row: clean / fixed / needs a look / rejected.
import { PART_BY_ID, compactKey, partLabel } from "../data/catalogue.ts";
import type { Condition } from "../types.ts";
import { DAY, istTime } from "../util/time.ts";
import { identify } from "./identify.ts";

export type RowOutcome = "clean" | "fixed" | "needs-look" | "rejected";
export type MappedField = "part" | "qty" | "price" | "shelf" | "date" | "condition";
export type ColumnMap = Record<MappedField, number | null>;

export interface IngestRow {
  row: number;
  cells: string[];
  partText: string;
  partId: string | null;
  partLabel: string | null;
  confidence: number;
  qtyRaw: string;
  qty: number | null;
  qtyApprox: boolean;
  priceRaw: string;
  price: number | null;
  shelf: string;
  condition: Condition;
  confirmedAt: number | null;
  outcome: RowOutcome;
  reasons: string[];
  fixes: string[];
}

export interface IngestReport {
  delimiter: string;
  hasHeader: boolean;
  headers: string[];
  mapping: ColumnMap;
  rows: IngestRow[];
  counts: Record<RowOutcome, number>;
}

const SEVERITY: Record<RowOutcome, number> = { clean: 0, fixed: 1, "needs-look": 2, rejected: 3 };
const worst = (a: RowOutcome, b: RowOutcome): RowOutcome => (SEVERITY[a] >= SEVERITY[b] ? a : b);

// ------------------------------------------------------------ CSV
export function detectDelimiter(text: string): string {
  const sample = text.split(/\r?\n/).slice(0, 8).join("\n");
  const counts: [string, number][] = [",", "\t", ";", "|"].map((d) => [d, sample.split(d).length - 1]);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0]![1] > 0 ? counts[0]![0] : ",";
}

/** RFC-4180-ish parser: quotes, escaped quotes, CRLF, embedded newlines. */
export function parseCsv(text: string, delimiter = detectDelimiter(text)): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else inQuotes = false;
      } else cell += c;
      continue;
    }
    if (c === '"' && cell.trim() === "") {
      inQuotes = true;
      cell = "";
    } else if (c === delimiter) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.map((r) => r.map((c) => c.trim()));
}

// ------------------------------------------------------------ column mapping
const HEADER_HINTS: Record<MappedField, RegExp> = {
  part: /part|item|desc|material|mat\.?|particular|product|name|spec|brg|code|number/i,
  qty: /qty|quantity|stock|nos|bal|balance|count|on ?hand|available|pcs/i,
  price: /rate|price|mrp|cost|amount|value|rs/i,
  shelf: /bin|rack|shelf|loc|location|almirah|place|row/i,
  date: /date|updated|checked|verified|last|dt/i,
  condition: /cond|new\/?used|state|status|grade/i,
};

export function autoMap(headers: string[], sample: string[][]): ColumnMap {
  const map: ColumnMap = { part: null, qty: null, price: null, shelf: null, date: null, condition: null };
  const used = new Set<number>();
  const order: MappedField[] = ["qty", "price", "shelf", "date", "condition", "part"];
  for (const f of order) {
    let bestCol: number | null = null;
    let bestScore = 0;
    headers.forEach((h, i) => {
      if (used.has(i)) return;
      let s = HEADER_HINTS[f].test(h) ? 2 : 0;
      // content evidence
      const vals = sample.map((r) => r[i] ?? "").filter(Boolean);
      if (vals.length) {
        const frac = (re: RegExp) => vals.filter((v) => re.test(v)).length / vals.length;
        if (f === "qty") s += frac(/^(approx\.?\s*)?~?\d+(\s*(nos?|pcs?|no\.?))?\.?\+?$|^-$|see shelf/i) * 1.5;
        if (f === "price") s += frac(/^(rs\.?|mrp|inr)?\s*[\d,]+(\.\d+)?\s*(\/-)?$/i) * 1.2 - (f === "price" && /qty|nos/i.test(h) ? 2 : 0);
        if (f === "date") s += frac(/^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$|^\d{4}-\d{2}-\d{2}$|^\d{1,2}\s*[a-z]{3}/i) * 2;
        if (f === "shelf") s += frac(/^[A-Z]{1,2}-?\d{1,2}(-\d+)?$|rack|bin|shelf/i) * 1.5;
        if (f === "condition") s += frac(/^(new|used|old|refurb|recond|good|ok)/i) * 2;
        if (f === "part") s += frac(/[A-Z]{0,4}\d{3,}|[A-Z]\d{2}/i) * 1.5;
      }
      if (s > bestScore) {
        bestScore = s;
        bestCol = i;
      }
    });
    if (bestCol !== null && bestScore >= 1) {
      map[f] = bestCol;
      used.add(bestCol);
    }
  }
  if (map.part === null) {
    // fall back to the widest text column
    let best = -1;
    let bestLen = 0;
    headers.forEach((_, i) => {
      if (used.has(i)) return;
      const len = sample.reduce((a, r) => a + (r[i]?.length ?? 0), 0);
      if (len > bestLen) {
        bestLen = len;
        best = i;
      }
    });
    if (best >= 0) map.part = best;
  }
  return map;
}

function looksLikeHeader(row: string[]): boolean {
  const joined = row.join(" ");
  const hits = Object.values(HEADER_HINTS).filter((re) => re.test(joined)).length;
  const digits = row.filter((c) => /\d{3,}/.test(c)).length;
  return hits >= 2 && digits === 0;
}

// ------------------------------------------------------------ cleaners
const WORD_NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, ek: 1, do: 2, teen: 3, char: 4, panch: 5, dozen: 12 };

export interface QtyClean {
  qty: number | null;
  approx: boolean;
  outcome: RowOutcome;
  note: string | null;
}

export function cleanQty(raw: string): QtyClean {
  const s = raw.trim().toLowerCase();
  if (s === "") return { qty: null, approx: false, outcome: "needs-look", note: "Quantity is blank" };
  if (/^-+$|^n\/?a$|^\?+$/.test(s)) return { qty: null, approx: false, outcome: "needs-look", note: `Quantity "${raw}": count unknown` };
  if (/see|shelf|check|ask|verify/.test(s)) return { qty: null, approx: true, outcome: "needs-look", note: `Quantity "${raw}": needs a physical count` };
  if (/^nil$|^none$|^0+$/.test(s)) return { qty: 0, approx: false, outcome: "clean", note: "Out of stock" };
  if (/^\d+$/.test(s)) return { qty: Number(s), approx: false, outcome: "clean", note: null };
  if (/^-\d+/.test(s)) return { qty: null, approx: false, outcome: "needs-look", note: `Negative quantity "${raw}"` };
  let m = /^(\d+)(\.0+)?\s*(nos?\.?|pcs?\.?|pieces?|units?|sets?|pairs?|ea|numbers?)?\.?$/.exec(s);
  if (m) return { qty: Number(m[1]), approx: false, outcome: "fixed", note: `"${raw}" read as ${Number(m[1])}` };
  m = /^(approx\.?|appx\.?|abt\.?|about|around|~|aprox\.?|apx\.?)\s*(\d+)\s*(nos?|pcs?)?\.?$/.exec(s);
  if (m) return { qty: Number(m[2]), approx: true, outcome: "fixed", note: `"${raw}" read as about ${Number(m[2])}` };
  m = /^(\d+)\s*\+$/.exec(s);
  if (m) return { qty: Number(m[1]), approx: true, outcome: "fixed", note: `"${raw}" read as at least ${Number(m[1])}` };
  m = /^(\d+)\s*(-|to)\s*(\d+)\s*(nos?|pcs?)?$/.exec(s);
  if (m) return { qty: Number(m[1]), approx: true, outcome: "fixed", note: `"${raw}" read as ${Number(m[1])} (lower end)` };
  m = /^([a-z]+)\s*(nos?|pcs?)?$/.exec(s);
  if (m && WORD_NUM[m[1]!] !== undefined) return { qty: WORD_NUM[m[1]!]!, approx: false, outcome: "fixed", note: `"${raw}" read as ${WORD_NUM[m[1]!]}` };
  return { qty: null, approx: false, outcome: "needs-look", note: `Quantity "${raw}" not understood` };
}

export function cleanPrice(raw: string): { price: number | null; outcome: RowOutcome; note: string | null } {
  const s = raw.trim();
  if (s === "" || s === "-") return { price: null, outcome: "clean", note: "No price given" };
  const m = /^(rs\.?|inr|mrp|₹)?\s*:?\s*([\d,]+(\.\d+)?)\s*(\/-|rs\.?|inr)?\s*(each|ea|per\s*(pc|no))?$/i.exec(s);
  if (m) {
    const v = Number(m[2]!.replace(/,/g, ""));
    const decorated = Boolean(m[1] || m[4] || m[5] || /,/.test(m[2]!));
    if (v <= 0) return { price: null, outcome: "needs-look", note: `Price "${raw}" is zero` };
    return { price: Math.round(v), outcome: decorated ? "fixed" : "clean", note: decorated ? `Price "${raw}" read as Rs ${Math.round(v)}` : null };
  }
  return { price: null, outcome: "needs-look", note: `Price "${raw}" not understood` };
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

export function cleanDate(raw: string, now: number): { at: number | null; outcome: RowOutcome; note: string | null } {
  const s = raw.trim().toLowerCase();
  if (!s) return { at: now, outcome: "fixed", note: "No date: counted as confirmed at import" };
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  let y = 0, mo = 0, d = 0;
  if (m) [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(s))) {
    d = Number(m[1]);
    mo = Number(m[2]);
    y = Number(m[3]);
    if (y < 100) y += 2000;
  } else if ((m = /^(\d{1,2})[\s-]*([a-z]{3})[a-z]*[\s-]*(\d{2,4})?$/.exec(s)) && MONTHS[m[2]!]) {
    d = Number(m[1]);
    mo = MONTHS[m[2]!]!;
    y = m[3] ? Number(m[3]) : new Date(now).getUTCFullYear();
    if (y < 100) y += 2000;
  } else return { at: null, outcome: "needs-look", note: `Date "${raw}" not understood` };
  const daysInMonth = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth) return { at: null, outcome: "needs-look", note: `Date "${raw}" is not a real date (dd/mm/yyyy expected)` };
  let at = istTime(y, mo, d, 12, 0);
  if (at > now + DAY) {
    if (!m[3] && /[a-z]/.test(s)) at = istTime(y - 1, mo, d, 12, 0);
    else return { at: null, outcome: "needs-look", note: `Date "${raw}" is in the future` };
  }
  return { at: Math.min(at, now), outcome: "clean", note: null };
}

export function cleanCondition(raw: string): Condition {
  const s = raw.trim().toLowerCase();
  if (/refurb|recond|rewound|repaired/.test(s)) return "refurbished";
  if (/used|old|second|removed/.test(s)) return "used-good";
  return "new";
}

// ------------------------------------------------------------ main
export interface IngestOptions {
  now: number;
  mapping?: Partial<ColumnMap>;
  hasHeader?: boolean;
  delimiter?: string;
}

export function cleanRow(cells: string[], mapping: ColumnMap, rowNo: number, now: number): IngestRow {
  const get = (f: MappedField) => (mapping[f] === null ? "" : (cells[mapping[f]!] ?? "").trim());
  const partText = get("part");
  const reasons: string[] = [];
  const fixes: string[] = [];
  let outcome: RowOutcome = "clean";
  const base: IngestRow = {
    row: rowNo, cells, partText, partId: null, partLabel: null, confidence: 0, qtyRaw: get("qty"), qty: null, qtyApprox: false,
    priceRaw: get("price"), price: null, shelf: get("shelf"), condition: cleanCondition(get("condition")), confirmedAt: null,
    outcome: "clean", reasons, fixes,
  };
  if (cells.every((c) => c.trim() === "")) {
    return { ...base, outcome: "rejected", reasons: ["Blank row"] };
  }
  if (!partText) return { ...base, outcome: "rejected", reasons: ["No part text in this row"] };
  if (/^(total|grand total|sub ?total|page \d+)/i.test(partText)) return { ...base, outcome: "rejected", reasons: [`"${partText}" is a total line, not stock`] };

  const id = identify(partText);
  let partId: string | null = null;
  if (id.partId && id.confidence >= 0.5) {
    partId = id.partId;
    const p = PART_BY_ID[partId]!;
    const exactKey = compactKey(partText) === compactKey(p.mpn) || compactKey(partText) === compactKey(`${p.brand ?? ""}${p.mpn}`);
    if (id.confidence >= 0.93 && exactKey) {
      // clean
    } else if (id.confidence >= 0.8) {
      outcome = worst(outcome, "fixed");
      fixes.push(`"${partText}" matched to ${partLabel(p)} (${Math.round(id.confidence * 100)}%, ${id.matchedOn})`);
    } else {
      outcome = worst(outcome, "needs-look");
      reasons.push(`Best guess ${partLabel(p)} at ${Math.round(id.confidence * 100)}%: confirm or pick another`);
    }
  } else {
    return {
      ...base,
      confidence: id.confidence,
      outcome: "rejected",
      reasons: [
        id.candidates.length
          ? `"${partText}" not recognised as a catalogue part (closest: ${partLabel(PART_BY_ID[id.candidates[0]!.partId]!)} at ${Math.round(id.candidates[0]!.score * 100)}%)`
          : `"${partText}" is not in the parts catalogue (consumables and fasteners are out of scope)`,
      ],
    };
  }

  const q = cleanQty(base.qtyRaw);
  outcome = worst(outcome, q.outcome);
  if (q.note) (q.outcome === "fixed" || q.outcome === "clean" ? fixes : reasons).push(q.note);
  const pr = cleanPrice(base.priceRaw);
  outcome = worst(outcome, pr.outcome);
  if (pr.note && pr.outcome !== "clean") (pr.outcome === "fixed" ? fixes : reasons).push(pr.note);
  const dt = cleanDate(mapping.date === null ? "" : get("date"), now);
  outcome = worst(outcome, dt.outcome);
  if (dt.note) (dt.outcome === "fixed" ? fixes : reasons).push(dt.note);

  return {
    ...base,
    partId,
    partLabel: partLabel(PART_BY_ID[partId]!),
    confidence: id.confidence,
    qty: q.qty,
    qtyApprox: q.approx,
    price: pr.price,
    confirmedAt: dt.at,
    outcome,
    reasons,
    fixes,
  };
}

export function ingest(text: string, opts: IngestOptions): IngestReport {
  const delimiter = opts.delimiter ?? detectDelimiter(text);
  const grid = parseCsv(text, delimiter).filter((r, i, all) => !(i === all.length - 1 && r.every((c) => c === "")));
  const hasHeader = opts.hasHeader ?? (grid.length > 0 && looksLikeHeader(grid[0]!));
  const width = Math.max(0, ...grid.map((r) => r.length));
  const headers = hasHeader ? grid[0]!.map((h, i) => h || `Column ${i + 1}`) : Array.from({ length: width }, (_, i) => `Column ${i + 1}`);
  while (headers.length < width) headers.push(`Column ${headers.length + 1}`);
  const body = hasHeader ? grid.slice(1) : grid;
  const auto = autoMap(headers, body.slice(0, 30));
  const mapping: ColumnMap = { ...auto, ...(opts.mapping ?? {}) };
  const headerKey = hasHeader ? grid[0]!.join("|").toLowerCase() : null;
  const seen = new Map<string, number>();
  const rows = body.map((cells, i) => {
    const rowNo = i + (hasHeader ? 2 : 1);
    if (headerKey && cells.join("|").toLowerCase() === headerKey) {
      return { ...cleanRow([], mapping, rowNo, opts.now), cells, outcome: "rejected" as RowOutcome, reasons: ["Repeated header row"] };
    }
    const r = cleanRow(cells, mapping, rowNo, opts.now);
    if (r.partId && r.outcome !== "rejected") {
      const key = `${r.partId}|${r.shelf.toLowerCase()}`;
      const prev = seen.get(key);
      if (prev !== undefined) {
        r.outcome = worst(r.outcome, "needs-look");
        r.reasons.push(`Same part and shelf as row ${prev}: duplicate or a second lot?`);
      } else seen.set(key, rowNo);
    }
    return r;
  });
  const counts: Record<RowOutcome, number> = { clean: 0, fixed: 0, "needs-look": 0, rejected: 0 };
  for (const r of rows) counts[r.outcome]++;
  return { delimiter, hasHeader, headers, mapping, rows, counts };
}

/** Paper-ledger entry: one typed line "6205 2rs, 4, R2" or separate fields. */
export function ledgerEntry(part: string, qty: string, shelf: string, now: number, rowNo = 1): IngestRow {
  return cleanRow([part, qty, shelf], { part: 0, qty: 1, shelf: 2, price: null, date: null, condition: null }, rowNo, now);
}
