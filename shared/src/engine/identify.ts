// Module 2: identify. Normalises messy part text and finds the canonical catalogue part plus its
// interchangeable equivalents (exact / fits with a caveat).
import { CATALOGUE, INTERCHANGE_INDEX, PART_BY_ID, compactKey } from "../data/catalogue.ts";
import type { EquivalentPart, Identification, Part } from "../types.ts";

const BRAND_WORDS: Record<string, string> = {
  SKF: "SKF",
  FAG: "FAG",
  NSK: "NSK",
  NTN: "NTN",
  GATES: "Gates",
  FENNI: "Fenni",
  FENNER: "Fenni",
  OMRON: "Omron",
  FESTO: "Festo",
  SCHNEIDER: "Schneider",
  TELEMECANIQUE: "Schneider",
  TE: "Schneider",
};

const NOISE = new Set([
  "BRG", "BRGS", "BEARING", "BEARINGS", "BALL", "DEEP", "GROOVE", "NOS", "NO", "PCS", "PC", "PIECE", "QTY", "NEW", "USED", "OLD",
  "MAKE", "TYPE", "SIZE", "PART", "SPARE", "ORIGINAL", "ORG", "DUPLICATE", "THE", "OF", "FOR", "AND", "WITH", "ITEM",
]);

export interface KeyEntry {
  partId: string;
  key: string;
  kind: "mpn" | "alias" | "brand+mpn";
}

export interface IdentifyIndex {
  byKey: Map<string, KeyEntry[]>;
  entries: KeyEntry[];
  partTokens: Map<string, Set<string>>;
}

let defaultIndex: IdentifyIndex | null = null;

export function buildIndex(parts: Part[] = CATALOGUE): IdentifyIndex {
  const byKey = new Map<string, KeyEntry[]>();
  const entries: KeyEntry[] = [];
  const partTokens = new Map<string, Set<string>>();
  const push = (e: KeyEntry) => {
    if (!e.key) return;
    const list = byKey.get(e.key) ?? [];
    if (!list.some((x) => x.partId === e.partId)) {
      list.push(e);
      byKey.set(e.key, list);
      entries.push(e);
    }
  };
  for (const p of parts) {
    push({ partId: p.id, key: compactKey(p.mpn), kind: "mpn" });
    if (p.brand) push({ partId: p.id, key: compactKey(`${p.brand} ${p.mpn}`), kind: "brand+mpn" });
    for (const a of p.aliases) push({ partId: p.id, key: compactKey(a), kind: "alias" });
    partTokens.set(p.id, new Set(tokenize(`${p.mpn} ${p.name} ${p.brand ?? ""} ${p.aliases.join(" ")}`)));
  }
  return { byKey, entries, partTokens };
}

function index(): IdentifyIndex {
  if (!defaultIndex) defaultIndex = buildIndex();
  return defaultIndex;
}

function tokenize(s: string): string[] {
  return s
    .toUpperCase()
    .replace(/[^A-Z0-9/]+/g, " ")
    .split(" ")
    .filter((t) => t.length > 0 && !NOISE.has(t));
}

/** Fix common typing slips inside numbers: O->0, I/L->1, S->5 when sandwiched by digits. */
export function fixDigitTypos(s: string): string {
  let out = s.toUpperCase();
  for (let i = 0; i < 2; i++) {
    out = out
      .replace(/(\d)O(?=\d)/g, "$10")
      .replace(/(\d)[IL](?=\d)/g, "$11")
      .replace(/(\d)S(?=\d)/g, "$15")
      .replace(/^O(?=\d{3})/g, "0");
  }
  // "62O5" -> "6205" where O follows 2+ digits at the end of a number
  out = out.replace(/(\d{2,})O\b/g, "$10");
  return out;
}

export interface Normalised {
  cleaned: string;
  compact: string;
  brand: string | null;
  tokens: string[];
}

export function normalisePartText(raw: string): Normalised {
  let s = fixDigitTypos(raw.trim());
  s = s.replace(/[_]+/g, " ").replace(/\s+/g, " ");
  let brand: string | null = null;
  const words = s.split(/[\s,;:()]+/).filter(Boolean);
  const kept: string[] = [];
  for (const w of words) {
    const b = BRAND_WORDS[w.replace(/[^A-Z]/g, "")];
    if (b && w.replace(/[^A-Z]/g, "").length >= 2 && !(w === "TE" && words.length < 3)) {
      brand = brand ?? b;
      continue;
    }
    kept.push(w);
  }
  const cleaned = kept.join(" ");
  return { cleaned, compact: compactKey(cleaned), brand, tokens: tokenize(cleaned) };
}

