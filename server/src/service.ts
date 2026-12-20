// Business logic: requests, outreach, fulfilment, learning, stock, insights. All engine calls go through
// @partping/shared; this layer only adds persistence, time (the simulation clock) and events.
import {
  AREA_BY_ID,
  AREAS,
  CATALOGUE,
  FAMILY_LABEL,
  FAMILIES,
  MIN,
  NODE_BY_ID,
  PART_BY_ID,
  RESERVE_MS,
  ROAD_GRAPH,
  DEMO_FACTORY_ID,
  applyReply,
  buildFallback,
  cleanCondition,
  cleanDate,
  cleanPrice,
  cleanQty,
  cleanRow,
  computeInsights,
  equivalentsOf,
  fmtDuration,
  fmtInr,
  fmtTime,
  freshness,
  growthCurve,
  identify,
  istHour,
  ingest,
  learn,
  ledgerEntry,
  markSeen,
  nearMisses,
  parseReply,
  partLabel,
  queueFromOptions,
  rankOptions,
  reach,
  rngFor,
  shortId,
  startOutreach,
  tickOutreach,
  travel,
  urgencyOf,
  validateIntake,
  type CatalogueItem,
  type ColumnMap,
  type Family,
  type GrowthResult,
  type Holder,
  type HolderSummary,
  type InboxItem,
  type Insights,
  type Meta,
  type Outcome,
  type OutreachEvent,
  type PartRequest,
  type PickupMode,
  type RankMode,
  type RequestListItem,
  type RequestView,
  type StockLine,
} from "@partping/shared";
import type { Bus } from "./bus.ts";
import type { Store } from "./db.ts";

export class HttpError extends Error {
  status: number;
  fields?: { field: string; code: string; message: string }[];
  constructor(status: number, message: string, fields?: { field: string; code: string; message: string }[]) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

const ACTIVE: PartRequest["status"][] = ["pinging", "confirmed", "dispatched", "at-gate", "fitting"];

export class Service {
  store: Store;
  bus: Bus;
  private growthCache: { key: string; value: GrowthResult } | null = null;
  private stockRev = 0;

  constructor(store: Store, bus: Bus) {
    this.store = store;
    this.bus = bus;
  }

  now() {
    return this.store.clock.now;
  }

  // ------------------------------------------------------------ summaries
  holderSummary(h: Holder): HolderSummary {
    return {
      id: h.id,
      name: h.name,
      kind: h.kind,
      subtype: h.subtype,
      areaId: h.areaId,
      x: h.x,
      y: h.y,
      lat: h.lat,
      lon: h.lon,
      nodeId: h.nodeId,
      lastMileKm: h.lastMileKm,
      contact: h.contact,
      opensAt: h.opensAt,
      closesAt: h.closesAt,
      offDay: h.offDay,
      stockStyle: h.stockStyle,
      delivers: h.delivers,
      onboardOrder: h.onboardOrder,
      onboardStage: h.onboardStage,
      replyMin: Math.round(h.stats.responseMinEma * 10) / 10,
      replyRate: h.stats.replyRateEma,
      accuracy: h.stats.accuracyEma,
      reliability: Math.round(h.stats.accuracyEma * h.stats.replyRateEma * 100) / 100,
      pings: h.stats.pings,
      lines: this.store.linesForHolder(h.id).length,
      machines: h.machines,
      costPerHour: h.costPerHour,
      shiftEnds: h.shiftEnds,
    };
  }

  meta(): Meta {
    return {
      areas: AREAS,
      graph: ROAD_GRAPH,
      holders: [...this.store.holders.values()].map((h) => this.holderSummary(h)),
      families: FAMILIES.map((id) => ({ id, label: FAMILY_LABEL[id] })),
      clock: this.store.clock,
      seedDay: this.store.seedDay,
      demoFactoryId: DEMO_FACTORY_ID,
      catalogueSize: CATALOGUE.length,
      stockLines: this.store.stock.size,
    };
  }

  catalogue(): CatalogueItem[] {
    return CATALOGUE.map((p) => ({ id: p.id, family: p.family, brand: p.brand, mpn: p.mpn, name: p.name, aliases: p.aliases, price: p.price }));
  }

  private holder(id: string): Holder {
    const h = this.store.holders.get(id);
    if (!h) throw new HttpError(404, `Unknown holder ${id}`);
    return h;
  }

  private request(id: string): PartRequest {
    const r = this.store.requests.get(id);
    if (!r) throw new HttpError(404, `No request ${id}`);
    return r;
  }

  private log(r: PartRequest, kind: string, text: string) {
    r.events.push({ at: this.now(), kind, text });
  }

  private holderName(id: string) {
    return this.store.holders.get(id)?.name ?? id;
  }

  // ------------------------------------------------------------ requests
  createRequest(body: {
    factoryId: string;
    partText: string;
    partId?: string | null;
    machineId?: string | null;
    qty: number;
    lineDownAt: number;
    costPerHour: number;
    deadlineAt: number;
    rankMode?: RankMode;
  }): RequestView {
    const now = this.now();
    const factories = new Map([...this.store.holders.values()].filter((h) => h.kind === "factory").map((h) => [h.id, h]));
    const res = validateIntake(body, { now, factories });
    if (!res.ok) throw new HttpError(422, "Please fix the highlighted fields", res.errors);
    const n = this.store.nextCounter();
    const id = shortId("r", `${body.factoryId}|${now}|${n}`);
    const part = PART_BY_ID[res.value.partId]!;
    const r: PartRequest = {
      id,
      source: "live",
      createdAt: now,
      factoryId: body.factoryId,
      partText: res.value.partText,
      partId: res.value.partId,
      machineId: body.machineId ?? null,
      qty: body.qty,
      lineDownAt: body.lineDownAt,
      costPerHour: body.costPerHour,
      deadlineAt: body.deadlineAt,
      rankMode: body.rankMode ?? "fastest",
      status: "searching",
      outreach: null,
      confirmed: null,
      pickup: null,
      restartedAt: null,
      summary: null,
      events: [],
    };
    this.log(r, "reported", `Line down since ${fmtTime(body.lineDownAt)}. Need ${body.qty} x ${partLabel(part)} by ${fmtTime(body.deadlineAt)}.`);
    this.log(r, "identified", `"${res.value.partText}" identified as ${partLabel(part)} (${Math.round(res.identification.confidence * 100)}%, ${res.identification.matchedOn}); ${res.identification.equivalents.length} interchangeable parts.`);
    this.store.saveRequest(r);
    this.bus.emit({ type: "request", id, status: r.status });
    return this.view(id);
  }

