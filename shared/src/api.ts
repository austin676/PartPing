// API contract shared by server and web: zod request schemas + response types.
import { z } from "zod";
import type { FallbackPlan } from "./engine/fallback.ts";
import type { IngestReport, IngestRow } from "./engine/ingest.ts";
import type {
  Area,
  ClockState,
  Family,
  FilteredOption,
  Holder,
  Identification,
  Machine,
  Part,
  PartRequest,
  Ping,
  RoadGraph,
  SearchOption,
  StockLine,
} from "./types.ts";

export const RankModeSchema = z.enum(["fastest", "certain", "cost", "exact"]);
export const PickupModeSchema = z.enum(["runner", "holder-delivers", "tempo"]);

export const RequestInputSchema = z.object({
  factoryId: z.string().min(1).max(64),
  partText: z.string().max(200).default(""),
  partId: z.string().max(80).nullable().optional(),
  machineId: z.string().max(80).nullable().optional(),
  qty: z.number(),
  lineDownAt: z.number(),
  costPerHour: z.number(),
  deadlineAt: z.number(),
  rankMode: RankModeSchema.optional(),
});
export type RequestInputBody = z.infer<typeof RequestInputSchema>;

export const RankBodySchema = z.object({ mode: RankModeSchema });
export const ReplyBodySchema = z.object({
  answer: z.enum(["yes", "no", "equivalent"]),
  qty: z.number().int().min(0).max(999).nullable().optional(),
  price: z.number().min(0).max(10_000_000).nullable().optional(),
  partText: z.string().max(120).nullable().optional(),
  text: z.string().max(300).nullable().optional(),
});
export const TextReplyBodySchema = z.object({ text: z.string().min(1).max(300) });
export const PickupBodySchema = z.object({ mode: PickupModeSchema });
export const GateBodySchema = z.object({ code: z.string().regex(/^\d{4}$/, "Handover code is 4 digits") });
export const ClockBodySchema = z.object({
  playing: z.boolean().optional(),
  speed: z.union([z.literal(1), z.literal(10), z.literal(60)]).optional(),
  jumpMinutes: z.number().min(0).max(24 * 60).optional(),
});
export const MappingSchema = z.object({
  part: z.number().int().nullable().optional(),
  qty: z.number().int().nullable().optional(),
  price: z.number().int().nullable().optional(),
  shelf: z.number().int().nullable().optional(),
  date: z.number().int().nullable().optional(),
  condition: z.number().int().nullable().optional(),
});
export const ImportPreviewBodySchema = z.object({
  holderId: z.string().min(1),
  text: z.string().min(1, "Paste or upload some rows first").max(1_000_000),
  mapping: MappingSchema.optional(),
  hasHeader: z.boolean().optional(),
});
export const ImportRowSchema = z.object({
  row: z.number().int(),
  partText: z.string().max(200),
  partId: z.string().max(80).nullable().optional(),
  qtyRaw: z.string().max(60),
  priceRaw: z.string().max(60),
  shelf: z.string().max(40),
  condition: z.enum(["new", "used-good", "refurbished"]).optional(),
  confirmedAt: z.number().nullable().optional(),
});
export const ImportCommitBodySchema = z.object({ holderId: z.string().min(1), rows: z.array(ImportRowSchema).max(5000) });
export const LedgerBodySchema = z.object({ holderId: z.string().min(1), part: z.string().min(1).max(200), qty: z.string().max(40), shelf: z.string().max(40) });
export const LinePatchBodySchema = z.object({
  qtyRaw: z.string().max(60).optional(),
  priceRaw: z.string().max(60).optional(),
  shelf: z.string().max(40).optional(),
  partId: z.string().max(80).optional(),
  confirm: z.boolean().optional(),
});
export const RecountBodySchema = z.object({ holderId: z.string().min(1), lineIds: z.array(z.string()).max(5000).optional() });

// ------------------------------------------------------------ responses
export interface HolderSummary {
  id: string;
  name: string;
  kind: Holder["kind"];
  subtype: string;
  areaId: string;
  x: number;
  y: number;
  lat: number;
  lon: number;
  nodeId: string;
  lastMileKm: number;
  contact: Holder["contact"];
  opensAt: number;
  closesAt: number;
  offDay: number | null;
  stockStyle: Holder["stockStyle"];
  delivers: boolean;
  onboardOrder: number;
  onboardStage: number;
  replyMin: number;
  replyRate: number;
  accuracy: number;
  reliability: number;
  pings: number;
  lines: number;
  machines: Machine[];
  costPerHour: number | null;
  shiftEnds: number[];
}

export interface Meta {
  areas: Area[];
  graph: RoadGraph;
  holders: HolderSummary[];
  families: { id: Family; label: string }[];
  clock: ClockState;
  seedDay: number;
  demoFactoryId: string;
  catalogueSize: number;
  stockLines: number;
}

export interface CatalogueItem {
  id: string;
  family: Family;
  brand: string | null;
  mpn: string;
  name: string;
  aliases: string[];
  price: number;
}

export interface RequestView {
  now: number;
  request: PartRequest;
  factory: HolderSummary;
  part: Part;
  identification: Identification;
  options: SearchOption[];
  filtered: FilteredOption[];
  usualWaitMinutes: number;
  fallback: FallbackPlan | null;
  holders: Record<string, HolderSummary>;
}

export interface RequestListItem {
  id: string;
  createdAt: number;
  factoryId: string;
  factoryName: string;
  areaId: string;
  partId: string | null;
  partLabel: string;
  status: PartRequest["status"];
  lineDownAt: number;
  costPerHour: number;
  deadlineAt: number;
  restartedAt: number | null;
  confirmedHolderId: string | null;
}

export interface InboxItem {
  ping: Ping;
  request: {
    id: string;
    partId: string;
    partLabel: string;
    partName: string;
    qty: number;
    deadlineAt: number;
    lineDownAt: number;
    costPerHour: number;
    factoryName: string;
    factoryArea: string;
    km: number;
    urgency: "critical" | "high" | "normal";
    status: PartRequest["status"];
    handoverCode: string | null;
    pickupMode: string | null;
  };
  line: StockLine | null;
  preview: string;
}

export interface HolderStockView {
  holder: HolderSummary;
  lines: (StockLine & { partLabel: string | null; freshness: number; freshnessLabel: string; family: Family | null })[];
}

export interface ImportPreviewResponse {
  report: IngestReport;
}

export interface ImportCommitResponse {
  imported: number;
  skipped: { row: number; reason: string }[];
  lines: StockLine[];
}

export interface LedgerResponse {
  row: IngestRow;
  line: StockLine | null;
}

export type ServerEvent =
  | { type: "hello"; clock: ClockState }
  | { type: "clock"; clock: ClockState }
  | { type: "request"; id: string; status: PartRequest["status"] }
  | { type: "ping"; requestId: string; holderId: string; pingId: string; status: Ping["status"] }
  | { type: "stock"; holderId: string }
  | { type: "holders" }
  | { type: "outcome"; requestId: string };

export interface ApiError {
  error: string;
  fields?: { field: string; code: string; message: string }[];
}
