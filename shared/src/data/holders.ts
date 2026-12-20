// ~70 fictional holders: factory stores, dealers and repair shops across the Nagpur belt.
// Names, people and phone numbers are invented; +91 555xx numbers are not allocated to Indian mobiles.
import type { Holder, HolderKind, Machine, StockStyle } from "../types.ts";
import { project } from "../util/geo.ts";
import { rngFor } from "../util/rng.ts";
import { AREA_BY_ID, nearestNode } from "./geography.ts";
import { CATALOGUE } from "./catalogue.ts";
import { initialStats } from "../engine/learning.ts";

type Seed = [id: string, name: string, kind: HolderKind, subtype: string, area: string, style: StockStyle];

export const HOLDER_SEEDS: Seed[] = [
  // ---- factory stores (30)
  ["f-vainganga", "Vainganga Fab Works", "factory", "fabrication", "hingna", "spreadsheet"],
  ["f-nilgiri", "Nilgiri Polymers", "factory", "plastics", "hingna", "tidy"],
  ["f-tarang", "Tarang Auto Components", "factory", "auto", "hingna", "tidy"],
  ["f-anvay", "Anvay Pharma Packaging", "factory", "pharma-pack", "hingna", "tidy"],
  ["f-satpuda", "Satpuda Spice Mills", "factory", "food", "hingna", "paper"],
  ["f-kanhan", "Kanhan Steel Fabricators", "factory", "fabrication", "hingna", "paper"],
  ["f-mridang", "Mridang Extrusions", "factory", "plastics", "hingna", "spreadsheet"],
  ["f-ambazari", "Ambazari Gear Cutting", "factory", "auto", "hingna", "spreadsheet"],
  ["f-pench", "Pench Weaving Works", "factory", "textile", "hingna", "paper"],
  ["f-dhruv", "Dhruv Press Tools", "factory", "fabrication", "hingna", "spreadsheet"],
  ["f-lakshya", "Lakshya Turned Parts", "factory", "auto", "hingna", "tidy"],
  ["f-girad", "Girad Food Processors", "factory", "food", "hingna", "spreadsheet"],
  ["f-kolar", "Kolar Cotspin", "factory", "textile", "butibori", "spreadsheet"],
  ["f-indravati", "Indravati Yarns", "factory", "textile", "butibori", "paper"],
  ["f-borvalley", "Bor Valley Foods", "factory", "food", "butibori", "tidy"],
  ["f-shivneri", "Shivneri Pharma Packs", "factory", "pharma-pack", "butibori", "tidy"],
  ["f-tadoba", "Tadoba Plastomers", "factory", "plastics", "butibori", "spreadsheet"],
  ["f-krishnabend", "Krishna Bend Fabricators", "factory", "fabrication", "butibori", "paper"],
  ["f-saoner", "Saoner Auto Forge", "factory", "auto", "butibori", "spreadsheet"],
  ["f-umred", "Umred Rolling Works", "factory", "fabrication", "butibori", "paper"],
  ["f-navegaon", "Navegaon Beverages", "factory", "food", "butibori", "tidy"],
  ["f-kalmeshwar", "Kalmeshwar Polyfilms", "factory", "plastics", "butibori", "spreadsheet"],
  ["f-aerostride", "Aerostride Components", "factory", "auto", "mihan", "tidy"],
  ["f-orvita", "Orvita Blister Packs", "factory", "pharma-pack", "mihan", "tidy"],
  ["f-ardent", "Ardent Precision Assemblies", "factory", "auto", "mihan", "spreadsheet"],
  ["f-cloudmint", "Cloudmint Foods", "factory", "food", "mihan", "spreadsheet"],
  ["f-kamptee-eng", "Uppalwadi Engineering Works", "factory", "fabrication", "kapsi", "paper"],
  ["f-kanhanpoly", "Kanhan River Polysacks", "factory", "plastics", "kapsi", "spreadsheet"],
  ["f-wadiagro", "Wadi Agro Mills", "factory", "food", "wadi", "paper"],
  ["f-dabha", "Dabha Textile Processors", "factory", "textile", "wadi", "spreadsheet"],
  // ---- dealers (25)
  ["d-itwari-brg", "Itwari Bearing Kendra", "dealer", "bearings", "itwari", "spreadsheet"],
  ["d-nandlal", "Nandlal & Sons Power Transmission", "dealer", "power-transmission", "itwari", "paper"],
  ["d-ganjpeth", "Ganj Peth Belting Co.", "dealer", "power-transmission", "itwari", "paper"],
  ["d-shastri", "Shastri Hardware & Bearings", "dealer", "bearings", "itwari", "paper"],
  ["d-jagdamba", "Jagdamba Pneumatic Point", "dealer", "pneumatics", "itwari", "spreadsheet"],
  ["d-bhonsle", "Bhonsle Switchgear Traders", "dealer", "automation-electrical", "itwari", "spreadsheet"],
  ["d-mahalaxmi", "Mahalaxmi Mill Stores", "dealer", "mill-stores", "itwari", "paper"],
  ["d-sealcentre", "Gandhibagh Seal Centre", "dealer", "seals", "gandhibagh", "paper"],
  ["d-ratanlal", "Ratanlal Machinery Stores", "dealer", "mill-stores", "gandhibagh", "paper"],
  ["d-mehta-belt", "Mehta V-Belt Depot", "dealer", "power-transmission", "gandhibagh", "spreadsheet"],
  ["d-raghuji", "Raghuji Electrical Traders", "dealer", "automation-electrical", "gandhibagh", "paper"],
  ["d-ca-auto", "Central Avenue Automation Supplies", "dealer", "automation-electrical", "central", "tidy"],
  ["d-pragati", "Pragati Pneumatics", "dealer", "pneumatics", "central", "tidy"],
  ["d-dandekar", "Dandekar Bearing Agency", "dealer", "bearings", "central", "tidy"],
  ["d-ankur", "Ankur Motor Spares", "dealer", "motor-spares", "central", "spreadsheet"],
  ["d-seth", "Seth Sensors & Controls", "dealer", "automation-electrical", "central", "tidy"],
  ["d-gitanjali", "Gitanjali Hydro-Pneumatics", "dealer", "pneumatics", "central", "spreadsheet"],
  ["d-khamla", "Khamla Industrial Supply", "dealer", "mill-stores", "wardha", "spreadsheet"],
  ["d-somalwada", "Somalwada Switchgear", "dealer", "automation-electrical", "wardha", "spreadsheet"],
  ["d-wardha-pt", "Wardha Road Transmission Co.", "dealer", "power-transmission", "wardha", "tidy"],
  ["d-hingna-spares", "Hingna MIDC Spares Counter", "dealer", "mill-stores", "hingna", "spreadsheet"],
  ["d-wanadongri", "Wanadongri Bearing & Belt", "dealer", "bearings", "hingna", "tidy"],
  ["d-butibori-stores", "Butibori Industrial Stores", "dealer", "mill-stores", "butibori", "spreadsheet"],
  ["d-wadi-tools", "Wadi Tools & Bearings", "dealer", "bearings", "wadi", "paper"],
  ["d-kapsi-spares", "Kapsi Highway Spares", "dealer", "mill-stores", "kapsi", "paper"],
  // ---- repair shops (15)
  ["r-pandurang", "Pandurang Motor Rewinding", "repair", "motor-rewinding", "hingna", "paper"],
  ["r-hingna-pump", "Hingna Pump Clinic", "repair", "pump-repair", "hingna", "paper"],
  ["r-gajanan-gear", "Gajanan Gearbox Repairs", "repair", "gearbox-repair", "hingna", "spreadsheet"],
  ["r-butibori-rewind", "Butibori Rewinders", "repair", "motor-rewinding", "butibori", "paper"],
  ["r-bordhara", "Bor Dhara Pump Service", "repair", "pump-repair", "butibori", "paper"],
  ["r-wadi-armature", "Wadi Armature Works", "repair", "motor-rewinding", "wadi", "paper"],
  ["r-datta-pump", "Datta Pump & Motor Repair", "repair", "pump-repair", "wadi", "spreadsheet"],
  ["r-ajni-gear", "Ajni Gearbox Overhaul", "repair", "gearbox-repair", "wardha", "spreadsheet"],
  ["r-chinch", "Chinch Bhavan Rewinding", "repair", "motor-rewinding", "wardha", "paper"],
  ["r-kapsi-motor", "Kapsi Motor & Pump Works", "repair", "pump-repair", "kapsi", "paper"],
  ["r-uppalwadi-gear", "Uppalwadi Gear Works", "repair", "gearbox-repair", "kapsi", "spreadsheet"],
  ["r-mayo", "Mayo Rewinding & Electricals", "repair", "motor-rewinding", "central", "spreadsheet"],
  ["r-khapri", "Khapri Service Engineers", "repair", "gearbox-repair", "mihan", "tidy"],
  ["r-itwari-arm", "Itwari Armature House", "repair", "motor-rewinding", "itwari", "paper"],
  ["r-mahal", "Mahal Rewinding Centre", "repair", "motor-rewinding", "gandhibagh", "paper"],
];