  listRequests(): RequestListItem[] {
    return [...this.store.requests.values()]
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((r) => {
        const f = this.store.holders.get(r.factoryId);
        const p = r.partId ? PART_BY_ID[r.partId] : undefined;
        return {
          id: r.id,
          createdAt: r.createdAt,
          factoryId: r.factoryId,
          factoryName: f?.name ?? r.factoryId,
          areaId: f?.areaId ?? "",
          partId: r.partId,
          partLabel: p ? partLabel(p) : r.partText,
          status: r.status,
          lineDownAt: r.lineDownAt,
          costPerHour: r.costPerHour,
          deadlineAt: r.deadlineAt,
          restartedAt: r.restartedAt,
          confirmedHolderId: r.confirmed?.holderId ?? null,
        };
      });
  }

  private rank(r: PartRequest, now: number, mode: RankMode = r.rankMode) {
    const factory = this.holder(r.factoryId);
    const ids = [r.partId!, ...equivalentsOf(r.partId!).map((e) => e.partId), ...nearMisses(r.partId!)];
    const exclude = new Map<string, string>();
    for (const p of r.outreach?.pings ?? []) {
      if (p.status === "no") exclude.set(p.holderId, `Said no at ${fmtTime(p.answeredAt ?? now)}`);
      if (p.status === "no-reply") exclude.set(p.holderId, `No reply in wave ${p.wave}`);
    }
    return rankOptions({
      request: { id: r.id, partId: r.partId!, qty: r.qty, lineDownAt: r.lineDownAt, costPerHour: r.costPerHour, deadlineAt: r.deadlineAt },
      factory,
      holders: this.store.holders,
      lines: this.store.linesForParts(ids),
      now,
      mode,
      excludeHolders: exclude,
    });
  }

  /** Ranked options are reused for 30 sim-seconds unless stock, outreach answers, status or mode change. */
  private rankCache = new Map<string, { key: string; value: ReturnType<Service["rank"]> }>();
  private rankedFor(r: PartRequest, now: number) {
    const answers = (r.outreach?.pings ?? []).map((p) => p.status[0]).join("");
    const key = [Math.floor(now / 30000), this.stockRev, this.store.outcomes.length, r.rankMode, r.status, answers].join("|");
    const hit = this.rankCache.get(r.id);
    if (hit && hit.key === key) return hit.value;
    const value = this.rank(r, now);
    if (this.rankCache.size > 200) this.rankCache.clear();
    this.rankCache.set(r.id, { key, value });
    return value;
  }

  view(id: string): RequestView {
    const r = this.request(id);
    // frozen after restart: score as of the restart moment
    const now = r.restartedAt ?? this.now();
    const ranked = this.rankedFor(r, now);
    const factory = this.holder(r.factoryId);
    const fallback = buildFallback({ partId: r.partId!, factory, holders: [...this.store.holders.values()], options: ranked.options, now });
    const holders: Record<string, HolderSummary> = {};
    const ids = new Set<string>([r.factoryId, ...ranked.options.map((o) => o.holderId), ...(r.outreach?.pings ?? []).map((p) => p.holderId)]);
    for (const hid of ids) {
      const h = this.store.holders.get(hid);
      if (h) holders[hid] = this.holderSummary(h);
    }
    return {
      now,
      request: r,
      factory: this.holderSummary(factory),
      part: PART_BY_ID[r.partId!]!,
      identification: identify(r.partText),
      options: ranked.options,
      filtered: ranked.filtered,
      usualWaitMinutes: ranked.usualWaitMinutes,
      fallback,
      holders,
    };
  }

  setRankMode(id: string, mode: RankMode): RequestView {
    const r = this.request(id);
    r.rankMode = mode;
    this.store.saveRequest(r);
    return this.view(id);
  }

  private applyEvents(r: PartRequest, events: OutreachEvent[]) {
    for (const e of events) {
      const who = e.holderId ? `${this.holderName(e.holderId)}: ` : "";
      this.log(r, e.kind, `${who}${e.text}`);
    }
  }

  startOutreach(id: string): RequestView {
    const r = this.request(id);
    if (r.outreach) throw new HttpError(409, "Outreach already started for this request");
    const now = this.now();
    const ranked = this.rank(r, now);
    if (!ranked.options.length) throw new HttpError(409, "No holders to ping: see the fallback options");
    const step = startOutreach(r, queueFromOptions(ranked.options), now);
    r.outreach = step.state;
    r.status = "pinging";
    this.applyEvents(r, step.events);
    this.store.saveRequest(r);
    this.emitPings(r);
    this.bus.emit({ type: "request", id: r.id, status: r.status });
    return this.view(id);
  }

  private emitPings(r: PartRequest) {
    for (const p of r.outreach?.pings ?? []) this.bus.emit({ type: "ping", requestId: r.id, holderId: p.holderId, pingId: p.id, status: p.status });
  }

  private findPing(pingId: string): { r: PartRequest; pingIdx: number } {
    for (const r of this.store.requests.values()) {
      const idx = r.outreach?.pings.findIndex((p) => p.id === pingId) ?? -1;
      if (idx >= 0) return { r, pingIdx: idx };
    }
    throw new HttpError(404, `No ping ${pingId}`);
  }