// ------------------------------------------------------------ structured parsers
const SEAL_SUFFIX: [RegExp, "sealed" | "shielded", string | null][] = [
  [/^2RS1$/, "sealed", "SKF"],
  [/^2RSH$/, "sealed", "SKF"],
  [/^2RSR$/, "sealed", "FAG"],
  [/^DDU$|^DU$/, "sealed", "NSK"],
  [/^LLU$|^LU$/, "sealed", "NTN"],
  [/^2RS$|^RS2$|^RSRS$|^RS$|^2RSC3$|^RS2RS$/, "sealed", null],
  [/^2ZR$/, "shielded", "FAG"],
  [/^2Z$/, "shielded", null],
  [/^ZZ$|^Z$|^2ZZ$/, "shielded", null],
];

function parseBearing(n: Normalised): { designation: string; seal: "sealed" | "shielded" | null; brand: string | null } | null {
  const m = /(?:^|[^0-9])(6[0-3]\d{2})(?![0-9])\s*[-.\s/]?\s*([0-9A-Z ]{0,6})/.exec(n.cleaned);
  if (!m) return null;
  const designation = m[1]!;
  let suffix = (m[2] ?? "").replace(/\s+/g, "").replace(/C3$/, "");
  suffix = suffix.replace(/^(2RS1|2RSH|2RSR|2RS|RS2|RSRS|DDU|LLU|2ZR|2Z|ZZ|RS|DU|LU|Z).*$/, "$1");
  let seal: "sealed" | "shielded" | null = null;
  let brand: string | null = null;
  for (const [re, s, b] of SEAL_SUFFIX) {
    if (re.test(suffix)) {
      seal = s;
      brand = b;
      break;
    }
  }
  if (!seal) {
    if (/SEAL|RUBBER|\bRS\b/.test(n.cleaned)) seal = "sealed";
    else if (/SHIELD|METAL|\bZZ\b/.test(n.cleaned)) seal = "shielded";
  }
  return { designation, seal, brand };
}

function parseVBelt(n: Normalised, rawUpper: string): { section: string; length: number } | null {
  const m = /(?:^|[^A-Z0-9])([ABC])\s*-?\s*(\d{2,3})(?![0-9])/.exec(` ${n.cleaned}`);
  if (!m) return null;
  const looksLikeBelt = /BELT|V\s*-?\s*BELT|FENNI|FENNER|GATES/.test(rawUpper) || /^[ABC]\s*-?\s*\d{2,3}$/.test(n.cleaned.trim());
  if (!looksLikeBelt) return null;
  return { section: m[1]!, length: Number(m[2]) };
}

// ------------------------------------------------------------ fuzzy helpers
/** Optimal string alignment distance (Levenshtein + adjacent transpositions), with early exit above max. */
export function levenshtein(a: string, b: string, max = 99): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2 = new Array<number>(b.length + 1).fill(0);
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = new Array<number>(b.length + 1);
    cur[0] = i;
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2]! + 1);
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length]!;
}

function similarity(a: string, b: string): number {
  if (!a || !b) return 0;
  const d = levenshtein(a, b, Math.max(a.length, b.length));
  return 1 - d / Math.max(a.length, b.length);
}

function pickBrandVariant(specKey: string, brand: string | null): Part | null {
  const group = CATALOGUE.filter((p) => p.specKey === specKey);
  if (group.length === 0) return null;
  if (brand) {
    const b = group.find((p) => p.brand === brand);
    if (b) return b;
  }
  return group.find((p) => p.brand === null) ?? group[0]!;
}

export function equivalentsOf(partId: string): EquivalentPart[] {
  const list = INTERCHANGE_INDEX.get(partId) ?? [];
  return list
    .map((e) => ({ partId: e.partId, fit: e.fit, caveat: e.caveat }))
    .sort((a, b) => (a.fit === b.fit ? a.partId.localeCompare(b.partId) : a.fit === "exact" ? -1 : 1));
}

/** Fit of `candidate` as a replacement for `wanted`. */
export function fitBetween(wanted: string, candidate: string): { fit: "exact" | "caveat" | "no"; caveat: string | null } {
  if (wanted === candidate) return { fit: "exact", caveat: null };
  const e = (INTERCHANGE_INDEX.get(wanted) ?? []).find((x) => x.partId === candidate);
  return e ? { fit: e.fit, caveat: e.caveat } : { fit: "no", caveat: null };
}

export interface IdentifyOptions {
  limit?: number;
  idx?: IdentifyIndex;
}

