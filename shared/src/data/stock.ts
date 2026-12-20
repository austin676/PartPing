// ~3,500 deliberately messy stock lines. Raw text is written the way each holder would write it
// (paper ledger, basic spreadsheet, tidy list), then matched to the catalogue by the identify engine,
// exactly as an import would be.
import type { Condition, Family, Holder, Part, StockLine, StockStyle } from "../types.ts";
import { rngFor, type Rng } from "../util/rng.ts";
import { DAY } from "../util/time.ts";
import { CATALOGUE, PART_BY_ID } from "./catalogue.ts";
import { identify } from "../engine/identify.ts";
import { cleanPrice, cleanQty } from "../engine/ingest.ts";
import { equivalentsOf } from "../engine/identify.ts";

const FAMILY_MIX: Record<string, Partial<Record<Family, number>>> = {
  bearings: { bearing: 8, "oil-seal": 2, coupling: 0.6, "v-belt": 0.5 },
  "power-transmission": { "v-belt": 6, "timing-belt": 1.5, coupling: 2, bearing: 2 },
  pneumatics: { "solenoid-valve": 4, cylinder: 3, fitting: 3 },
  "automation-electrical": { "prox-sensor": 3, "photo-sensor": 2, contactor: 3, relay: 3 },
  "mill-stores": { bearing: 3, "v-belt": 2, "oil-seal": 1.5, fitting: 1, relay: 1, contactor: 1, coupling: 1, "motor-part": 1 },
  seals: { "oil-seal": 8, bearing: 1 },
  "motor-spares": { "motor-part": 6, bearing: 2, contactor: 1, "oil-seal": 0.5 },
  "motor-rewinding": { "motor-part": 4, bearing: 4, "oil-seal": 1, contactor: 0.5 },
  "pump-repair": { "oil-seal": 4, bearing: 4, "motor-part": 1.5, coupling: 1 },
  "gearbox-repair": { bearing: 4, "oil-seal": 4, coupling: 2 },
};

const JUNK = ["Grease 1 kg tin", "Hex bolt M12x50", "Cotton waste", "Teflon tape", "Welding rod 3.15", "Emery paper 120", "Cable tie 200mm", "Loctite 243", "Spray paint grey", "Hacksaw blade"];

const MOVE_WEIGHT = { fast: 4, medium: 2, slow: 1 } as const;

function famParts(f: Family): Part[] {
  return CATALOGUE.filter((p) => p.family === f);
}

function messText(p: Part, style: StockStyle, r: Rng): string {
  const brand = p.brand ? `${p.brand} ` : "";
  const alias = p.aliases.length ? r.pick(p.aliases) : p.mpn;
  if (style === "tidy") return r.chance(0.85) ? `${brand}${p.mpn}` : `${brand}${alias}`;
  if (style === "spreadsheet") {
    const forms = [
      `${brand}${p.mpn}`,
      `${p.mpn}${p.brand ? ` ${p.brand}` : ""}`,
      `${brand}${p.mpn.replace(/-/g, " ")}`,
      alias,
      `${brand}${p.mpn}`.toLowerCase(),
    ];
    if (p.family === "bearing") forms.push(`BRG ${brand}${p.mpn}`);
    if (p.family === "v-belt") forms.push(`${p.mpn} ${p.brand ?? ""} V BELT`.trim());
    return r.pick(forms);
  }
  // paper ledger: lowercase, loose spacing, occasional slip
  let s: string;
  if (p.family === "bearing") {
    const d = String(p.spec["designation"]);
    const seal = p.spec["seal"] === "sealed" ? r.pick(["2rs", "2 rs", "rs", "2rs1", "sealed"]) : r.pick(["zz", "z", "2z"]);
    s = r.pick([`brg ${d} ${seal}`, `${d}-${seal} ${p.brand?.toLowerCase() ?? ""}`, `${d} ${seal}`, `${p.brand?.toLowerCase() ?? "brg"} ${d}${seal}`]);
    if (p.brand && p.brand !== "SKF" && r.chance(0.5)) s = `${p.brand.toLowerCase()} ${p.mpn.toLowerCase()}`;
  } else if (p.family === "v-belt") {
    s = r.pick([`${p.mpn.toLowerCase()} belt`, `${String(p.spec["section"]).toLowerCase()}-${p.spec["length"]} ${p.brand?.toLowerCase()}`, `v belt ${p.mpn}`, `${p.brand?.toLowerCase()} ${p.mpn}`]);
  } else {
    s = r.pick([`${brand}${p.mpn}`.toLowerCase(), alias.toLowerCase(), `${p.mpn.replace(/[-]/g, " ")}`.toLowerCase()]);
  }
  if (r.chance(0.12)) s = s.replace(/0/, "o");
  return s.replace(/\s+/g, " ").trim();
}