  seen(pingId: string) {
    const { r } = this.findPing(pingId);
    if (!r.outreach) return;
    const before = r.outreach.pings.find((p) => p.id === pingId)!.status;
    r.outreach = markSeen(r.outreach, pingId, this.now());
    if (before === "sent") {
      this.store.saveRequest(r);
      const p = r.outreach.pings.find((x) => x.id === pingId)!;
      this.bus.emit({ type: "ping", requestId: r.id, holderId: p.holderId, pingId, status: p.status });
    }
  }

  reply(pingId: string, body: { answer: "yes" | "no" | "equivalent"; qty?: number | null; price?: number | null; partText?: string | null; text?: string | null }, by: "holder" | "sim" = "holder") {
    const { r } = this.findPing(pingId);
    if (!r.outreach) throw new HttpError(409, "No outreach for this ping");
    const ping = r.outreach.pings.find((p) => p.id === pingId)!;
    if (!["sent", "seen"].includes(ping.status)) throw new HttpError(409, ping.status === "cancelled" ? "This request was already filled by another holder" : `Already answered (${ping.status})`);
    const now = this.now();
    const step = applyReply(r.outreach, pingId, { ...body, by }, r.partId!, r.qty, now);
    r.outreach = step.state;
    this.applyEvents(r, step.events);
    if (r.outreach.confirmedPingId === pingId) this.onConfirmed(r, now);
    else {
      const t = tickOutreach(r.outreach, r.id, now);
      r.outreach = t.state;
      this.applyEvents(r, t.events);
      if (r.outreach.exhausted) r.status = "unfilled";
    }
    this.store.saveRequest(r);
    this.emitPings(r);
    this.bus.emit({ type: "request", id: r.id, status: r.status });
    return { ok: true, status: r.outreach.pings.find((p) => p.id === pingId)!.status };
  }

  textReply(pingId: string, text: string) {
    const parsed = parseReply(text);
    if (parsed.answer === "unknown") throw new HttpError(422, parsed.note, [{ field: "text", code: "unreadable", message: parsed.note }]);
    const res = this.reply(pingId, { answer: parsed.answer, qty: parsed.qty, price: parsed.price, partText: parsed.partText, text });
    return { ...res, parsed };
  }

  private onConfirmed(r: PartRequest, now: number) {
    const ping = r.outreach!.pings.find((p) => p.id === r.outreach!.confirmedPingId)!;
    const partId = ping.reply?.partId ?? ping.partId;
    let line = this.store.stock.get(ping.stockLineId);
    if (partId !== ping.partId) {
      const alt = this.store.linesForHolder(ping.holderId).find((l) => l.partId === partId);
      if (alt) line = alt;
    }
    const fit = partId === r.partId ? "exact" : (equivalentsOf(r.partId!).find((e) => e.partId === partId)?.fit ?? ping.fit);
    r.confirmed = {
      pingId: ping.id,
      holderId: ping.holderId,
      stockLineId: line?.id ?? ping.stockLineId,
      partId,
      fit,
      qty: Math.max(r.qty, ping.reply?.qty ?? r.qty) >= r.qty ? r.qty : ping.reply?.qty ?? r.qty,
      price: ping.reply?.price ?? line?.price ?? null,
      at: now,
    };
    r.status = "confirmed";
    if (line) {
      this.store.saveLine({ ...line, reservedQty: r.qty, reservedUntil: now + RESERVE_MS, reservedFor: r.id, lastConfirmedAt: now });
      this.bus.emit({ type: "stock", holderId: line.holderId });
    }
    this.log(r, "reserved", `${r.qty} reserved at ${this.holderName(ping.holderId)} until ${fmtTime(now + RESERVE_MS)}. Choose pickup.`);
  }

  choosePickup(id: string, mode: PickupMode): RequestView {
    const r = this.request(id);
    if (r.status !== "confirmed" || !r.confirmed) throw new HttpError(409, "Pickup can be chosen once a holder has confirmed");
    const h = this.holder(r.confirmed.holderId);
    const f = this.holder(r.factoryId);
    const now = this.now();
    const rr = reach({ holder: h, factory: f, now, partId: r.confirmed.partId });
    const m = rr.modes.find((x) => x.mode === mode);
    if (!m || !m.available) throw new HttpError(422, m?.reason ?? "That pickup option is not available", [{ field: "mode", code: "unavailable", message: m?.reason ?? "Not available" }]);
    const hour = istHour(now);
    const prep = h.habits.prepMinutes;
    let atHolderAt: number;
    let handoverAt: number;
    let arriveAt: number;
    if (mode === "runner") {
      const out = travel(f, h, hour, "bike");
      atHolderAt = now + (5 + out.minutes) * MIN;
      handoverAt = atHolderAt + Math.max(5, prep * 0.6) * MIN;
      arriveAt = handoverAt + travel(h, f, hour, "bike").minutes * MIN;
    } else if (mode === "holder-delivers") {
      atHolderAt = now;
      handoverAt = now + prep * MIN;
      arriveAt = handoverAt + travel(h, f, hour, h.deliveryVehicle ?? "bike").minutes * MIN;
    } else {
      atHolderAt = now + 25 * MIN;
      handoverAt = atHolderAt + prep * 0.5 * MIN;
      arriveAt = handoverAt + travel(h, f, hour, "tempo").minutes * MIN;
    }
    const code = String(1000 + Math.floor(rngFor("handover", r.id).next() * 9000));
    r.pickup = {
      mode,
      chosenAt: now,
      departAt: now,
      atHolderAt: Math.round(atHolderAt),
      handoverAt: Math.round(handoverAt),
      arriveAt: Math.round(arriveAt),
      route: rr.route,
      km: m.km,
      handoverCode: code,
      gateVerifiedAt: null,
      gateAttempts: 0,
    };
    r.status = "dispatched";
    this.log(r, "pickup", `${mode === "runner" ? "Runner leaves now" : mode === "holder-delivers" ? `${h.name} packs and delivers` : "Tempo booked"}. ETA ${fmtTime(arriveAt)} at the gate (${fmtDuration((arriveAt - now) / MIN)}). Handover code issued.`);
    this.store.saveRequest(r);
    this.bus.emit({ type: "request", id: r.id, status: r.status });
    this.bus.emit({ type: "ping", requestId: r.id, holderId: h.id, pingId: r.confirmed.pingId, status: "yes" });
    return this.view(id);
  }

