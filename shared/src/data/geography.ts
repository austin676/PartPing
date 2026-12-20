// Nagpur industrial belt: areas and a simplified road graph. Coordinates are approximate (see DECISIONS.md).
import type { Area, RoadEdge, RoadGraph, RoadNode, RoadType } from "../types.ts";
import { distKm, project } from "../util/geo.ts";

type AreaSeed = Omit<Area, "x" | "y">;

const AREA_SEEDS: AreaSeed[] = [
  { id: "hingna", name: "MIDC Hingna", short: "Hingna", kind: "estate", lat: 21.097, lon: 78.962, radiusKm: 2.6, usualWaitHours: 6.5 },
  { id: "butibori", name: "MIDC Butibori", short: "Butibori", kind: "estate", lat: 20.94, lon: 78.935, radiusKm: 2.8, usualWaitHours: 8 },
  { id: "mihan", name: "MIHAN-SEZ", short: "MIHAN", kind: "estate", lat: 21.045, lon: 79.035, radiusKm: 2.2, usualWaitHours: 7 },
  { id: "kapsi", name: "Kapsi / Kamptee Road", short: "Kapsi", kind: "corridor", lat: 21.185, lon: 79.165, radiusKm: 2.0, usualWaitHours: 6 },
  { id: "wadi", name: "Wadi", short: "Wadi", kind: "town", lat: 21.158, lon: 79.003, radiusKm: 1.6, usualWaitHours: 5.5 },
  { id: "itwari", name: "Itwari market", short: "Itwari", kind: "market", lat: 21.157, lon: 79.112, radiusKm: 0.7, usualWaitHours: 4 },
  { id: "gandhibagh", name: "Gandhibagh market", short: "Gandhibagh", kind: "market", lat: 21.152, lon: 79.103, radiusKm: 0.6, usualWaitHours: 4 },
  { id: "central", name: "Central Avenue", short: "Central Ave", kind: "corridor", lat: 21.1505, lon: 79.096, radiusKm: 0.9, usualWaitHours: 4.5 },
  { id: "wardha", name: "Wardha Road", short: "Wardha Rd", kind: "corridor", lat: 21.1, lon: 79.066, radiusKm: 1.6, usualWaitHours: 5 },
];

export const AREAS: Area[] = AREA_SEEDS.map((a) => ({ ...a, ...project(a.lat, a.lon) }));
export const AREA_BY_ID: Record<string, Area> = Object.fromEntries(AREAS.map((a) => [a.id, a]));

const NODE_SEEDS: [id: string, name: string, lat: number, lon: number][] = [
  // city core
  ["sitabuldi", "Sitabuldi / Zero Mile", 21.146, 79.081],
  ["rly", "Railway Station", 21.152, 79.088],
  ["centralave", "Central Avenue (Gitanjali Sq)", 21.1505, 79.098],
  ["gandhibagh", "Gandhibagh", 21.153, 79.104],
  ["itwari", "Itwari", 21.158, 79.112],
  ["telex", "Telephone Exchange Sq", 21.1488, 79.117],
  ["ajni", "Ajni Sq", 21.127, 79.076],
  ["chhatrapati", "Chhatrapati Sq", 21.108, 79.07],
  ["amravati_in", "Law College Sq", 21.152, 79.056],
  // ring road
  ["ring_n", "Ring Rd / Koradi Naka", 21.197, 79.09],
  ["ring_ne", "Automotive Sq", 21.185, 79.13],
  ["ring_e", "Pardi", 21.15, 79.15],
  ["ring_se", "Dighori", 21.11, 79.135],
  ["ring_s", "Manewada / Besa", 21.095, 79.095],
  ["sonegaon", "Sonegaon (Wardha Rd)", 21.088, 79.06],
  ["pratapnagar", "Pratap Nagar Sq", 21.118, 79.05],
  ["ring_w", "Trimurti Nagar", 21.135, 79.04],
  ["ring_nw", "Gittikhadan (Amravati Rd)", 21.158, 79.035],
  // Hingna Road
  ["lokmanya", "Lokmanya Nagar", 21.111, 79.016],
  ["wanadongri", "Wanadongri", 21.103, 78.998],
  ["hingna_e", "MIDC Hingna east gate", 21.1, 78.978],
  ["hingna_c", "MIDC Hingna centre", 21.096, 78.96],
  ["hingna_w", "MIDC Hingna west", 21.089, 78.944],
  ["hingna_v", "Hingna village", 21.072, 78.952],
  // Amravati Road
  ["dattawadi", "Dattawadi", 21.158, 79.018],
  ["wadi", "Wadi", 21.16, 79.0],
  ["gondkhairi", "Gondkhairi", 21.165, 78.97],
  ["outer_w", "Outer Ring (west)", 21.13, 78.975],
  // Wardha Road / NH44 south
  ["mihan_gate", "MIHAN gate", 21.058, 79.048],
  ["mihan_in", "MIHAN-SEZ interior", 21.044, 79.03],
  ["khapri", "Khapri", 21.052, 79.064],
  ["jamtha", "Jamtha", 21.024, 79.052],
  ["outer_sw", "Outer Ring (south-west)", 21.045, 78.99],
  ["dongargaon", "Dongargaon", 20.988, 79.0],
  ["gumgaon", "Gumgaon", 21.012, 78.942],
  ["butibori_t", "Butibori town", 20.937, 78.958],
  ["butibori_1", "MIDC Butibori phase I", 20.958, 78.93],
  ["butibori_2", "MIDC Butibori phase II", 20.932, 78.918],
  ["butibori_3", "MIDC Butibori south", 20.918, 78.945],
  // Kamptee / Kapsi
  ["kamptee_rd", "Kamptee Rd (Uppalwadi)", 21.2, 79.15],
  ["kapsi_n", "Kamptee Rd industrial", 21.195, 79.172],
  ["kapsi_s", "Kapsi", 21.17, 79.175],
];