const FIRST = ["Prakash", "Sunita", "Vinod", "Rekha", "Anil", "Meena", "Sandeep", "Kavita", "Rajesh", "Swati", "Nitin", "Pooja", "Ganesh", "Asha", "Milind", "Shubhangi", "Dilip", "Vaishali", "Umesh", "Jyoti", "Kishor", "Manisha", "Ravindra", "Neha", "Sachin", "Ujwala", "Amol", "Deepa", "Pankaj", "Lata"];
const LAST = ["Wankhede", "Deshmukh", "Bhoyar", "Thakre", "Raut", "Kale", "Gawande", "Meshram", "Dhote", "Bawankar", "Pande", "Chaudhari", "Lanjewar", "Khobragade", "Ingole", "Shende", "Nimje", "Fulzele", "Kolhe", "Ghodmare"];
const ROLE: Record<HolderKind, string[]> = {
  factory: ["Stores in-charge", "Maintenance stores", "Stores officer"],
  dealer: ["Counter", "Proprietor", "Sales counter"],
  repair: ["Workshop owner", "Senior fitter", "Proprietor"],
};

const COST_PER_HOUR: Record<string, [number, number]> = {
  fabrication: [9000, 20000],
  plastics: [12000, 26000],
  auto: [15000, 32000],
  "pharma-pack": [14000, 28000],
  food: [8000, 18000],
  textile: [6000, 14000],
};