  verifyGate(id: string, code: string): RequestView {
    const r = this.request(id);
    if (!r.pickup) throw new HttpError(409, "No pickup in progress");
    if (r.status === "dispatched") throw new HttpError(409, `The part is still on the way: due at the gate at ${fmtTime(r.pickup.arriveAt)}`);
    if (r.status !== "at-gate") throw new HttpError(409, "Handover already checked");
    r.pickup.gateAttempts += 1;
    if (code !== r.pickup.handoverCode) {
      this.store.saveRequest(r);
      throw new HttpError(422, "Code does not match. Ask the runner to read it from the holder's slip.", [{ field: "code", code: "mismatch", message: "Code does not match" }]);
    }
    r.pickup.gateVerifiedAt = this.now();
    r.status = "fitting";
    this.log(r, "gate", `Handover code checked at the gate. Part handed to maintenance for fitting.`);
    this.store.saveRequest(r);
    this.bus.emit({ type: "request", id: r.id, status: r.status });
    return this.view(id);
  }

  restart(id: string): RequestView {
    const r = this.request(id);
    if (r.status !== "fitting") throw new HttpError(409, r.status === "running" ? "Line already marked running" : "Check the handover code at the gate first");
    const now = this.now();
    r.restartedAt = now;
    r.status = "running";
    const factory = this.holder(r.factoryId);
    const area = AREA_BY_ID[factory.areaId]!;
    const part = PART_BY_ID[r.partId!]!;
    const usualWaitMinutes = area.usualWaitHours * 60;
    const downtimeMinutes = (now - r.lineDownAt) / MIN;
    const savedMinutes = usualWaitMinutes - downtimeMinutes;

    // learning: every pinged holder, oldest ping first
    const learning: NonNullable<PartRequest["summary"]>["learning"] = [];
    const pinged: Outcome["pinged"] = [];
    const confirmedHolder = r.confirmed?.holderId ?? null;
    let freshBefore: number | null = null;
    let freshAfter: number | null = null;
    let sampleLine: StockLine | undefined;
    if (confirmedHolder) {
      sampleLine = this.store.linesForHolder(confirmedHolder).find((l) => l.partId && l.id !== r.confirmed!.stockLineId);
      if (sampleLine) freshBefore = freshness({ line: sampleLine, holder: this.holder(confirmedHolder), now }).p;
    }
    for (const p of r.outreach?.pings ?? []) {
      const h = this.store.holders.get(p.holderId);
      if (!h) continue;
      const replied = p.answeredAt !== null && ["yes", "no", "equivalent"].includes(p.status);
      const replyMinutes = replied ? (p.answeredAt! - p.sentAt) / MIN : null;
      const saidYes = p.status === "yes" || p.status === "equivalent";
      const hadIt = p.id === r.confirmed?.pingId ? r.pickup?.gateVerifiedAt != null : null;
      if (p.status === "cancelled" && !replied) continue; // never had a chance to answer
      const res = learn(h.stats, { replied, replyMinutes, saidYes, hadIt, filled: p.id === r.confirmed?.pingId, family: part.family }, now);
      this.store.saveHolder({ ...h, stats: res.stats });
      pinged.push({ holderId: h.id, replied, replyMinutes, saidYes, hadIt });
      for (const c of res.changes) {
        if (p.holderId !== confirmedHolder && c.field !== "replyRateEma") continue;
        const fmt = (x: number) => (c.field === "responseMinEma" ? `${x.toFixed(1)} min` : `${Math.round(x * 100)}%`);
        const label = c.field === "responseMinEma" ? "reply time" : c.field === "accuracyEma" ? "stock accuracy" : "reply rate";
        learning.push({ holderId: h.id, field: c.field, before: c.before, after: c.after, text: `${h.name}: ${label} ${fmt(c.before)} -> ${fmt(c.after)} (${c.text.toLowerCase()})` });
      }
    }
    if (confirmedHolder && sampleLine) {
      freshAfter = freshness({ line: sampleLine, holder: this.holder(confirmedHolder), now }).p;
      learning.push({
        holderId: confirmedHolder,
        field: "freshness",
        before: freshBefore ?? 0,
        after: freshAfter,
        text: `${this.holderName(confirmedHolder)}: freshness of their ${sampleLine.rawText} line ${Math.round((freshBefore ?? 0) * 100)}% -> ${Math.round(freshAfter * 100)}%`,
      });
    }

    // stock moves: the confirmed line is taken off the shelf
    if (r.confirmed) {
      const line = this.store.stock.get(r.confirmed.stockLineId);
      if (line) {
        const qty = line.qty === null ? null : Math.max(0, line.qty - r.confirmed.qty);
        this.store.saveLine({ ...line, qty, qtyRaw: qty === null ? line.qtyRaw : String(qty), qtyApprox: false, lastConfirmedAt: r.pickup?.handoverAt ?? now, lastMovedAt: now, reservedQty: 0, reservedUntil: null, reservedFor: null });
        this.bus.emit({ type: "stock", holderId: line.holderId });
      }
    }
    const transportRs = (() => {
      if (!r.pickup || !r.confirmed) return 0;
      const h = this.holder(r.confirmed.holderId);
      const m = reach({ holder: h, factory, now: r.pickup.chosenAt, partId: r.confirmed.partId }).modes.find((x) => x.mode === r.pickup!.mode);
      return m?.costRs ?? 0;
    })();
    const partCostRs = (r.confirmed?.price ?? PART_BY_ID[r.confirmed?.partId ?? r.partId!]!.price) * r.qty;
    const changes: string[] = [];
    const waves = r.outreach?.waves ?? [];
    if (waves.length > 1) changes.push(`${waves.length} waves of pings: ${waves.filter((w) => w.closedReason === "timeout").length} timed out, ${waves.filter((w) => w.closedReason === "all declined").length} all declined.`);
    if (r.confirmed && r.confirmed.fit === "caveat") changes.push(`Used an equivalent that fits with a caveat: ${partLabel(PART_BY_ID[r.confirmed.partId]!)}.`);
    if (r.pickup) {
      const planned = (r.pickup.arriveAt - r.pickup.chosenAt) / MIN;
      const verifyLag = r.pickup.gateVerifiedAt ? (r.pickup.gateVerifiedAt - r.pickup.arriveAt) / MIN : 0;
      changes.push(`Pickup by ${r.pickup.mode === "runner" ? "own runner" : r.pickup.mode === "tempo" ? "tempo" : "the holder"}: ${fmtDuration(planned)} door to gate, ${r.pickup.km} km.`);
      if (verifyLag > 5) changes.push(`Part waited ${fmtDuration(verifyLag)} at the gate before the code was checked.`);
      if (r.pickup.gateAttempts > 1) changes.push(`Handover code needed ${r.pickup.gateAttempts} tries at the gate.`);
    }
    const confirmMin = r.confirmed && r.outreach?.waves[0] ? (r.confirmed.at - r.outreach.waves[0].startedAt) / MIN : null;
    if (confirmMin !== null) changes.push(`Confirmed ${fmtDuration(confirmMin)} after the first ping.`);
    r.summary = {
      downtimeMinutes: Math.round(downtimeMinutes),
      usualWaitMinutes,
      savedMinutes: Math.round(savedMinutes),
      savedRs: Math.round((savedMinutes / 60) * r.costPerHour),
      lostRs: Math.round((downtimeMinutes / 60) * r.costPerHour),
      partCostRs,
      transportRs,
      changes,
      learning,
    };
    this.log(r, "running", `Line running at ${fmtTime(now)}. Downtime ${fmtDuration(downtimeMinutes)} against the usual ${fmtDuration(usualWaitMinutes)} in ${area.name}: ${fmtInr(r.summary.savedRs)} saved.`);
    this.store.saveRequest(r);
    this.store.saveOutcome({
      requestId: r.id,
      source: "live",
      factoryId: r.factoryId,
      areaId: factory.areaId,
      partId: r.partId!,
      family: part.family,
      costPerHour: r.costPerHour,
      lineDownAt: r.lineDownAt,
      requestedAt: r.createdAt,
      confirmedAt: r.confirmed?.at ?? null,
      restartedAt: now,
      filled: true,
      holderId: confirmedHolder,
      downtimeMinutes: Math.round(downtimeMinutes),
      usualWaitMinutes,
      savedRs: r.summary.savedRs,
      pinged,
    });
    this.growthCache = null;
    this.bus.emit({ type: "request", id: r.id, status: r.status });
    this.bus.emit({ type: "outcome", requestId: r.id });
    this.bus.emit({ type: "holders" });
    return this.view(id);
  }

