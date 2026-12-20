// Domain types shared by engine, server and web.

export type HolderKind = "factory" | "dealer" | "repair";
export type StockStyle = "paper" | "spreadsheet" | "tidy";
export type Family =
  | "bearing"
  | "v-belt"
  | "timing-belt"
  | "prox-sensor"
  | "photo-sensor"
  | "solenoid-valve"
  | "cylinder"
  | "fitting"
  | "contactor"
  | "relay"
  | "motor-part"
  | "coupling"
  | "oil-seal";
export type FitLevel = "exact" | "caveat" | "no";
export type PickupMode = "runner" | "holder-delivers" | "tempo";
export type RoadType = "highway" | "ring" | "outer" | "arterial" | "link" | "inner" | "estate";
export type Condition = "new" | "used-good" | "refurbished";
export type RankMode = "fastest" | "certain" | "cost" | "exact";
export type Role = "requester" | "holder" | "desk";
export type MoveRate = "fast" | "medium" | "slow";

export interface Area {
  id: string;
  name: string;
  short: string;
  kind: "estate" | "market" | "corridor" | "town";
  lat: number;
  lon: number;
  x: number;
  y: number;
  radiusKm: number;
  /** Typical hours a line waits for a part here without PartPing (phone around, drive to Itwari). */
  usualWaitHours: number;
}

export interface RoadNode {
  id: string;
  name: string;
  lat: number;
  lon: number;
  x: number;
  y: number;
}

export interface RoadEdge {
  id: string;
  a: string;
  b: string;
  type: RoadType;
  name: string;
  km: number;
}

export interface RoadGraph {
  nodes: RoadNode[];
  edges: RoadEdge[];
}

export interface Machine {
  id: string;
  name: string;
  line: string;
  usualParts: string[];
}

export interface HolderHabits {
  /** chance they answer a ping at all */
  replyRate: number;
  /** median minutes to answer when they do */
  medianReplyMin: number;
  replySigma: number;
  /** prior chance that a line they list is really there */
  accuracy: number;
  /** minutes to find, pack and hand over */
  prepMinutes: number;
}

export interface HolderStats {
  pings: number;
  replies: number;
  yes: number;
  hadIt: number;
  fills: number;
  /** learned moving averages */
  responseMinEma: number;
  accuracyEma: number;
  replyRateEma: number;
  demandByFamily: Partial<Record<Family, number>>;
  lastUpdatedAt: number;
}

export interface Holder {
  id: string;
  name: string;
  kind: HolderKind;
  subtype: string;
  areaId: string;
  lat: number;
  lon: number;
  x: number;
  y: number;
  nodeId: string;
  lastMileKm: number;
  contact: { name: string; role: string; phone: string };
  /** minutes of day */
  opensAt: number;
  closesAt: number;
  /** weekly off day 0-6, or null if open every day */
  offDay: number | null;
  delivers: boolean;
  deliveryVehicle: "bike" | "tempo" | null;
  habits: HolderHabits;
  stockStyle: StockStyle;
  stats: HolderStats;
  /** order in which the pilot onboards this holder (1 = first) */
  onboardOrder: number;
  onboardStage: number;
  /** when this holder joined the pilot network */
  joinedAt: number;
  /** factories only */
  machines: Machine[];
  costPerHour: number | null;
  shiftEnds: number[];
}

export interface Part {
  id: string;
  family: Family;
  brand: string | null;
  mpn: string;
  name: string;
  spec: Record<string, string | number>;
  specKey: string;
  aliases: string[];
  price: number;
  criticality: "A" | "B" | "C";
  moveRate: MoveRate;
  fitMinutes: number;
}

export interface InterchangeEdge {
  a: string;
  b: string;
  fit: Exclude<FitLevel, "no">;
  caveat: string | null;
}

export interface StockLine {
  id: string;
  holderId: string;
  rawText: string;
  partId: string | null;
  matchConfidence: number;
  qtyRaw: string;
  qty: number | null;
  qtyApprox: boolean;
  priceRaw: string;
  price: number | null;
  shelf: string;
  condition: Condition;
  lastConfirmedAt: number;
  lastMovedAt: number;
  source: "seed" | "csv" | "ledger" | "recount";
  reservedQty: number;
  reservedUntil: number | null;
  reservedFor: string | null;
}

export interface Factor {
  key: string;
  label: string;
  /** effect in percentage points on the headline probability (negative = hurts) */
  impactPp: number;
  detail: string;
}

export interface FreshnessResult {
  p: number;
  daysSinceConfirmed: number;
  factors: Factor[];
  label: "fresh" | "likely" | "doubtful" | "stale";
}

export interface ReachMode {
  mode: PickupMode;
  available: boolean;
  reason: string | null;
  /** median minutes from "go" to part at the factory gate */
  minutes: number;
  sigma: number;
  km: number;
  costRs: number;
  detail: string;
}

export interface ReachResult {
  holderId: string;
  open: boolean;
  closedReason: string | null;
  km: number;
  route: string[];
  modes: ReachMode[];
  best: PickupMode | null;
}

export interface OutlookResult {
  pInTime: number;
  pSuccess: number;
  expectedMinutes: number;
  p10: number;
  p50: number;
  p90: number;
  expectedLossRs: number;
  savesRs: number;
  savesShare: number;
  factors: Factor[];
  sketch: { m: number; p: number }[];
  components: { label: string; median: number }[];
}