/** Identify a part from free text such as "6205 2rs", "skf 6205-2RS1", "B-52 fenni belt" or "LC1D18". */
export function identify(query: string, opts: IdentifyOptions = {}): Identification {
  const idx = opts.idx ?? index();
  const limit = opts.limit ?? 6;
  const n = normalisePartText(query);
  const notes: string[] = [];
  const rawUpper = query.toUpperCase();
  const scored = new Map<string, { score: number; matchedOn: string }>();
  const bump = (partId: string, score: number, matchedOn: string) => {
    const cur = scored.get(partId);
    if (!cur || cur.score < score) scored.set(partId, { score: Math.min(1, score), matchedOn });
  };

  if (n.compact.length === 0) {
    return { query, normalised: "", partId: null, confidence: 0, matchedOn: "empty", candidates: [], equivalents: [], notes: ["Type a part number or description."] };
  }

  // 1. exact key hits
  const tryKeys = [n.compact, n.brand ? compactKey(`${n.brand} ${n.cleaned}`) : null].filter(Boolean) as string[];
  for (const k of tryKeys) {
    for (const e of idx.byKey.get(k) ?? []) {
      const p = PART_BY_ID[e.partId]!;
      const brandOk = !n.brand || p.brand === n.brand;
      bump(e.partId, e.kind === "alias" ? (brandOk ? 0.95 : 0.85) : brandOk ? 1 : 0.88, e.kind === "alias" ? "alias" : "part number");
    }
  }

  // 2. bearing designation parser
  const brg = parseBearing(n);
  if (brg) {
    const seal = brg.seal ?? "sealed";
    if (!brg.seal) notes.push("Seal type not given: assuming sealed (2RS). Shielded (ZZ) shown as a caveat fit.");
    const brand = n.brand ?? brg.brand;
    const part = pickBrandVariant(`bearing|${brg.designation}|${seal}`, brand);
    if (part) {
      bump(part.id, brg.seal ? (brand && part.brand === brand ? 0.97 : 0.94) : 0.82, "bearing designation");
      if (brand && part.brand !== brand) notes.push(`${brand} ${brg.designation} not in the catalogue; matched the ISO designation.`);
    }
  }

  // 3. V-belt parser
  const belt = parseVBelt(n, rawUpper);
  if (belt) {
    const part = pickBrandVariant(`vbelt|${belt.section}|${belt.length}`, n.brand);
    if (part) bump(part.id, 0.93, "belt section and length");
    else notes.push(`${belt.section}${belt.length} is not a stocked length in the catalogue.`);
  }

  // 4. fuzzy over keys and tokens (skipped when a structured match is already strong)
  const strong = [...scored.values()].some((v) => v.score >= 0.93);
  if (n.compact.length >= 3 && !strong) {
    const qTokens = new Set(n.tokens);
    for (const e of idx.entries) {
      if (scored.has(e.partId) && scored.get(e.partId)!.score >= 0.9) continue;
      let s = 0;
      let on = "";
      if (Math.abs(e.key.length - n.compact.length) <= 4) {
        const sim = similarity(n.compact, e.key);
        if (sim > s) {
          s = sim * 0.9;
          on = "similar part number";
        }
      }
      if (n.compact.length >= 4 && e.key.length >= 4 && (e.key.includes(n.compact) || n.compact.includes(e.key))) {
        const cov = Math.min(n.compact.length, e.key.length) / Math.max(n.compact.length, e.key.length);
        const v = 0.55 + 0.35 * cov;
        if (v > s) {
          s = v;
          on = "partial part number";
        }
      }
      if (qTokens.size > 0) {
        const pt = idx.partTokens.get(e.partId)!;
        let hit = 0;
        for (const t of qTokens) if (pt.has(t)) hit++;
        const j = hit / qTokens.size;
        const v = j * 0.78 * Math.min(1, qTokens.size / 2);
        if (v > s) {
          s = v;
          on = "description words";
        }
      }
      if (s > 0.45) {
        const p = PART_BY_ID[e.partId]!;
        if (n.brand && p.brand && p.brand !== n.brand) s -= 0.08;
        if (n.brand && p.brand === n.brand) s += 0.03;
        bump(e.partId, s, on);
      }
    }
  }

  const candidates = [...scored.entries()]
    .map(([partId, v]) => ({ partId, score: Math.round(v.score * 1000) / 1000, matchedOn: v.matchedOn }))
    .sort((a, b) => b.score - a.score || (PART_BY_ID[a.partId]!.brand === null ? -1 : 1) || a.partId.localeCompare(b.partId))
    .slice(0, limit);

  const best = candidates[0];
  if (!best || best.score < 0.5) {
    return {
      query,
      normalised: n.cleaned,
      partId: null,
      confidence: best?.score ?? 0,
      matchedOn: "none",
      candidates,
      equivalents: [],
      notes: [...notes, "No confident match. Pick from the suggestions or describe the part (size, type)."],
    };
  }
  if (best.matchedOn === "similar part number" && best.score < 0.85) notes.push("Matched a near spelling of the part number; check the stamp on the old part.");
  return {
    query,
    normalised: n.cleaned,
    partId: best.partId,
    confidence: best.score,
    matchedOn: best.matchedOn,
    candidates,
    equivalents: equivalentsOf(best.partId),
    notes,
  };
}