  // ------------------------------------------------------------ simulation step (called by the clock)
  advance(now: number) {
    for (const r of this.store.requests.values()) {
      if (!ACTIVE.includes(r.status)) continue;
      let changed = false;
      if (r.status === "pinging" && r.outreach) {
        for (const p of r.outreach.pings) {
          if (this.bus.isLive(p.holderId)) continue; // a real holder answers for themselves
          if (p.status === "sent" && now >= p.sim.seenAt) {
            r.outreach = markSeen(r.outreach, p.id, now);
            changed = true;
            this.bus.emit({ type: "ping", requestId: r.id, holderId: p.holderId, pingId: p.id, status: "seen" });
          }
        }
        const due = r.outreach.pings
          .filter((p) => (p.status === "sent" || p.status === "seen") && p.sim.replyAt !== null && now >= p.sim.replyAt && !this.bus.isLive(p.holderId))
          .sort((a, b) => a.sim.replyAt! - b.sim.replyAt!);
        for (const p of due) {
          if (r.outreach.confirmedPingId) break;
          const line = this.store.stock.get(p.stockLineId);
          const price = line?.price ?? Math.round(PART_BY_ID[p.partId]!.price * 1.1);
          const step = applyReply(
            r.outreach,
            p.id,
            p.sim.decision === "yes" ? { answer: "yes", qty: Math.max(r.qty, line?.qty ?? r.qty), price, text: `YES ${Math.max(r.qty, line?.qty ?? r.qty)} ${price}`, by: "sim" } : { answer: "no", text: "NO", by: "sim" },
            r.partId!,
            r.qty,
            p.sim.replyAt!,
          );
          r.outreach = step.state;
          this.applyEvents(r, step.events.map((e) => ({ ...e, text: `${e.text} (simulated reply)` })));
          changed = true;
          if (r.outreach.confirmedPingId === p.id) this.onConfirmed(r, now);
        }
        if (!r.outreach.confirmedPingId) {
          const t = tickOutreach(r.outreach, r.id, now);
          if (t.events.length) {
            r.outreach = t.state;
            this.applyEvents(r, t.events);
            changed = true;
            if (r.outreach.exhausted) r.status = "unfilled";
          }
        }
        if (changed) this.emitPings(r);
      }
      if (r.status === "dispatched" && r.pickup && now >= r.pickup.arriveAt) {
        r.status = "at-gate";
        this.log(r, "at-gate", `Part at the factory gate. Check the handover code.`);
        changed = true;
      }
      if (changed) {
        this.store.saveRequest(r);
        this.bus.emit({ type: "request", id: r.id, status: r.status });
      }
    }
    // expire reservations
    for (const l of this.store.stock.values()) {
      if (l.reservedUntil && l.reservedUntil < now) {
        const req = l.reservedFor ? this.store.requests.get(l.reservedFor) : undefined;
        if (req && ["confirmed", "dispatched", "at-gate", "fitting"].includes(req.status)) continue;
        this.store.saveLine({ ...l, reservedQty: 0, reservedUntil: null, reservedFor: null });
      }
    }
  }