const EDGE_SEEDS: [a: string, b: string, type: RoadType, name: string][] = [
  // core
  ["sitabuldi", "rly", "inner", "Station Rd"],
  ["rly", "centralave", "inner", "Central Avenue"],
  ["centralave", "gandhibagh", "inner", "Central Avenue"],
  ["gandhibagh", "itwari", "inner", "Itwari market lanes"],
  ["centralave", "telex", "inner", "Central Avenue"],
  ["telex", "itwari", "inner", "Itwari Rd"],
  ["telex", "ring_e", "arterial", "Bhandara Rd"],
  ["itwari", "ring_ne", "arterial", "Kamptee Rd (city)"],
  ["sitabuldi", "ajni", "arterial", "Wardha Rd (city)"],
  ["ajni", "chhatrapati", "arterial", "Wardha Rd"],
  ["sitabuldi", "amravati_in", "arterial", "Amravati Rd"],
  ["sitabuldi", "ring_n", "arterial", "Koradi Rd"],
  ["ajni", "ring_s", "inner", "Medical Sq Rd"],
  ["chhatrapati", "pratapnagar", "inner", "Khamla Rd"],
  // ring road loop
  ["ring_n", "ring_ne", "ring", "Ring Road"],
  ["ring_ne", "ring_e", "ring", "Ring Road"],
  ["ring_e", "ring_se", "ring", "Ring Road"],
  ["ring_se", "ring_s", "ring", "Ring Road"],
  ["ring_s", "sonegaon", "ring", "Ring Road"],
  ["sonegaon", "pratapnagar", "ring", "Ring Road"],
  ["pratapnagar", "ring_w", "ring", "Ring Road"],
  ["ring_w", "ring_nw", "ring", "Ring Road"],
  ["ring_nw", "ring_n", "ring", "Ring Road"],
  // Wardha Road / NH44
  ["chhatrapati", "sonegaon", "highway", "Wardha Rd (NH44)"],
  ["sonegaon", "khapri", "highway", "Wardha Rd (NH44)"],
  ["khapri", "jamtha", "highway", "Wardha Rd (NH44)"],
  ["jamtha", "dongargaon", "highway", "NH44"],
  ["dongargaon", "butibori_t", "highway", "NH44"],
  ["sonegaon", "mihan_gate", "inner", "Airport Rd"],
  ["khapri", "mihan_gate", "arterial", "MIHAN link"],
  ["mihan_gate", "mihan_in", "estate", "MIHAN-SEZ internal"],
  // Hingna Road
  ["pratapnagar", "lokmanya", "arterial", "Hingna Rd"],
  ["lokmanya", "wanadongri", "arterial", "Hingna Rd"],
  ["wanadongri", "hingna_e", "arterial", "Hingna Rd"],
  ["hingna_e", "hingna_c", "estate", "MIDC Hingna internal"],
  ["hingna_c", "hingna_w", "estate", "MIDC Hingna internal"],
  ["hingna_c", "hingna_v", "estate", "Hingna village Rd"],
  // Amravati Road
  ["amravati_in", "ring_nw", "arterial", "Amravati Rd"],
  ["ring_nw", "dattawadi", "arterial", "Amravati Rd"],
  ["dattawadi", "wadi", "arterial", "Amravati Rd"],
  ["wadi", "gondkhairi", "highway", "Amravati Rd (NH53)"],
  // outer ring
  ["gondkhairi", "outer_w", "outer", "Outer Ring Road"],
  ["outer_w", "hingna_e", "outer", "Outer Ring Road"],
  ["hingna_e", "outer_sw", "outer", "Outer Ring Road"],
  ["outer_sw", "jamtha", "outer", "Outer Ring Road"],
  ["outer_sw", "mihan_in", "link", "MIHAN west link"],
  // Butibori link
  ["hingna_v", "gumgaon", "link", "Hingna-Butibori link"],
  ["gumgaon", "butibori_1", "link", "Hingna-Butibori link"],
  ["butibori_t", "butibori_1", "estate", "MIDC Butibori internal"],
  ["butibori_1", "butibori_2", "estate", "MIDC Butibori internal"],
  ["butibori_2", "butibori_3", "estate", "MIDC Butibori internal"],
  ["butibori_3", "butibori_t", "estate", "MIDC Butibori internal"],
  // Kamptee / Kapsi
  ["ring_ne", "kamptee_rd", "arterial", "Kamptee Rd"],
  ["kamptee_rd", "kapsi_n", "arterial", "Kamptee Rd"],
  ["kapsi_n", "kapsi_s", "estate", "Kapsi industrial lane"],
  ["ring_e", "kapsi_s", "arterial", "Bhandara Rd (NH53)"],
];