function part(specKey: string, brand: string | null = null): string {
  const g = CATALOGUE.filter((p) => p.specKey === specKey);
  const p = g.find((x) => x.brand === brand) ?? g[0];
  if (!p) throw new Error(`No part for ${specKey}`);
  return p.id;
}

const MACHINE_TEMPLATES: Record<string, { name: string; parts: string[] }[]> = {
  fabrication: [
    { name: "Overhead conveyor C-1", parts: [part("bearing|6205|sealed"), part("vbelt|B|48", "Fenni"), part("spider|L-095|NBR")] },
    { name: "Press brake PB-2", parts: [part("contactor|25|220VAC", "Schneider"), part("prox|M18|PNP", "Omron"), part("bearing|6206|sealed")] },
    { name: "Plate shear SH-3", parts: [part("vbelt|B|52", "Fenni"), part("bearing|6207|sealed"), part("contactor|18|220VAC", "Schneider")] },
    { name: "MIG welding line W-4", parts: [part("relay|2|24VDC", "Omron"), part("fan|90"), part("cap|run|25")] },
  ],
  plastics: [
    { name: "Injection moulder IM-4", parts: [part("valve|5/2|1/4|single|24VDC", "Festo"), part("prox|M12|NPN", "Omron"), part("contactor|32|220VAC", "Schneider")] },
    { name: "Extruder EX-2", parts: [part("vbelt|C|80", "Fenni"), part("bearing|6210|sealed"), part("seal|50x65x8|NBR")] },
    { name: "Granulator G-1", parts: [part("vbelt|B|60", "Fenni"), part("bearing|6305|sealed"), part("hrc|110", "Fenni")] },
  ],
  food: [
    { name: "Filling line F-2", parts: [part("photo|diffuse|PNP", "Omron"), part("valve|5/2|1/8|single|24VDC", "Festo"), part("cyl|6432|25|100", "Festo")] },
    { name: "Mixer MX-1", parts: [part("seal|35x52x7|NBR"), part("vbelt|B|46", "Fenni"), part("bearing|6207|sealed")] },
    { name: "Packing conveyor CV-3", parts: [part("bearing|6204|sealed"), part("prox|M18|NPN", "Schneider"), part("relay|4|230VAC", "Omron")] },
  ],
  "pharma-pack": [
    { name: "Blister pack BP-1", parts: [part("photo|retro|NPN", "Omron"), part("cyl|6432|20|50", "Festo"), part("valve|5/2|1/8|single|24VDC", "Festo")] },
    { name: "Cartoner CT-2", parts: [part("timing|8M|1200|30", "Gates"), part("prox|M12|PNP", "Schneider"), part("bearing|6203|sealed")] },
    { name: "Labeller LB-1", parts: [part("photo|through-beam|PNP", "Schneider"), part("relay|2|24VDC", "Schneider"), part("coil|24VDC", "Festo")] },
  ],
  auto: [
    { name: "CNC lathe L-4", parts: [part("contactor|18|24VDC", "Schneider"), part("prox|M12|PNP", "Omron"), part("spider|L-090|HYTREL")] },
    { name: "VMC V-2", parts: [part("timing|5M|800|25", "Gates"), part("bearing|6206|sealed"), part("relay|2|24VDC", "Omron")] },
    { name: "Pneumatic press PP-1", parts: [part("cyl|15552|50|100", "Festo"), part("valve|5/2|1/4|double|24VDC", "Festo"), part("fit|male|1/4|8", "Festo")] },
  ],
  textile: [
    { name: "Ring frame RF-12", parts: [part("bearing|6204|sealed"), part("vbelt|A|42", "Fenni"), part("prox|M12|NPN", "Omron")] },
    { name: "Carding C-3", parts: [part("vbelt|B|50", "Fenni"), part("bearing|6206|sealed"), part("hrc|110", "Fenni")] },
    { name: "Winder W-2", parts: [part("photo|diffuse|NPN", "Omron"), part("relay|4|230VAC", "Omron"), part("cap|run|10")] },
  ],
};