  // ------------------------------------------------------------ holder side
  inbox(holderId: string): InboxItem[] {
    const h = this.holder(holderId);
    const items: InboxItem[] = [];
    for (const r of this.store.requests.values()) {
      for (const p of r.outreach?.pings ?? []) {
        if (p.holderId !== holderId) continue;
        const f = this.store.holders.get(r.factoryId)!;
        const part = PART_BY_ID[r.partId!]!;
        const asked = PART_BY_ID[p.partId]!;
        const line = this.store.stock.get(p.stockLineId) ?? null;
        const km = reach({ holder: h, factory: f, now: p.sentAt, partId: p.partId }).km;
        const u = urgencyOf(r, p.sentAt);
        const mine = r.confirmed?.pingId === p.id;
        items.push({
          ping: p,
          request: {
            id: r.id,
            partId: p.partId,
            partLabel: partLabel(asked),
            partName: asked.name,
            qty: r.qty,
            deadlineAt: r.deadlineAt,
            lineDownAt: r.lineDownAt,
            costPerHour: r.costPerHour,
            factoryName: f.name,
            factoryArea: AREA_BY_ID[f.areaId]?.name ?? f.areaId,
            km,
            urgency: u.level,
            status: r.status,
            handoverCode: mine && r.pickup ? r.pickup.handoverCode : null,
            pickupMode: mine && r.pickup ? r.pickup.mode : null,
          },
          line,
          preview:
            `PartPing: line down at ${f.name}, ${AREA_BY_ID[f.areaId]?.name} (${km} km). ` +
            `Need ${r.qty} x ${partLabel(asked)}${asked.id !== part.id ? ` (for ${partLabel(part)})` : ""} by ${fmtTime(r.deadlineAt)}. ` +
            `${line ? `Your list shows "${line.qtyRaw || "?"}" on ${line.shelf}. ` : ""}Reply YES <qty> <price>, NO, or HAVE <part>.`,
        });
      }
    }
    return items.sort((a, b) => b.ping.sentAt - a.ping.sentAt);
  }

  holderStock(holderId: string) {
    const h = this.holder(holderId);
    const now = this.now();
    const lines = this.store.linesForHolder(holderId).map((l) => {
      const f = l.partId ? freshness({ line: l, holder: h, now }) : null;
      const p = l.partId ? PART_BY_ID[l.partId] : undefined;
      return { ...l, partLabel: p ? partLabel(p) : null, freshness: f?.p ?? 0, freshnessLabel: f?.label ?? "unmatched", family: (p?.family ?? null) as Family | null };
    });
    lines.sort((a, b) => a.freshness - b.freshness || a.id.localeCompare(b.id));
    return { holder: this.holderSummary(h), lines };
  }

  recount(holderId: string, lineIds?: string[]) {
    this.holder(holderId);
    const now = this.now();
    const set = lineIds ? new Set(lineIds) : null;
    const changed: StockLine[] = [];
    for (const l of this.store.linesForHolder(holderId)) {
      if (set && !set.has(l.id)) continue;
      if (!l.partId) continue;
      changed.push({ ...l, lastConfirmedAt: now, source: "recount" });
    }
    this.store.saveLines(changed);
    this.stockRev++;
    this.growthCache = null;
    this.bus.emit({ type: "stock", holderId });
    return { confirmed: changed.length };
  }

  patchLine(id: string, patch: { qtyRaw?: string; priceRaw?: string; shelf?: string; partId?: string; confirm?: boolean }) {
    const l = this.store.stock.get(id);
    if (!l) throw new HttpError(404, "No such stock line");
    const next: StockLine = { ...l };
    const errors: { field: string; code: string; message: string }[] = [];
    if (patch.qtyRaw !== undefined) {
      const q = cleanQty(patch.qtyRaw);
      if (q.qty === null) errors.push({ field: "qtyRaw", code: "qty", message: q.note ?? "Quantity not understood" });
      else Object.assign(next, { qtyRaw: patch.qtyRaw, qty: q.qty, qtyApprox: q.approx });
    }
    if (patch.priceRaw !== undefined) {
      const p = cleanPrice(patch.priceRaw);
      if (p.outcome === "needs-look") errors.push({ field: "priceRaw", code: "price", message: p.note ?? "Price not understood" });
      else Object.assign(next, { priceRaw: patch.priceRaw, price: p.price });
    }
    if (patch.shelf !== undefined) next.shelf = patch.shelf;
    if (patch.partId !== undefined) {
      if (!PART_BY_ID[patch.partId]) errors.push({ field: "partId", code: "part", message: "Unknown part" });
      else Object.assign(next, { partId: patch.partId, matchConfidence: 1 });
    }
    if (errors.length) throw new HttpError(422, "Please fix the highlighted fields", errors);
    if (patch.confirm) next.lastConfirmedAt = this.now();
    this.store.saveLine(next);
    this.stockRev++;
    this.bus.emit({ type: "stock", holderId: l.holderId });
    return next;
  }