const ROAD_CURVE = 1.18;

export const NODES: RoadNode[] = NODE_SEEDS.map(([id, name, lat, lon]) => ({ id, name, lat, lon, ...project(lat, lon) }));
export const NODE_BY_ID: Record<string, RoadNode> = Object.fromEntries(NODES.map((n) => [n.id, n]));

export const EDGES: RoadEdge[] = EDGE_SEEDS.map(([a, b, type, name], i) => {
  const na = NODE_BY_ID[a];
  const nb = NODE_BY_ID[b];
  if (!na || !nb) throw new Error(`Unknown road node in edge ${a}-${b}`);
  return { id: `e${i}`, a, b, type, name, km: Math.round(distKm(na, nb) * ROAD_CURVE * 100) / 100 };
});

export const ROAD_GRAPH: RoadGraph = { nodes: NODES, edges: EDGES };

/** Free-flow speed in km/h by road type (for a light commercial vehicle). */
export const FREE_SPEED: Record<RoadType, number> = {
  highway: 52,
  ring: 40,
  outer: 46,
  arterial: 30,
  link: 34,
  inner: 18,
  estate: 22,
};

/** How strongly each road type feels the hourly congestion curve (0 = not at all). */
export const CONGESTION_SENSITIVITY: Record<RoadType, number> = {
  highway: 0.55,
  ring: 0.9,
  outer: 0.45,
  arterial: 1,
  link: 0.5,
  inner: 1.15,
  estate: 0.4,
};

/** Citywide speed factor by hour of day (1 = free flow). Smooth, piecewise linear between hours. */
const HOURLY: number[] = [
  1, 1, 1, 1, 1, 0.98, 0.92, 0.82, 0.68, 0.6, 0.64, 0.74, 0.78, 0.76, 0.76, 0.74, 0.7, 0.6, 0.56, 0.62, 0.76, 0.86, 0.94, 1,
];

export function congestionFactor(hour: number, type: RoadType): number {
  const h = ((hour % 24) + 24) % 24;
  const i = Math.floor(h);
  const f = h - i;
  const base = HOURLY[i]! * (1 - f) + HOURLY[(i + 1) % 24]! * f;
  const s = CONGESTION_SENSITIVITY[type];
  return Math.max(0.3, 1 - (1 - base) * s);
}

/** Bounding box of the drawable map, in km. */
export const MAP_BOUNDS = (() => {
  const xs = NODES.map((n) => n.x);
  const ys = NODES.map((n) => n.y);
  const pad = 3;
  return {
    minX: Math.min(...xs) - pad,
    maxX: Math.max(...xs) + pad,
    minY: Math.min(...ys) - pad,
    maxY: Math.max(...ys) + pad,
  };
})();

/** Nearest road node to a point. */
export function nearestNode(p: { x: number; y: number }): { node: RoadNode; km: number } {
  let best = NODES[0]!;
  let bd = Infinity;
  for (const n of NODES) {
    const d = distKm(n, p);
    if (d < bd) {
      bd = d;
      best = n;
    }
  }
  return { node: best, km: bd };
}

/** Out-of-area dealers used by the fallback module (fictional). */
export const OUT_OF_AREA_DEALERS = [
  { id: "ooa-wardha", name: "Sevagram Mill Stores, Wardha", town: "Wardha", km: 78, hours: 2.2, phone: "+91 55507 31120" },
  { id: "ooa-amravati", name: "Ambadevi Industrial Supply, Amravati", town: "Amravati", km: 155, hours: 3.6, phone: "+91 55507 48861" },
  { id: "ooa-chandrapur", name: "Irai Power Spares, Chandrapur", town: "Chandrapur", km: 152, hours: 3.4, phone: "+91 55507 20934" },
];