export interface SearchOption {
  id: string;
  holderId: string;
  holderName: string;
  holderKind: HolderKind;
  holderSubtype: string;
  areaId: string;
  stockLineId: string;
  partId: string;
  mpn: string;
  brand: string | null;
  partName: string;
  fit: Exclude<FitLevel, "no">;
  caveat: string | null;
  qtyAvailable: number | null;
  qtyRaw: string;
  qtyApprox: boolean;
  price: number | null;
  condition: Condition;
  lastConfirmedAt: number;
  reliability: number;
  replyMinutes: number;
  replyRate: number;
  freshness: FreshnessResult;
  reach: ReachResult;
  mode: PickupMode;
  outlook: OutlookResult;
  totalCostRs: number;
  rank: number;
  /** other matching lines at the same holder */
  alsoHas: string[];
}

export interface FilteredOption {
  id: string;
  holderId: string;
  holderName: string;
  holderKind: HolderKind;
  partId: string | null;
  mpn: string;
  reasonCode: "closed" | "misses-deadline" | "low-confidence" | "no-fit" | "short-qty" | "reserved" | "not-exact" | "already-declined";
  reason: string;
}

export interface EquivalentPart {
  partId: string;
  fit: Exclude<FitLevel, "no">;
  caveat: string | null;
}

export interface Identification {
  query: string;
  normalised: string;
  partId: string | null;
  confidence: number;
  matchedOn: string;
  candidates: { partId: string; score: number; matchedOn: string }[];
  equivalents: EquivalentPart[];
  notes: string[];
}

export type PingStatus = "queued" | "sent" | "seen" | "yes" | "equivalent" | "no" | "no-reply" | "cancelled";

export interface Ping {
  id: string;
  requestId: string;
  holderId: string;
  stockLineId: string;
  partId: string;
  fit: Exclude<FitLevel, "no">;
  wave: number;
  rankAtSend: number;
  sentAt: number;
  seenAt: number | null;
  answeredAt: number | null;
  status: PingStatus;
  reply: {
    qty: number | null;
    price: number | null;
    partText: string | null;
    partId: string | null;
    text: string | null;
    by: "holder" | "sim";
  } | null;
  /** pre-drawn simulated behaviour (seeded from the ping id) */
  sim: { replyAt: number | null; seenAt: number; decision: "yes" | "no" | "silent" };
}

export interface Wave {
  n: number;
  startedAt: number;
  timeoutAt: number;
  pingIds: string[];
  closedAt: number | null;
  closedReason: string | null;
}

export interface QueueEntry {
  holderId: string;
  stockLineId: string;
  partId: string;
  fit: Exclude<FitLevel, "no">;
  rank: number;
  /** modelled chance the part is really there, used to draw simulated behaviour */
  onShelfP: number;
  replyRate: number;
  replyMedianMin: number;
  replySigma: number;
}

export interface OutreachState {
  waveSize: number;
  timeoutMin: number;
  waves: Wave[];
  pings: Ping[];
  queue: QueueEntry[];
  cursor: number;
  confirmedPingId: string | null;
  exhausted: boolean;
}

export type RequestStatus =
  | "searching"
  | "pinging"
  | "confirmed"
  | "dispatched"
  | "at-gate"
  | "fitting"
  | "running"
  | "unfilled";

export interface Pickup {
  mode: PickupMode;
  chosenAt: number;
  departAt: number;
  atHolderAt: number;
  handoverAt: number;
  arriveAt: number;
  route: string[];
  km: number;
  handoverCode: string;
  gateVerifiedAt: number | null;
  gateAttempts: number;
}

export interface RequestSummary {
  downtimeMinutes: number;
  usualWaitMinutes: number;
  savedMinutes: number;
  savedRs: number;
  lostRs: number;
  partCostRs: number;
  transportRs: number;
  changes: string[];
  learning: { holderId: string; field: string; before: number; after: number; text: string }[];
}

export interface RequestEvent {
  at: number;
  kind: string;
  text: string;
}

export interface PartRequest {
  id: string;
  source: "live" | "history";
  createdAt: number;
  factoryId: string;
  partText: string;
  partId: string | null;
  machineId: string | null;
  qty: number;
  lineDownAt: number;
  costPerHour: number;
  deadlineAt: number;
  rankMode: RankMode;
  status: RequestStatus;
  outreach: OutreachState | null;
  confirmed: {
    pingId: string;
    holderId: string;
    stockLineId: string;
    partId: string;
    fit: Exclude<FitLevel, "no">;
    qty: number;
    price: number | null;
    at: number;
  } | null;
  pickup: Pickup | null;
  restartedAt: number | null;
  summary: RequestSummary | null;
  events: RequestEvent[];
}

/** Compact record of a past request (history and finished live requests), used by insights and learning. */
export interface Outcome {
  requestId: string;
  source: "live" | "history";
  factoryId: string;
  areaId: string;
  partId: string;
  family: Family;
  costPerHour: number;
  lineDownAt: number;
  requestedAt: number;
  confirmedAt: number | null;
  restartedAt: number | null;
  filled: boolean;
  holderId: string | null;
  downtimeMinutes: number;
  usualWaitMinutes: number;
  savedRs: number;
  pinged: { holderId: string; replied: boolean; replyMinutes: number | null; saidYes: boolean; hadIt: boolean | null }[];
}

export interface ClockState {
  now: number;
  playing: boolean;
  speed: number;
}