  importPreview(holderId: string, text: string, mapping?: Partial<ColumnMap>, hasHeader?: boolean) {
    this.holder(holderId);
    const clean = mapping ? (Object.fromEntries(Object.entries(mapping).filter(([, v]) => v !== undefined)) as Partial<ColumnMap>) : undefined;
    return { report: ingest(text, { now: this.now(), mapping: clean, hasHeader }) };
  }

  importCommit(holderId: string, rows: { row: number; partText: string; partId?: string | null; qtyRaw: string; priceRaw: string; shelf: string; condition?: StockLine["condition"]; confirmedAt?: number | null }[]) {
    this.holder(holderId);
    const now = this.now();
    const lines: StockLine[] = [];
    const skipped: { row: number; reason: string }[] = [];
    const base = this.store.nextCounter();
    rows.forEach((row, i) => {
      const cleaned = cleanRow([row.partText, row.qtyRaw, row.priceRaw, row.shelf], { part: 0, qty: 1, price: 2, shelf: 3, date: null, condition: null }, row.row, now);
      const partId = row.partId && PART_BY_ID[row.partId] ? row.partId : cleaned.partId;
      // A row goes in when the part is certain (picked by hand or matched with confidence) and the quantity is countable.
      const picked = !!(row.partId && PART_BY_ID[row.partId]);
      const partOk = picked || (cleaned.outcome !== "rejected" && (cleaned.outcome !== "needs-look" || cleaned.confidence >= 0.85));
      if (!partId || !partOk || cleaned.qty === null) {
        skipped.push({ row: row.row, reason: cleaned.qty === null ? "Quantity needs a count" : [...cleaned.reasons].join("; ") || "Pick the part before import" });
        return;
      }
      lines.push({
        id: `${holderId}-i${base}-${i + 1}`,
        holderId,
        rawText: row.partText,
        partId,
        matchConfidence: row.partId ? 1 : cleaned.confidence,
        qtyRaw: row.qtyRaw,
        qty: cleaned.qty,
        qtyApprox: cleaned.qtyApprox,
        priceRaw: row.priceRaw,
        price: cleaned.price,
        shelf: row.shelf,
        condition: row.condition ?? "new",
        lastConfirmedAt: Math.min(now, row.confirmedAt ?? now),
        lastMovedAt: now,
        source: "csv",
        reservedQty: 0,
        reservedUntil: null,
        reservedFor: null,
      });
    });
    this.store.saveLines(lines);
    this.stockRev++;
    this.growthCache = null;
    this.bus.emit({ type: "stock", holderId });
    return { imported: lines.length, skipped, lines };
  }

  ledger(holderId: string, part: string, qty: string, shelf: string) {
    this.holder(holderId);
    const now = this.now();
    const row = ledgerEntry(part, qty, shelf, now);
    if (!row.partId || row.qty === null || row.outcome === "rejected") return { row, line: null };
    const line: StockLine = {
      id: `${holderId}-l${this.store.nextCounter()}`,
      holderId,
      rawText: part,
      partId: row.partId,
      matchConfidence: row.confidence,
      qtyRaw: qty,
      qty: row.qty,
      qtyApprox: row.qtyApprox,
      priceRaw: "",
      price: null,
      shelf,
      condition: cleanCondition(""),
      lastConfirmedAt: now,
      lastMovedAt: now,
      source: "ledger",
      reservedQty: 0,
      reservedUntil: null,
      reservedFor: null,
    };
    this.store.saveLine(line);
    this.stockRev++;
    this.growthCache = null;
    this.bus.emit({ type: "stock", holderId });
    return { row, line };
  }

  // ------------------------------------------------------------ network desk, insights, growth
  network() {
    const now = this.now();
    const holders = [...this.store.holders.values()];
    const coverage = FAMILIES.map((family) => ({
      family,
      label: FAMILY_LABEL[family],
      byArea: Object.fromEntries(
        AREAS.map((a) => [
          a.id,
          new Set(
            [...this.store.stock.values()]
              .filter((l) => l.partId && PART_BY_ID[l.partId]!.family === family && (l.qty ?? 1) > 0 && this.store.holders.get(l.holderId)?.areaId === a.id)
              .map((l) => l.holderId),
          ).size,
        ]),
      ),
    }));
    const stale = (h: Holder) => {
      const ls = this.store.linesForHolder(h.id).filter((l) => l.partId);
      const old = ls.filter((l) => now - l.lastConfirmedAt > 60 * 24 * 3600_000).length;
      return ls.length ? old / ls.length : 0;
    };
    const pipeline = [1, 2, 3, 4, 5].map((stage) => ({
      stage,
      holders: holders
        .filter((h) => h.onboardStage === stage)
        .sort((a, b) => a.onboardOrder - b.onboardOrder)
        .map((h) => ({ id: h.id, name: h.name, kind: h.kind, areaId: h.areaId, joinedAt: h.joinedAt, lines: this.store.linesForHolder(h.id).length, staleShare: Math.round(stale(h) * 100) / 100, pings: h.stats.pings, style: h.stockStyle })),
    }));
    const prospects = [
      { name: "Gumgaon Agro Extracts", kind: "factory", areaId: "butibori", status: "Visited, list promised", next: "Collect stores list on Thursday" },
      { name: "Jamtha Cold Chain", kind: "factory", areaId: "mihan", status: "Demo done", next: "Train stores in-charge on the inbox" },
      { name: "Sonegaon Belt & Bearing", kind: "dealer", areaId: "wardha", status: "Billing export received", next: "Import and clean 640 lines" },
      { name: "Kamptee Coil Winders", kind: "repair", areaId: "kapsi", status: "First call", next: "Visit with a Hingna reference customer" },
      { name: "Dongargaon Steel Rolling", kind: "factory", areaId: "butibori", status: "Interested", next: "Walk-through of critical spares" },
    ];
    const open = [...this.store.requests.values()]
      .filter((r) => ACTIVE.includes(r.status) || r.status === "searching" || r.status === "unfilled")
      .map((r) => ({ id: r.id, factoryId: r.factoryId, partLabel: partLabel(PART_BY_ID[r.partId!]!), status: r.status, lineDownAt: r.lineDownAt, costPerHour: r.costPerHour, confirmedHolderId: r.confirmed?.holderId ?? null, pickup: r.pickup }));
    return { now, coverage, pipeline, prospects, open, live: this.bus.liveHolders() };
  }

