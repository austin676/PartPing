// Part catalogue (~450 items) and the interchange graph between them.
// Brand names identify parts only (as printed on the part). No brand is a stockist in PartPing.
import type { Family, InterchangeEdge, MoveRate, Part } from "../types.ts";

export const FAMILY_LABEL: Record<Family, string> = {
  bearing: "Bearings",
  "v-belt": "V-belts",
  "timing-belt": "Timing belts",
  "prox-sensor": "Proximity sensors",
  "photo-sensor": "Photo sensors",
  "solenoid-valve": "Solenoid valves",
  cylinder: "Pneumatic cylinders",
  fitting: "Pneumatic fittings",
  contactor: "Contactors",
  relay: "Relays",
  "motor-part": "Motor parts",
  coupling: "Couplings",
  "oil-seal": "Oil seals",
};

export const FAMILIES = Object.keys(FAMILY_LABEL) as Family[];

/** Typical minutes to fit the part once it is at the machine. */
export const FIT_MINUTES: Record<Family, number> = {
  bearing: 50,
  "v-belt": 20,
  "timing-belt": 35,
  "prox-sensor": 20,
  "photo-sensor": 25,
  "solenoid-valve": 25,
  cylinder: 40,
  fitting: 10,
  contactor: 25,
  relay: 10,
  "motor-part": 30,
  coupling: 45,
  "oil-seal": 40,
};