function messQty(qty: number, style: StockStyle, r: Rng): string {
  if (style === "tidy") return String(qty);
  if (style === "spreadsheet") return r.pick([String(qty), String(qty), `${qty} nos`, `${qty}`, `${qty}.0`]);
  const v = r.next();
  if (v < 0.08) return "-";
  if (v < 0.14) return "see shelf";
  if (v < 0.3) return `approx ${qty}`;
  if (v < 0.36) return `${qty}+`;
  return r.pick([`${qty} nos`, `${qty} nos`, String(qty), `${qty} pc`]);
}

function messPrice(price: number, style: StockStyle, r: Rng): string {
  const p = Math.round((price * r.range(0.9, 1.15)) / 5) * 5;
  if (style === "tidy") return r.chance(0.95) ? String(p) : "";
  if (style === "spreadsheet") return r.chance(0.7) ? r.pick([String(p), String(p), `Rs ${p}`]) : "";
  return r.chance(0.4) ? r.pick([`${p}/-`, `Rs ${p}`, `MRP ${p}`]) : "";
}

function confirmedDaysAgo(style: StockStyle, r: Rng): number {
  if (style === "tidy") return r.range(0, 30);
  if (style === "spreadsheet") return r.chance(0.6) ? r.range(0, 45) : r.range(45, 130);
  return r.chance(0.3) ? r.range(0, 30) : r.range(30, 240);
}

function conditionFor(kind: Holder["kind"], r: Rng): Condition {
  if (kind === "dealer") return "new";
  if (kind === "factory") return r.chance(0.85) ? "new" : "used-good";
  return r.weighted(["new", "refurbished", "used-good"] as Condition[], [5, 3, 2]);
}

/** Lines that make the pilot demo (Hingna fabrication, 6205-2RS) realistic and repeatable. */
const DEMO_LINES: { holderId: string; partId: string; raw: string; qty: string; price: string; days: number; condition?: Condition }[] = [
  { holderId: "d-wanadongri", partId: "brg-skf-6205-2rsh", raw: "SKF 6205-2RSH", qty: "6", price: "430", days: 2 },
  { holderId: "d-hingna-spares", partId: "brg-gen-6205-2rs", raw: "6205 2RS", qty: "approx 10", price: "Rs 185", days: 12 },
  { holderId: "f-tarang", partId: "brg-fag-6205-2rsr", raw: "FAG 6205-2RSR", qty: "2", price: "", days: 9 },
  { holderId: "f-kanhan", partId: "brg-gen-6205-2rs", raw: "brg 6205 2rs", qty: "see shelf", price: "", days: 163 },
  { holderId: "d-itwari-brg", partId: "brg-nsk-6205ddu", raw: "NSK 6205DDU", qty: "4 nos", price: "380", days: 20 },
  { holderId: "d-dandekar", partId: "brg-ntn-6205llu", raw: "NTN 6205LLU", qty: "3", price: "360", days: 5 },
  { holderId: "r-pandurang", partId: "brg-gen-6205-zz", raw: "6205 zz", qty: "3 nos", price: "", days: 30, condition: "new" },
  { holderId: "d-wadi-tools", partId: "brg-gen-6305-2rs", raw: "6305 2rs", qty: "5 nos", price: "320/-", days: 25 },
  { holderId: "d-shastri", partId: "brg-gen-6205-2rs", raw: "6205-2rs", qty: "1", price: "", days: 70 },
  { holderId: "f-nilgiri", partId: "brg-skf-6205-2rsh", raw: "SKF 6205-2RSH", qty: "1", price: "", days: 4 },
];