  insights(q: { from?: number; to?: number; areaId?: string | null; family?: Family | null }): Insights {
    const now = this.now();
    return computeInsights(this.store.outcomes, [...this.store.holders.values()], [...this.store.stock.values()], { from: q.from ?? now - 120 * 24 * 3600_000, to: q.to ?? now, areaId: q.areaId ?? null, family: q.family ?? null }, now);
  }

  growth(): GrowthResult {
    const key = `${this.stockRev}|${this.store.outcomes.length}`;
    if (this.growthCache?.key === key) return this.growthCache.value;
    const value = growthCurve([...this.store.holders.values()], [...this.store.stock.values()], this.store.seedDay || this.now(), 90);
    this.growthCache = { key, value };
    return value;
  }

  /** Each module's real output for one request, for the How it works pulse. */
  pulse(id: string) {
    const v = this.view(id);
    const r = v.request;
    const top = v.options.find((o) => o.holderId === r.confirmed?.holderId) ?? v.options[0] ?? null;
    const line = top ? this.store.stock.get(top.stockLineId) : null;
    const factory = this.holder(r.factoryId);
    const ins = this.insights({ areaId: factory.areaId });
    const g = this.growth();
    const reasonCounts: Record<string, number> = {};
    for (const f of v.filtered) reasonCounts[f.reasonCode] = (reasonCounts[f.reasonCode] ?? 0) + 1;
    const q = line ? cleanQty(line.qtyRaw) : null;
    return {
      requestId: r.id,
      now: v.now,
      modules: {
        intake: { factory: factory.name, partText: r.partText, qty: r.qty, lineDownAt: r.lineDownAt, deadlineAt: r.deadlineAt, costPerHour: r.costPerHour, result: "valid" },
        identify: { partId: v.identification.partId, label: partLabel(v.part), confidence: v.identification.confidence, matchedOn: v.identification.matchedOn, equivalents: v.identification.equivalents.slice(0, 6).map((e) => ({ label: partLabel(PART_BY_ID[e.partId]!), fit: e.fit })) },
        ingest: line ? { holder: this.holderName(line.holderId), rawText: line.rawText, matchedTo: line.partId ? partLabel(PART_BY_ID[line.partId]!) : null, confidence: Math.round(line.matchConfidence * 100) / 100, qtyRaw: line.qtyRaw, qtyRead: q?.qty ?? null, note: q?.note ?? null, source: line.source } : null,
        freshness: top ? { holder: top.holderName, p: top.freshness.p, label: top.freshness.label, factors: top.freshness.factors } : null,
        reach: top ? { holder: top.holderName, km: top.reach.km, best: top.mode, modes: top.reach.modes.map((m) => ({ mode: m.mode, minutes: m.minutes, available: m.available, costRs: m.costRs })) } : null,
        outlook: top ? { holder: top.holderName, pInTime: top.outlook.pInTime, expectedMinutes: top.outlook.expectedMinutes, p10: top.outlook.p10, p90: top.outlook.p90, savesRs: top.outlook.savesRs, factors: top.outlook.factors } : null,
        rank: { mode: r.rankMode, options: v.options.length, top: v.options.slice(0, 3).map((o) => ({ holder: o.holderName, part: `${o.brand ? `${o.brand} ` : ""}${o.mpn}`, expectedMinutes: o.outlook.expectedMinutes, pInTime: o.outlook.pInTime })), filtered: reasonCounts },
        outreach: r.outreach ? { waveSize: r.outreach.waveSize, timeoutMin: r.outreach.timeoutMin, waves: r.outreach.waves.map((w) => ({ n: w.n, closed: w.closedReason, pings: r.outreach!.pings.filter((p) => p.wave === w.n).map((p) => ({ holder: this.holderName(p.holderId), status: p.status, by: p.reply?.by ?? null })) })), confirmed: r.confirmed ? this.holderName(r.confirmed.holderId) : null } : null,
        fallback: v.fallback ? { summary: v.fallback.summary, equivalents: v.fallback.equivalents.length, repair: v.fallback.repair.map((x) => `${x.holderName}: ${x.leadHours} h`), outOfArea: `${v.fallback.outOfArea.town}, ${v.fallback.outOfArea.hours} h` } : null,
        tracking: r.pickup ? { mode: r.pickup.mode, arriveAt: r.pickup.arriveAt, gateVerifiedAt: r.pickup.gateVerifiedAt, km: r.pickup.km, status: r.status } : null,
        learning: r.summary ? { changes: r.summary.learning.map((l) => l.text) } : null,
        insights: { area: AREA_BY_ID[factory.areaId]?.name, requests: ins.totals.requests, fillRate: Math.round(ins.totals.fillRate * 100) / 100, medianConfirmMin: ins.totals.medianConfirmMin, rupeesSaved: ins.totals.rupeesSaved },
        growth: { holders: g.points.length, pFilled4h: g.points[g.points.length - 1]?.pFilled4h ?? 0, pilotFive: g.points[4]?.pFilled4h ?? 0 },
        clock: this.store.clock,
      },
    };
  }

  setClock(c: { now: number; playing: boolean; speed: number }) {
    this.store.saveClock(c);
    this.bus.emit({ type: "clock", clock: c });
  }
}

export { NODE_BY_ID, cleanDate };