export function compactKey(s: string): string {
  return s.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

const parts: Part[] = [];
const edges: InterchangeEdge[] = [];

function add(p: Omit<Part, "id" | "fitMinutes" | "aliases"> & { aliases?: string[]; id?: string; fitMinutes?: number }) {
  const id = p.id ?? slug(`${p.family === "bearing" ? "brg" : p.family}-${p.brand ?? "gen"}-${p.mpn}`);
  const part: Part = {
    ...p,
    id,
    aliases: p.aliases ?? [],
    fitMinutes: p.fitMinutes ?? FIT_MINUTES[p.family],
  };
  parts.push(part);
  return part;
}

// ---------------------------------------------------------------- bearings
const BEARING_SIZES: [string, number, number, number, number][] = [
  // designation, bore, OD, width, generic price (Rs)
  ["6003", 17, 35, 10, 95],
  ["6004", 20, 42, 12, 120],
  ["6005", 25, 47, 12, 140],
  ["6006", 30, 55, 13, 170],
  ["6201", 12, 32, 10, 85],
  ["6202", 15, 35, 11, 95],
  ["6203", 17, 40, 12, 110],
  ["6204", 20, 47, 14, 140],
  ["6205", 25, 52, 15, 170],
  ["6206", 30, 62, 16, 230],
  ["6207", 35, 72, 17, 310],
  ["6208", 40, 80, 18, 390],
  ["6209", 45, 85, 19, 460],
  ["6210", 50, 90, 20, 540],
  ["6302", 15, 42, 13, 140],
  ["6303", 17, 47, 14, 170],
  ["6304", 20, 52, 15, 210],
  ["6305", 25, 62, 17, 290],
];
const FAST_BEARINGS = new Set(["6203", "6204", "6205", "6206", "6207", "6305"]);

type SealKind = "sealed" | "shielded";
const BEARING_BRANDS: { brand: string | null; mult: number; mpn: (d: string, s: SealKind) => string; aliases: (d: string, s: SealKind) => string[] }[] = [
  {
    brand: null,
    mult: 1,
    mpn: (d, s) => (s === "sealed" ? `${d}-2RS` : `${d}-ZZ`),
    aliases: (d, s) => (s === "sealed" ? [`${d} 2RS`, `${d}RS`, `${d}-RS`, `${d}-2RS-C3`] : [`${d} ZZ`, `${d}Z`, `${d}-2Z`]),
  },
  {
    brand: "SKF",
    mult: 2.4,
    mpn: (d, s) => (s === "sealed" ? `${d}-2RSH` : `${d}-2Z`),
    aliases: (d, s) => (s === "sealed" ? [`${d}-2RS1`, `${d} 2RSH`, `${d}-2RSH/C3`] : [`${d}-2Z/C3`]),
  },
  {
    brand: "FAG",
    mult: 2.2,
    mpn: (d, s) => (s === "sealed" ? `${d}-2RSR` : `${d}-2ZR`),
    aliases: (d, s) => (s === "sealed" ? [`${d}-2RSR-C3`, `${d}.2RSR`] : [`${d}-2ZR-C3`, `${d}.2ZR`]),
  },
  {
    brand: "NSK",
    mult: 2.1,
    mpn: (d, s) => (s === "sealed" ? `${d}DDU` : `${d}ZZ`),
    aliases: (d, s) => (s === "sealed" ? [`${d}-DDU`, `${d}DDUCM`] : [`${d}ZZCM`]),
  },
  {
    brand: "NTN",
    mult: 2.0,
    mpn: (d, s) => (s === "sealed" ? `${d}LLU` : `${d}ZZ`),
    aliases: (d, s) => (s === "sealed" ? [`${d}-LLU`, `${d}LLUC3`] : [`${d}ZZC3`]),
  },
];

for (const [d, bore, od, w, price] of BEARING_SIZES) {
  for (const seal of ["sealed", "shielded"] as SealKind[]) {
    for (const b of BEARING_BRANDS) {
      const brandMove: MoveRate = FAST_BEARINGS.has(d) ? "fast" : d.startsWith("60") || d.startsWith("63") ? "slow" : "medium";
      add({
        family: "bearing",
        brand: b.brand,
        mpn: b.mpn(d, seal),
        name: `Deep groove ball bearing ${bore}x${od}x${w}, ${seal === "sealed" ? "rubber sealed both sides" : "metal shielded both sides"}`,
        spec: { designation: d, bore, od, width: w, seal },
        specKey: `bearing|${d}|${seal}`,
        aliases: b.aliases(d, seal),
        price: Math.round((price * b.mult * (seal === "sealed" ? 1.08 : 1)) / 5) * 5,
        criticality: "A",
        moveRate: brandMove,
      });
    }
  }
}

// ---------------------------------------------------------------- V-belts and timing belts
const VBELT_SECTIONS: { section: "A" | "B" | "C"; lengths: number[]; perInch: number }[] = [
  { section: "A", lengths: [30, 33, 36, 39, 42, 45, 48, 51, 54, 57, 60], perInch: 5.2 },
  { section: "B", lengths: Array.from({ length: 25 }, (_, i) => 40 + i), perInch: 7.4 },
  { section: "C", lengths: [60, 70, 80, 90, 100, 110, 120], perInch: 12.5 },
];
for (const s of VBELT_SECTIONS) {
  for (const len of s.lengths) {
    for (const brand of ["Fenni", "Gates"]) {
      add({
        family: "v-belt",
        brand,
        mpn: `${s.section}${len}`,
        name: `Classical V-belt ${s.section}-section, ${len} in inside length`,
        spec: { section: s.section, length: len },
        specKey: `vbelt|${s.section}|${len}`,
        aliases: [`${s.section}-${len}`, `${s.section} ${len}`, `${s.section}${len} ${brand.toUpperCase()}`],
        price: Math.round((s.perInch * len * (brand === "Gates" ? 1.15 : 1)) / 5) * 5,
        criticality: "A",
        moveRate: s.section === "B" && len >= 44 && len <= 56 ? "fast" : "medium",
      });
    }
  }
}
const TIMING: [pitch: "5M" | "8M", length: number, width: number, price: number][] = [
  ["5M", 450, 15, 620],
  ["5M", 565, 15, 700],
  ["5M", 800, 25, 1150],
  ["5M", 1000, 25, 1380],
  ["8M", 800, 30, 1650],
  ["8M", 1000, 30, 1980],
  ["8M", 1200, 30, 2350],
  ["8M", 1600, 50, 4200],
];
for (const [pitch, len, wid, price] of TIMING) {
  add({
    family: "timing-belt",
    brand: "Gates",
    mpn: `${len}-${pitch}GT-${wid}`,
    name: `Timing belt ${pitch} pitch, ${len} mm pitch length, ${wid} mm wide`,
    spec: { pitch, length: len, width: wid },
    specKey: `timing|${pitch}|${len}|${wid}`,
    aliases: [`${len}${pitch}${wid}`, `${pitch}-${len}-${wid}`, `HTD ${len}-${pitch}-${wid}`],
    price: Math.round(price * 1.2),
    criticality: "A",
    moveRate: "slow",
  });
  add({
    family: "timing-belt",
    brand: null,
    mpn: `HTD ${len}-${pitch}-${wid}`,
    name: `Timing belt ${pitch} HTD profile, ${len} mm pitch length, ${wid} mm wide`,
    spec: { pitch, length: len, width: wid },
    specKey: `timing|${pitch}|${len}|${wid}`,
    aliases: [`${len}-${pitch}-${wid}`, `${pitch} ${len} ${wid}`],
    price,
    criticality: "A",
    moveRate: "slow",
  });
}

// ---------------------------------------------------------------- sensors
const PROX: { thread: number; range: number; omron: string; schneider: string; price: number }[] = [
  { thread: 12, range: 2, omron: "E2E-X2", schneider: "XS612B1", price: 1450 },
  { thread: 18, range: 5, omron: "E2E-X5", schneider: "XS618B1", price: 1750 },
  { thread: 30, range: 10, omron: "E2E-X10", schneider: "XS630B1", price: 2300 },
];
for (const p of PROX) {
  for (const out of ["NPN", "PNP"] as const) {
    const base = { thread: `M${p.thread}`, range: p.range, output: out, contact: "NO" };
    const key = `prox|M${p.thread}|${out}`;
    add({
      family: "prox-sensor",
      brand: "Omron",
      mpn: `${p.omron}${out === "NPN" ? "E1" : "F1"} 2M`,
      name: `Inductive proximity sensor M${p.thread}, ${p.range} mm, ${out} NO, 2 m cable`,
      spec: base,
      specKey: key,
      aliases: [`${p.omron}${out === "NPN" ? "E1" : "F1"}`],
      price: Math.round(p.price * 1.6),
      criticality: "A",
      moveRate: "medium",
    });
    add({
      family: "prox-sensor",
      brand: "Schneider",
      mpn: `${p.schneider}${out === "NPN" ? "NAL2" : "PAL2"}`,
      name: `Inductive proximity sensor M${p.thread}, ${p.range} mm, ${out} NO, 2 m cable`,
      spec: base,
      specKey: key,
      aliases: [],
      price: Math.round(p.price * 1.5),
      criticality: "A",
      moveRate: "medium",
    });
    add({
      family: "prox-sensor",
      brand: null,
      mpn: `PROX M${p.thread} ${p.range}MM ${out} NO`,
      name: `Inductive proximity sensor M${p.thread}, ${p.range} mm, ${out} NO (unbranded)`,
      spec: base,
      specKey: key,
      aliases: [`M${p.thread} ${out} PROX`, `PROXIMITY M${p.thread} ${out}`],
      price: p.price,
      criticality: "A",
      moveRate: "medium",
    });
  }
}
const PHOTO: { kind: "diffuse" | "through-beam" | "retro"; omron: string; schneider: string; price: number }[] = [
  { kind: "diffuse", omron: "E3Z-D", schneider: "XUB5B", price: 2900 },
  { kind: "through-beam", omron: "E3Z-T", schneider: "XUB2B", price: 4600 },
  { kind: "retro", omron: "E3Z-R", schneider: "XUB1B", price: 3700 },
];
for (const p of PHOTO) {
  for (const out of ["NPN", "PNP"] as const) {
    const key = `photo|${p.kind}|${out}`;
    add({
      family: "photo-sensor",
      brand: "Omron",
      mpn: `${p.omron}${out === "NPN" ? "61" : "81"} 2M`,
      name: `Photoelectric sensor, ${p.kind}, ${out} output, 2 m cable`,
      spec: { kind: p.kind, output: out },
      specKey: key,
      aliases: [`${p.omron}${out === "NPN" ? "61" : "81"}`],
      price: p.price,
      criticality: "A",
      moveRate: "slow",
    });
    add({
      family: "photo-sensor",
      brand: "Schneider",
      mpn: `${p.schneider}${out === "NPN" ? "NANL2" : "PANL2"}`,
      name: `Photoelectric sensor, ${p.kind}, ${out} output, 2 m cable`,
      spec: { kind: p.kind, output: out },
      specKey: key,
      aliases: [],
      price: Math.round(p.price * 0.95),
      criticality: "A",
      moveRate: "slow",
    });
  }
}

// ---------------------------------------------------------------- solenoid valves and coils
for (const size of ["1/8", "1/4"]) {
  for (const act of ["single", "double"] as const) {
    for (const coil of ["24VDC", "230VAC"] as const) {
      const key = `valve|5/2|${size}|${act}|${coil}`;
      const festo = `${act === "double" ? "JMFH" : "MFH"}-5-${size}-${coil === "24VDC" ? "24DC" : "230AC"}`;
      const price = (size === "1/4" ? 4200 : 3600) + (act === "double" ? 1400 : 0);
      add({
        family: "solenoid-valve",
        brand: "Festo",
        mpn: festo,
        name: `Solenoid valve 5/2 ${act === "double" ? "double" : "single"} solenoid, G${size}, ${coil} coil`,
        spec: { ports: "5/2", size, actuation: act, coil },
        specKey: key,
        aliases: [festo.replace(/-(24DC|230AC)$/, "")],
        price: Math.round(price * 1.9),
        criticality: "A",
        moveRate: "medium",
      });
      add({
        family: "solenoid-valve",
        brand: null,
        mpn: `SOL VALVE 5/2 ${size} ${act === "double" ? "DS" : "SS"} ${coil}`,
        name: `Solenoid valve 5/2 ${act} solenoid, G${size}, ${coil} coil (unbranded)`,
        spec: { ports: "5/2", size, actuation: act, coil },
        specKey: key,
        aliases: [`5/2 VALVE ${size} ${coil}`, `52 SOV ${size}`],
        price,
        criticality: "A",
        moveRate: "medium",
      });
    }
  }
}
for (const size of ["1/2", "3/4", "1"]) {
  for (const coil of ["24VDC", "230VAC"] as const) {
    add({
      family: "solenoid-valve",
      brand: null,
      mpn: `SOV 2/2 ${size} NC ${coil}`,
      name: `Water/air solenoid valve 2/2 normally closed, ${size} in, ${coil}`,
      spec: { ports: "2/2", size, actuation: "single", coil },
      specKey: `valve|2/2|${size}|single|${coil}`,
      aliases: [`2/2 SOV ${size}`, `${size} SOLENOID VALVE ${coil}`],
      price: size === "1" ? 3400 : size === "3/4" ? 2600 : 1900,
      criticality: "B",
      moveRate: "medium",
    });
  }
}
for (const coil of ["24VDC", "230VAC"] as const) {
  add({
    family: "solenoid-valve",
    brand: "Festo",
    mpn: coil === "24VDC" ? "MSFG-24DC" : "MSFW-230-50/60",
    name: `Solenoid coil for MFH valves, ${coil}`,
    spec: { ports: "coil", coil },
    specKey: `coil|${coil}`,
    aliases: [coil === "24VDC" ? "MSFG 24" : "MSFW 230"],
    price: coil === "24VDC" ? 1450 : 1600,
    criticality: "A",
    moveRate: "medium",
    fitMinutes: 10,
  });
  add({
    family: "solenoid-valve",
    brand: null,
    mpn: `COIL 22MM ${coil}`,
    name: `Solenoid coil 22 mm, ${coil} (unbranded)`,
    spec: { ports: "coil", coil },
    specKey: `coil|${coil}`,
    aliases: [`SOLENOID COIL ${coil}`],
    price: 380,
    criticality: "A",
    moveRate: "fast",
    fitMinutes: 10,
  });
}

// ---------------------------------------------------------------- cylinders and fittings
for (const bore of [16, 20, 25, 32]) {
  for (const stroke of [50, 100, 160]) {
    add({
      family: "cylinder",
      brand: "Festo",
      mpn: `DSNU-${bore}-${stroke}-PPV-A`,
      name: `Round cylinder ISO 6432, bore ${bore} mm, stroke ${stroke} mm`,
      spec: { standard: "ISO 6432", bore, stroke },
      specKey: `cyl|6432|${bore}|${stroke}`,
      aliases: [`DSNU ${bore}X${stroke}`, `DSNU-${bore}-${stroke}`],
      price: 2400 + bore * 60 + stroke * 6,
      criticality: "B",
      moveRate: "slow",
    });
  }
}
for (const bore of [32, 40, 50, 63]) {
  for (const stroke of [100, 200]) {
    const price = 5200 + bore * 95 + stroke * 12;
    add({
      family: "cylinder",
      brand: "Festo",
      mpn: `DNC-${bore}-${stroke}-PPV-A`,
      name: `Profile cylinder ISO 15552, bore ${bore} mm, stroke ${stroke} mm`,
      spec: { standard: "ISO 15552", bore, stroke },
      specKey: `cyl|15552|${bore}|${stroke}`,
      aliases: [`DNC ${bore}X${stroke}`, `DNC-${bore}-${stroke}`],
      price,
      criticality: "B",
      moveRate: "slow",
    });
    add({
      family: "cylinder",
      brand: null,
      mpn: `ISO CYL ${bore}X${stroke}`,
      name: `Pneumatic cylinder ISO 15552, bore ${bore} mm, stroke ${stroke} mm (unbranded)`,
      spec: { standard: "ISO 15552", bore, stroke },
      specKey: `cyl|15552|${bore}|${stroke}`,
      aliases: [`CYLINDER ${bore}X${stroke}`, `${bore}X${stroke} CYL`, `PNEUMATIC CYLINDER ${bore} ${stroke}`],
      price: Math.round(price * 0.45),
      criticality: "B",
      moveRate: "slow",
    });
  }
}
const FITTINGS: [brand: string | null, mpn: string, name: string, key: string, price: number][] = [
  ["Festo", "QS-6", "Push-in union, 6 mm tube", "fit|union|6", 120],
  ["Festo", "QS-8", "Push-in union, 8 mm tube", "fit|union|8", 140],
  ["Festo", "QS-10", "Push-in union, 10 mm tube", "fit|union|10", 190],
  ["Festo", "QS-1/4-8", "Push-in male connector G1/4 to 8 mm", "fit|male|1/4|8", 210],
  ["Festo", "QS-1/8-6", "Push-in male connector G1/8 to 6 mm", "fit|male|1/8|6", 170],
  ["Festo", "QSL-1/4-8", "Push-in elbow G1/4 to 8 mm", "fit|elbow|1/4|8", 260],
  [null, "PU-6", "Push-in union, 6 mm tube (unbranded)", "fit|union|6", 35],
  [null, "PU-8", "Push-in union, 8 mm tube (unbranded)", "fit|union|8", 40],
  [null, "PU-10", "Push-in union, 10 mm tube (unbranded)", "fit|union|10", 55],
  [null, "PC8-02", "Push-in male connector 1/4 to 8 mm (unbranded)", "fit|male|1/4|8", 45],
  [null, "PC6-01", "Push-in male connector 1/8 to 6 mm (unbranded)", "fit|male|1/8|6", 38],
  [null, "PL8-02", "Push-in elbow 1/4 to 8 mm (unbranded)", "fit|elbow|1/4|8", 55],
];
for (const [brand, mpn, name, key, price] of FITTINGS) {
  add({ family: "fitting", brand, mpn, name, spec: { kind: key.split("|")[1]! }, specKey: key, aliases: [mpn.replace(/-/g, " ")], price, criticality: "C", moveRate: "fast" });
}

// ---------------------------------------------------------------- contactors and relays
const CONTACTOR_AMPS = [9, 12, 18, 25, 32, 40];
for (const amps of CONTACTOR_AMPS) {
  for (const coil of ["220VAC", "24VDC"] as const) {
    const key = `contactor|${amps}|${coil}`;
    const mpn = `LC1D${String(amps).padStart(2, "0")}${coil === "220VAC" ? "M7" : "BD"}`;
    const price = 1100 + amps * 70 + (coil === "24VDC" ? 900 : 0);
    add({
      family: "contactor",
      brand: "Schneider",
      mpn,
      name: `3-pole contactor ${amps} A AC-3, ${coil} coil`,
      spec: { amps, coil },
      specKey: key,
      aliases: [`LC1-D${String(amps).padStart(2, "0")}${coil === "220VAC" ? "M7" : "BD"}`, `D${amps} CONTACTOR`],
      price,
      criticality: "A",
      moveRate: amps <= 18 ? "fast" : "medium",
    });
    add({
      family: "contactor",
      brand: null,
      mpn: `CONTACTOR 3P ${amps}A ${coil}`,
      name: `3-pole contactor ${amps} A, ${coil} coil (unbranded)`,
      spec: { amps, coil },
      specKey: key,
      aliases: [`${amps}A CONTACTOR ${coil}`, `${amps} AMP CONTACTOR`],
      price: Math.round(price * 0.5),
      criticality: "A",
      moveRate: "medium",
    });
  }
}
const RELAYS: [brand: string, mpn: string, poles: number, coil: "24VDC" | "230VAC", price: number][] = [
  ["Omron", "MY2N-24DC", 2, "24VDC", 420],
  ["Omron", "MY2N-230AC", 2, "230VAC", 440],
  ["Omron", "MY4N-24DC", 4, "24VDC", 520],
  ["Omron", "MY4N-230AC", 4, "230VAC", 540],
  ["Omron", "LY2N-24DC", 2, "24VDC", 610],
  ["Schneider", "RXM2AB2BD", 2, "24VDC", 450],
  ["Schneider", "RXM2AB2P7", 2, "230VAC", 470],
  ["Schneider", "RXM4AB2BD", 4, "24VDC", 560],
  ["Schneider", "RXM4AB2P7", 4, "230VAC", 580],
];
for (const [brand, mpn, poles, coil, price] of RELAYS) {
  add({
    family: "relay",
    brand,
    mpn,
    name: `Plug-in relay ${poles}CO, ${coil} coil${mpn.startsWith("LY") ? ", 10 A contacts" : ""}`,
    spec: { poles, coil },
    specKey: `relay|${poles}|${coil}${mpn.startsWith("LY") ? "|10A" : ""}`,
    aliases: [mpn.replace(/-/g, " ")],
    price,
    criticality: "B",
    moveRate: "fast",
  });
}
add({ family: "relay", brand: "Omron", mpn: "PYF08A", name: "Relay socket 8-pin for MY2", spec: { poles: 2, coil: "socket" }, specKey: "socket|8", aliases: ["PYF 08A"], price: 160, criticality: "C", moveRate: "fast" });
add({ family: "relay", brand: "Omron", mpn: "PYF14A", name: "Relay socket 14-pin for MY4", spec: { poles: 4, coil: "socket" }, specKey: "socket|14", aliases: ["PYF 14A"], price: 190, criticality: "C", moveRate: "fast" });
add({ family: "relay", brand: "Schneider", mpn: "RXZE2M114", name: "Relay socket 14-pin for RXM4", spec: { poles: 4, coil: "socket" }, specKey: "socket|14", aliases: [], price: 210, criticality: "C", moveRate: "fast" });

// ---------------------------------------------------------------- motor parts
const MOTOR: [mpn: string, name: string, key: string, price: number, move: MoveRate][] = [
  ["CAP 10MFD 440V", "Run capacitor 10 uF 440 VAC", "cap|run|10", 240, "fast"],
  ["CAP 25MFD 440V", "Run capacitor 25 uF 440 VAC", "cap|run|25", 360, "fast"],
  ["CAP 36MFD 440V", "Run capacitor 36 uF 440 VAC", "cap|run|36", 450, "medium"],
  ["CAP 50MFD 440V", "Run capacitor 50 uF 440 VAC", "cap|run|50", 560, "medium"],
  ["CAP 100MFD START", "Start capacitor 100 uF 330 VAC", "cap|start|100", 420, "medium"],
  ["FAN 80 FR", "Motor cooling fan, 80 frame", "fan|80", 180, "slow"],
  ["FAN 90 FR", "Motor cooling fan, 90 frame", "fan|90", 210, "slow"],
  ["FAN 100 FR", "Motor cooling fan, 100 frame", "fan|100", 260, "slow"],
  ["FAN 112 FR", "Motor cooling fan, 112 frame", "fan|112", 320, "slow"],
  ["FAN 132 FR", "Motor cooling fan, 132 frame", "fan|132", 420, "slow"],
  ["FAN COVER 90 FR", "Fan cowl, 90 frame", "cowl|90", 350, "slow"],
  ["FAN COVER 112 FR", "Fan cowl, 112 frame", "cowl|112", 480, "slow"],
  ["CARBON BRUSH 10X20", "Carbon brush 10x20x32 mm (pair)", "brush|10x20", 260, "medium"],
  ["CARBON BRUSH 12X25", "Carbon brush 12x25x32 mm (pair)", "brush|12x25", 320, "medium"],
  ["CARBON BRUSH 16X32", "Carbon brush 16x32x40 mm (pair)", "brush|16x32", 480, "slow"],
  ["TERMINAL PLATE 6 STUD M5", "Motor terminal plate, 6 stud M5", "tplate|m5", 290, "medium"],
  ["TERMINAL PLATE 6 STUD M6", "Motor terminal plate, 6 stud M6", "tplate|m6", 360, "medium"],
  ["CENTRIFUGAL SWITCH 1HP", "Centrifugal switch for single-phase motor up to 1 HP", "cswitch|1", 380, "medium"],
  ["WINDING WIRE 22 SWG 1KG", "Enamelled copper winding wire 22 SWG, 1 kg", "wire|22", 1250, "medium"],
];
for (const [mpn, name, key, price, move] of MOTOR) {
  add({ family: "motor-part", brand: null, mpn, name, spec: { kind: key.split("|")[0]! }, specKey: key, aliases: [mpn.replace(/ (FR|440V)$/, "")], price, criticality: key.startsWith("cap") ? "A" : "B", moveRate: move, fitMinutes: key.startsWith("cap") ? 15 : key.startsWith("wire") ? 240 : 30 });
}

// ---------------------------------------------------------------- couplings
const JAW = ["L-070", "L-075", "L-090", "L-095", "L-100", "L-110"];
JAW.forEach((size, i) => {
  add({ family: "coupling", brand: null, mpn: `JAW COUPLING ${size}`, name: `Jaw coupling hub pair ${size}`, spec: { kind: "jaw", size }, specKey: `jaw|${size}`, aliases: [`${size} COUPLING`, `LOVEJOY ${size}`], price: 650 + i * 280, criticality: "B", moveRate: "slow" });
  add({ family: "coupling", brand: null, mpn: `SPIDER ${size} NBR`, name: `Jaw coupling spider ${size}, NBR`, spec: { kind: "spider", size, material: "NBR" }, specKey: `spider|${size}|NBR`, aliases: [`${size} SPIDER`, `SPIDER ${size}`], price: 120 + i * 40, criticality: "B", moveRate: "medium", fitMinutes: 25 });
  add({ family: "coupling", brand: null, mpn: `SPIDER ${size} HYTREL`, name: `Jaw coupling spider ${size}, Hytrel`, spec: { kind: "spider", size, material: "Hytrel" }, specKey: `spider|${size}|HYTREL`, aliases: [`${size} HYTREL`], price: 320 + i * 90, criticality: "B", moveRate: "slow", fitMinutes: 25 });
});
for (const [size, price] of [["090", 1500], ["110", 2100], ["130", 2900], ["150", 3900]] as const) {
  add({ family: "coupling", brand: "Fenni", mpn: `HRC ${size}`, name: `HRC coupling size ${size}, complete`, spec: { kind: "hrc", size }, specKey: `hrc|${size}`, aliases: [`HRC${size}`, `HRC-${size}`], price, criticality: "B", moveRate: "slow" });
  add({ family: "coupling", brand: null, mpn: `HRC-${size} GENERIC`, name: `HRC coupling size ${size} (unbranded)`, spec: { kind: "hrc", size }, specKey: `hrc|${size}`, aliases: [`HRC ${size} COUPLING`], price: Math.round(price * 0.6), criticality: "B", moveRate: "slow" });
  add({ family: "coupling", brand: null, mpn: `HRC-${size} ELEMENT`, name: `HRC coupling rubber element, size ${size}`, spec: { kind: "hrc-element", size }, specKey: `hrcel|${size}`, aliases: [`HRC ${size} RUBBER`, `HRC${size} SPIDER`], price: Math.round(price * 0.18), criticality: "B", moveRate: "medium", fitMinutes: 30 });
}

// ---------------------------------------------------------------- oil seals
const SEALS: [string, number][] = [
  ["20x35x7", 45],
  ["25x40x7", 50],
  ["25x47x7", 55],
  ["30x47x7", 60],
  ["30x52x7", 65],
  ["35x52x7", 70],
  ["35x55x8", 75],
  ["40x55x8", 80],
  ["45x62x8", 95],
  ["50x65x8", 110],
  ["55x72x8", 130],
  ["60x80x8", 150],
];
SEALS.forEach(([size, price], i) => {
  add({ family: "oil-seal", brand: null, mpn: `OIL SEAL ${size.toUpperCase()} TC`, name: `Oil seal ${size} TC double lip, NBR`, spec: { size, material: "NBR" }, specKey: `seal|${size}|NBR`, aliases: [`${size} TC`, `${size.toUpperCase()} SEAL`, `OS ${size}`], price, criticality: "B", moveRate: i < 8 ? "fast" : "medium" });
  add({ family: "oil-seal", brand: "SKF", mpn: `${size.toUpperCase()} HMSA10 RG`, name: `Oil seal ${size} HMSA10, NBR`, spec: { size, material: "NBR" }, specKey: `seal|${size}|NBR`, aliases: [`SKF ${size}`], price: price * 3, criticality: "B", moveRate: "slow" });
  if (i % 3 === 0) add({ family: "oil-seal", brand: null, mpn: `OIL SEAL ${size.toUpperCase()} TC VITON`, name: `Oil seal ${size} TC double lip, Viton (FKM)`, spec: { size, material: "FKM" }, specKey: `seal|${size}|FKM`, aliases: [`${size} VITON`], price: price * 4, criticality: "B", moveRate: "slow" });
});

// ---------------------------------------------------------------- interchange graph
const bySpec = new Map<string, Part[]>();
for (const p of parts) {
  const g = bySpec.get(p.specKey) ?? [];
  g.push(p);
  bySpec.set(p.specKey, g);
}
function exactGroup(group: Part[]) {
  for (let i = 0; i < group.length; i++)
    for (let j = i + 1; j < group.length; j++) edges.push({ a: group[i]!.id, b: group[j]!.id, fit: "exact", caveat: null });
}
function caveatBetween(keyA: string, keyB: string, caveat: string) {
  const ga = bySpec.get(keyA);
  const gb = bySpec.get(keyB);
  if (!ga || !gb) return;
  for (const a of ga) for (const b of gb) edges.push({ a: a.id, b: b.id, fit: "caveat", caveat });
}
for (const g of bySpec.values()) exactGroup(g);

for (const [d] of BEARING_SIZES) {
  caveatBetween(
    `bearing|${d}|sealed`,
    `bearing|${d}|shielded`,
    "Shielded (ZZ/2Z) in place of sealed (2RS): keeps out chips but not washdown water or fine dust. Fine for dry, clean duty; plan a swap at the next stop.",
  );
}
for (const s of VBELT_SECTIONS) {
  for (let i = 0; i < s.lengths.length - 1; i++) {
    const a = s.lengths[i]!;
    const b = s.lengths[i + 1]!;
    if (b - a === 1)
      caveatBetween(`vbelt|${s.section}|${a}`, `vbelt|${s.section}|${b}`, `One size off (${s.section}${a} / ${s.section}${b}): needs the motor slid on its base to re-tension. Check the take-up travel first.`);
  }
}
for (const p of PROX)
  caveatBetween(`prox|M${p.thread}|NPN`, `prox|M${p.thread}|PNP`, "PNP and NPN outputs switch opposite sides: rewire to the matching PLC input or add an interface relay (about 15 min for an electrician).");
for (const p of PHOTO)
  caveatBetween(`photo|${p.kind}|NPN`, `photo|${p.kind}|PNP`, "PNP and NPN outputs switch opposite sides: rewire to the matching PLC input or add an interface relay.");
for (const size of ["1/8", "1/4"])
  for (const act of ["single", "double"]) {
    caveatBetween(`valve|5/2|${size}|${act}|24VDC`, `valve|5/2|${size}|${act}|230VAC`, "Different coil voltage: swap the coil from the old valve onto this body (5 min) or fit a matching coil.");
  }
caveatBetween("valve|5/2|1/4|single|24VDC", "valve|5/2|1/4|double|24VDC", "Double solenoid in place of single: needs a second output and loses spring return. Only for a short temporary run.");
for (const bore of [32, 40, 50, 63])
  caveatBetween(`cyl|15552|${bore}|100`, `cyl|15552|${bore}|200`, "Longer stroke: fit only if the mounting has room for the extra 100 mm; set end stops or limit switches again.");
for (const amps of CONTACTOR_AMPS) {
  caveatBetween(`contactor|${amps}|220VAC`, `contactor|${amps}|24VDC`, "Different coil voltage: control circuit must match. Usable only if a 24 VDC supply is in the panel.");
}
for (let i = 0; i < CONTACTOR_AMPS.length - 1; i++) {
  caveatBetween(`contactor|${CONTACTOR_AMPS[i + 1]}|220VAC`, `contactor|${CONTACTOR_AMPS[i]}|220VAC`, "One rating higher: fits the same DIN rail, wider by a few mm. Safe to use; overload relay setting stays the same.");
}
caveatBetween("relay|2|24VDC", "relay|2|24VDC|10A", "LY-series relay has a different socket: needs its own base.");
caveatBetween("cap|run|25", "cap|run|36", "Higher capacitance: motor runs hotter. Acceptable for a short run only.");
for (const [size] of SEALS) caveatBetween(`seal|${size}|NBR`, `seal|${size}|FKM`, "Viton (FKM) in place of NBR: better for heat and oil, costs more. Same fit.");
JAW.forEach((size) => caveatBetween(`spider|${size}|NBR`, `spider|${size}|HYTREL`, "Hytrel spider is stiffer: less damping, higher torque. Fine for most drives."));

export const CATALOGUE: Part[] = parts;
export const INTERCHANGE: InterchangeEdge[] = edges;
export const PART_BY_ID: Record<string, Part> = Object.fromEntries(parts.map((p) => [p.id, p]));

/** Adjacency: partId -> equivalents with fit level. */
export const INTERCHANGE_INDEX: Map<string, { partId: string; fit: "exact" | "caveat"; caveat: string | null }[]> = (() => {
  const m = new Map<string, { partId: string; fit: "exact" | "caveat"; caveat: string | null }[]>();
  for (const e of edges) {
    if (!m.has(e.a)) m.set(e.a, []);
    if (!m.has(e.b)) m.set(e.b, []);
    m.get(e.a)!.push({ partId: e.b, fit: e.fit, caveat: e.caveat });
    m.get(e.b)!.push({ partId: e.a, fit: e.fit, caveat: e.caveat });
  }
  return m;
})();

export function partLabel(p: Part): string {
  return p.brand ? `${p.brand} ${p.mpn}` : p.mpn;
}