export function seedStock(holders: Holder[], now: number): StockLine[] {
  const lines: StockLine[] = [];
  for (const h of holders) {
    const r = rngFor("stock", h.id);
    const chosen = new Map<string, Part>();
    let target: number;
    if (h.kind === "dealer") {
      target = r.int(62, 92);
      const mix = FAMILY_MIX[h.subtype] ?? FAMILY_MIX["mill-stores"]!;
      const fams = Object.keys(mix) as Family[];
      const weights = fams.map((f) => mix[f]!);
      let guard = 0;
      while (chosen.size < target && guard++ < 2000) {
        const fam = r.weighted(fams, weights);
        const pool = famParts(fam);
        const p = r.weighted(pool, pool.map((x) => MOVE_WEIGHT[x.moveRate] * (x.brand ? 1 : 1.3)));
        chosen.set(p.id, p);
      }
    } else if (h.kind === "factory") {
      target = r.int(24, 44);
      for (const m of h.machines)
        for (const pid of m.usualParts) {
          const p = PART_BY_ID[pid]!;
          chosen.set(p.id, p);
          for (const e of equivalentsOf(pid).filter((x) => x.fit === "exact").slice(0, 2)) if (r.chance(0.4)) chosen.set(e.partId, PART_BY_ID[e.partId]!);
        }
      const fams: Family[] = ["bearing", "oil-seal", "v-belt", "fitting", "relay", "contactor", "prox-sensor", "motor-part"];
      let guard = 0;
      while (chosen.size < target && guard++ < 2000) {
        const pool = famParts(r.pick(fams));
        const p = r.weighted(pool, pool.map((x) => MOVE_WEIGHT[x.moveRate]));
        chosen.set(p.id, p);
      }
    } else {
      target = r.int(30, 46);
      const mix = FAMILY_MIX[h.subtype] ?? FAMILY_MIX["motor-rewinding"]!;
      const fams = Object.keys(mix) as Family[];
      const weights = fams.map((f) => mix[f]!);
      let guard = 0;
      while (chosen.size < target && guard++ < 2000) {
        const pool = famParts(r.weighted(fams, weights));
        const p = r.weighted(pool, pool.map((x) => MOVE_WEIGHT[x.moveRate] * (x.brand ? 0.6 : 1.5)));
        chosen.set(p.id, p);
      }
    }
    // the demo lines are placed explicitly below
    for (const d of DEMO_LINES) if (d.holderId === h.id) chosen.delete(d.partId);

    let n = 0;
    const push = (raw: string, qtyRaw: string, priceRaw: string, days: number, condition: Condition, movedDays: number, truth: string | null) => {
      n++;
      const id = identify(raw);
      const q = cleanQty(qtyRaw);
      const pr = cleanPrice(priceRaw);
      lines.push({
        id: `${h.id}-s${String(n).padStart(3, "0")}`,
        holderId: h.id,
        rawText: raw,
        partId: id.partId && id.confidence >= 0.5 ? id.partId : null,
        matchConfidence: id.confidence,
        qtyRaw,
        qty: q.qty,
        qtyApprox: q.approx,
        priceRaw,
        price: pr.price,
        shelf: `${r.pick(["R", "A", "B", "C", "S"])}${r.int(1, 12)}-${r.int(1, 6)}`,
        condition,
        lastConfirmedAt: Math.round(now - days * DAY),
        lastMovedAt: Math.round(now - movedDays * DAY),
        source: "seed",
        reservedQty: 0,
        reservedUntil: null,
        reservedFor: null,
      });
      void truth;
    };
    for (const p of chosen.values()) {
      const qty = h.kind === "dealer" ? r.int(1, p.moveRate === "fast" ? 18 : 8) : r.int(1, 4);
      const days = confirmedDaysAgo(h.stockStyle, r);
      const moved = p.moveRate === "fast" ? r.range(2, 90) : p.moveRate === "medium" ? r.range(10, 200) : r.range(30, 400);
      push(messText(p, h.stockStyle, r), messQty(qty, h.stockStyle, r), messPrice(p.price, h.stockStyle, r), days, conditionFor(h.kind, r), moved, p.id);
    }
    if (h.stockStyle !== "tidy") {
      const junk = r.int(1, 3);
      for (let j = 0; j < junk; j++) push(r.pick(JUNK), messQty(r.int(1, 20), h.stockStyle, r), "", confirmedDaysAgo(h.stockStyle, r), "new", r.range(10, 300), null);
    }
    for (const d of DEMO_LINES.filter((x) => x.holderId === h.id)) push(d.raw, d.qty, d.price, d.days, d.condition ?? "new", 40, d.partId);
  }
  return lines;
}

export { DEMO_LINES };