/** Pilot onboarding stage: 1 Hingna anchors, 2 city dealers, 3 repair shops, 4 Butibori + MIHAN, 5 the rest. */
const PILOT_ANCHORS = ["f-vainganga", "f-nilgiri", "f-tarang", "f-anvay", "f-kanhan"];
function stageOf(id: string, kind: HolderKind, area: string): number {
  if (PILOT_ANCHORS.includes(id)) return 1;
  if (kind === "dealer" && ["hingna", "itwari", "gandhibagh", "central", "wardha"].includes(area)) return 2;
  if (kind === "repair" && ["hingna", "wardha", "central", "itwari", "gandhibagh"].includes(area)) return 3;
  if (area === "hingna") return 3;
  if (area === "butibori" || area === "mihan") return 4;
  return 5;
}

/** Days before the demo day that each onboarding stage joined the pilot. */
export const JOINED_DAYS_AGO: Record<number, number> = { 1: 120, 2: 108, 3: 84, 4: 56, 5: 28 };

function buildHolders(now: number): Holder[] {
  const stageOrder: { seed: Seed; stage: number; idx: number }[] = HOLDER_SEEDS.map((seed, idx) => ({ seed, stage: stageOf(seed[0], seed[2], seed[4]), idx }));
  stageOrder.sort((a, b) => a.stage - b.stage || (a.seed[0] === "f-vainganga" ? -1 : b.seed[0] === "f-vainganga" ? 1 : a.idx - b.idx));
  const order = new Map(stageOrder.map((s, i) => [s.seed[0], i + 1]));
  const stageMap = new Map(stageOrder.map((s) => [s.seed[0], s.stage]));

  return HOLDER_SEEDS.map(([id, name, kind, subtype, areaId, style], i) => {
    const r = rngFor("holder", id);
    const area = AREA_BY_ID[areaId]!;
    const ang = r.range(0, Math.PI * 2);
    const rad = Math.sqrt(r.next()) * area.radiusKm;
    const lat = area.lat + (Math.sin(ang) * rad) / 110.57;
    const lon = area.lon + (Math.cos(ang) * rad) / 103.9;
    const xy = project(lat, lon);
    const near = nearestNode(xy);
    const first = FIRST[(i * 7 + r.int(0, 29)) % FIRST.length]!;
    const last = LAST[(i * 3 + r.int(0, 19)) % LAST.length]!;
    const phone = `+91 555${String(r.int(0, 99)).padStart(2, "0")} ${String(r.int(10000, 99999))}`;

    let opensAt: number;
    let closesAt: number;
    let offDay: number | null;
    if (kind === "factory") {
      opensAt = 6 * 60;
      closesAt = 22 * 60;
      offDay = r.chance(0.3) ? 0 : null;
    } else if (kind === "dealer") {
      opensAt = r.pick([9 * 60, 9 * 60 + 30, 10 * 60, 10 * 60 + 30]);
      closesAt = r.pick([19 * 60, 19 * 60 + 30, 20 * 60, 20 * 60 + 30]);
      offDay = areaId === "itwari" || areaId === "gandhibagh" ? r.pick([0, 0, 4]) : r.pick([0, 0, 0, 2, null]);
    } else {
      opensAt = r.pick([9 * 60, 9 * 60 + 30, 10 * 60]);
      closesAt = r.pick([19 * 60, 20 * 60]);
      offDay = r.pick([0, 0, 2, 1]);
    }

    const styleAcc: Record<StockStyle, number> = { tidy: 0.92, spreadsheet: 0.84, paper: 0.72 };
    const habits =
      kind === "dealer"
        ? { replyRate: r.range(0.82, 0.97), medianReplyMin: r.range(3, 11), replySigma: r.range(0.4, 0.7), accuracy: styleAcc[style] + r.range(-0.05, 0.04), prepMinutes: r.int(6, 14) }
        : kind === "factory"
          ? { replyRate: r.range(0.55, 0.85), medianReplyMin: r.range(8, 28), replySigma: r.range(0.5, 0.8), accuracy: styleAcc[style] + r.range(-0.06, 0.04), prepMinutes: r.int(15, 30) }
          : { replyRate: r.range(0.7, 0.9), medianReplyMin: r.range(5, 18), replySigma: r.range(0.5, 0.8), accuracy: styleAcc[style] + r.range(-0.08, 0.03), prepMinutes: r.int(8, 18) };
    const round = (x: number, d = 2) => Math.round(x * 10 ** d) / 10 ** d;
    const h = {
      replyRate: round(habits.replyRate),
      medianReplyMin: round(habits.medianReplyMin, 1),
      replySigma: round(habits.replySigma),
      accuracy: round(Math.min(0.97, habits.accuracy)),
      prepMinutes: habits.prepMinutes,
    };
    const delivers = kind === "dealer" ? r.chance(0.6) : kind === "repair" ? r.chance(0.4) : r.chance(0.15);
    const machines: Machine[] =
      kind === "factory"
        ? (MACHINE_TEMPLATES[subtype] ?? []).map((t, j) => ({ id: `${id}-m${j + 1}`, name: t.name, line: `Line ${j + 1}`, usualParts: t.parts }))
        : [];
    const [cMin, cMax] = COST_PER_HOUR[subtype] ?? [8000, 15000];
    const holder: Holder = {
      id,
      name,
      kind,
      subtype,
      areaId,
      lat: Math.round(lat * 10000) / 10000,
      lon: Math.round(lon * 10000) / 10000,
      x: xy.x,
      y: xy.y,
      nodeId: near.node.id,
      lastMileKm: Math.round(Math.max(0.2, near.km) * 100) / 100,
      contact: { name: `${first} ${last}`, role: r.pick(ROLE[kind]), phone },
      opensAt,
      closesAt,
      offDay,
      delivers,
      deliveryVehicle: delivers ? (kind === "dealer" && r.chance(0.3) ? "tempo" : "bike") : null,
      habits: h,
      stockStyle: style,
      stats: initialStats({ habits: h }, now),
      onboardOrder: order.get(id)!,
      onboardStage: stageMap.get(id)!,
      joinedAt: now - JOINED_DAYS_AGO[stageMap.get(id)!]! * 24 * 3600_000,
      machines,
      costPerHour: kind === "factory" ? (id === "f-vainganga" ? 18000 : Math.round(r.range(cMin, cMax) / 500) * 500) : null,
      shiftEnds: kind === "factory" ? [14 * 60, 22 * 60] : [],
    };
    return holder;
  });
}

export function seedHolders(now: number): Holder[] {
  return buildHolders(now);
}

export const DEMO_FACTORY_ID = "f-vainganga";
