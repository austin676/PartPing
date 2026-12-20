// Module 8: outreach. Pings the best holders in parallel waves (wave size grows with urgency), with a reply
// timeout per wave. Starts the next wave on decline or timeout, reserves stock for 2 hours on a "yes", and
// cancels the other pings once one is confirmed. Also parses one-line text replies.
// Pure: every function takes state + time and returns new state + log events.
import { PART_BY_ID, partLabel } from "../data/catalogue.ts";
import type { OutreachState, Ping, QueueEntry, SearchOption, Wave } from "../types.ts";
import { rngFor } from "../util/rng.ts";
import { HOUR, MIN } from "../util/time.ts";
import { fitBetween, identify } from "./identify.ts";
import { urgencyOf } from "./urgency.ts";

export const RESERVE_MS = 2 * HOUR;

export interface OutreachEvent {
  kind: string;
  text: string;
  holderId?: string;
  pingId?: string;
}

export interface Step {
  state: OutreachState;
  events: OutreachEvent[];
}

export function queueFromOptions(options: SearchOption[]): QueueEntry[] {
  return options.map((o) => ({
    holderId: o.holderId,
    stockLineId: o.stockLineId,
    partId: o.partId,
    fit: o.fit,
    rank: o.rank,
    onShelfP: o.freshness.p,
    replyRate: o.replyRate,
    replyMedianMin: o.replyMinutes,
    replySigma: 0.5,
  }));
}

/** Pre-draw the simulated holder's behaviour for a ping, seeded from the ping id. */
export function drawSim(pingId: string, e: QueueEntry, sentAt: number): Ping["sim"] {
  const r = rngFor("sim-reply", pingId);
  const replies = r.chance(e.replyRate);
  const has = r.chance(e.onShelfP);
  const delayMin = Math.max(0.6, Math.min(90, r.lognormal(e.replyMedianMin, e.replySigma)));
  const seenMin = Math.max(0.2, Math.min(delayMin * 0.5, r.range(0.3, 3)));
  return {
    seenAt: sentAt + seenMin * MIN,
    replyAt: replies ? sentAt + delayMin * MIN : null,
    decision: replies ? (has ? "yes" : "no") : "silent",
  };
}

export function startOutreach(
  req: { id: string; costPerHour: number; deadlineAt: number },
  queue: QueueEntry[],
  now: number,
): Step {
  const u = urgencyOf(req, now);
  const state: OutreachState = {
    waveSize: u.waveSize,
    timeoutMin: u.timeoutMin,
    waves: [],
    pings: [],
    queue,
    cursor: 0,
    confirmedPingId: null,
    exhausted: false,
  };
  const events: OutreachEvent[] = [{ kind: "outreach", text: `Outreach started: ${u.level} urgency (${u.reason}), waves of ${u.waveSize}, ${u.timeoutMin} min reply window` }];
  return startNextWave(state, req.id, now, events);
}

function startNextWave(s: OutreachState, requestId: string, now: number, events: OutreachEvent[]): Step {
  const pinged = new Set(s.pings.map((p) => p.holderId));
  const picks: QueueEntry[] = [];
  let cursor = s.cursor;
  while (picks.length < s.waveSize && cursor < s.queue.length) {
    const e = s.queue[cursor++]!;
    if (pinged.has(e.holderId) || picks.some((p) => p.holderId === e.holderId)) continue;
    picks.push(e);
  }
  if (picks.length === 0) {
    return { state: { ...s, cursor, exhausted: true }, events: [...events, { kind: "exhausted", text: "No more holders to ping: showing fallback options" }] };
  }
  const n = s.waves.length + 1;
  const pings: Ping[] = picks.map((e, i) => {
    const id = `${requestId}-w${n}-${i + 1}`;
    return {
      id,
      requestId,
      holderId: e.holderId,
      stockLineId: e.stockLineId,
      partId: e.partId,
      fit: e.fit,
      wave: n,
      rankAtSend: e.rank,
      sentAt: now,
      seenAt: null,
      answeredAt: null,
      status: "sent",
      reply: null,
      sim: drawSim(id, e, now),
    };
  });
  const wave: Wave = { n, startedAt: now, timeoutAt: now + s.timeoutMin * MIN, pingIds: pings.map((p) => p.id), closedAt: null, closedReason: null };
  return {
    state: { ...s, cursor, waves: [...s.waves, wave], pings: [...s.pings, ...pings] },
    events: [...events, { kind: "wave", text: `Wave ${n}: pinged ${pings.length} holder${pings.length > 1 ? "s" : ""}` }],
  };
}

export interface ReplyInput {
  answer: "yes" | "no" | "equivalent";
  qty?: number | null;
  price?: number | null;
  partText?: string | null;
  partId?: string | null;
  text?: string | null;
  by: "holder" | "sim";
}

export function markSeen(s: OutreachState, pingId: string, now: number): OutreachState {
  return {
    ...s,
    pings: s.pings.map((p) => (p.id === pingId && p.status === "sent" ? { ...p, status: "seen", seenAt: now } : p)),
  };
}

/** Apply a holder's answer. A "yes" (or an acceptable equivalent) confirms and cancels the rest. */
export function applyReply(s: OutreachState, pingId: string, reply: ReplyInput, wantedPartId: string, qtyNeeded: number, now: number): Step {
  const ping = s.pings.find((p) => p.id === pingId);
  if (!ping) return { state: s, events: [] };
  if (!["sent", "seen", "queued"].includes(ping.status)) {
    return { state: s, events: [{ kind: "late-reply", text: `Late answer from a closed ping (${ping.status}) ignored`, holderId: ping.holderId, pingId }] };
  }
  const events: OutreachEvent[] = [];
  let status: Ping["status"] = reply.answer === "yes" ? "yes" : reply.answer === "equivalent" ? "equivalent" : "no";
  let partId = reply.partId ?? (reply.answer === "equivalent" && reply.partText ? identify(reply.partText).partId : null);
  if (status === "equivalent") {
    const f = partId ? fitBetween(wantedPartId, partId) : { fit: "no" as const };
    if (f.fit === "no") {
      status = "no";
      events.push({ kind: "reply", text: `Offered ${reply.partText ?? "another part"}: does not fit, counted as no`, holderId: ping.holderId, pingId });
    }
  }
  if (status === "yes" && reply.qty != null && reply.qty < qtyNeeded) {
    status = "no";
    events.push({ kind: "reply", text: `Has only ${reply.qty}, need ${qtyNeeded}: counted as no`, holderId: ping.holderId, pingId });
  }
  const updated: Ping = {
    ...ping,
    status,
    seenAt: ping.seenAt ?? now,
    answeredAt: now,
    reply: { qty: reply.qty ?? null, price: reply.price ?? null, partText: reply.partText ?? null, partId: partId ?? null, text: reply.text ?? null, by: reply.by },
  };
  let pings = s.pings.map((p) => (p.id === pingId ? updated : p));
  let state: OutreachState = { ...s, pings };
  if (status === "yes" || status === "equivalent") {
    const label = PART_BY_ID[partId ?? ping.partId];
    events.push({
      kind: "confirmed",
      text: `${status === "yes" ? "Confirmed" : "Equivalent confirmed"}: ${label ? partLabel(label) : "part"}${reply.qty != null ? `, qty ${reply.qty}` : ""}${reply.price != null ? ` at Rs ${reply.price}` : ""}. Reserved for 2 h.`,
      holderId: ping.holderId,
      pingId,
    });
    pings = pings.map((p) => (["sent", "seen", "queued"].includes(p.status) ? { ...p, status: "cancelled" } : p));
    const waves = state.waves.map((w) => (w.closedAt ? w : { ...w, closedAt: now, closedReason: "confirmed" }));
    const cancelled = pings.filter((p) => p.status === "cancelled" && s.pings.find((q) => q.id === p.id)?.status !== "cancelled").length;
    if (cancelled) events.push({ kind: "cancel", text: `Cancelled ${cancelled} other ping${cancelled > 1 ? "s" : ""}` });
    state = { ...state, pings, waves, confirmedPingId: pingId };
    return { state, events };
  }
  events.push({ kind: "declined", text: `Declined${reply.text ? `: "${reply.text}"` : ""}`, holderId: ping.holderId, pingId });
  return { state, events };
}

/** Advance time: timeouts and declined waves start the next wave. */
export function tickOutreach(s: OutreachState, requestId: string, now: number): Step {
  if (s.confirmedPingId || s.exhausted) return { state: s, events: [] };
  const open = s.waves.find((w) => !w.closedAt);
  if (!open) return { state: s, events: [] };
  const wavePings = s.pings.filter((p) => open.pingIds.includes(p.id));
  const pending = wavePings.filter((p) => p.status === "sent" || p.status === "seen");
  const events: OutreachEvent[] = [];
  if (pending.length === 0) {
    const waves = s.waves.map((w) => (w.n === open.n ? { ...w, closedAt: now, closedReason: "all declined" } : w));
    events.push({ kind: "wave-closed", text: `Wave ${open.n}: everyone said no; starting the next wave` });
    return startNextWave({ ...s, waves }, requestId, now, events);
  }
  if (now >= open.timeoutAt) {
    const pings = s.pings.map((p) => (open.pingIds.includes(p.id) && (p.status === "sent" || p.status === "seen") ? { ...p, status: "no-reply" as const } : p));
    const waves = s.waves.map((w) => (w.n === open.n ? { ...w, closedAt: now, closedReason: "timeout" } : w));
    events.push({ kind: "wave-timeout", text: `Wave ${open.n}: ${pending.length} no reply after ${s.timeoutMin} min; starting the next wave` });
    return startNextWave({ ...s, pings, waves }, requestId, now, events);
  }
  return { state: s, events };
}

// ------------------------------------------------------------ text replies
export interface ParsedReply {
  answer: "yes" | "no" | "equivalent" | "unknown";
  qty: number | null;
  price: number | null;
  partText: string | null;
  partId: string | null;
  note: string;
}

/** Parse one-line replies such as "YES 2 450", "no", "have 6205 ZZ", "haan 1 @ 520", "Y 3 rs 400". */
export function parseReply(text: string): ParsedReply {
  const raw = text.trim();
  const s = raw.toLowerCase().replace(/\s+/g, " ");
  const none: ParsedReply = { answer: "unknown", qty: null, price: null, partText: null, partId: null, note: "Could not read the reply. Try YES <qty> <price>, NO, or HAVE <part>." };
  if (!s) return none;
  if (/^(n|no|nahi|nahin|nai|nope|na|not available|sorry|nil|out of stock|khatam)\b[.!]?/.test(s) && !/^no\.?\s*\d/.test(s)) {
    return { answer: "no", qty: null, price: null, partText: null, partId: null, note: "Read as: don't have it" };
  }
  const yes = /^(y|yes|yep|ha+n?|haa+|haan|ok|okay|available|avl|have it|hai|ji|ready)\b[,.!]?\s*(.*)$/.exec(s);
  if (yes) {
    const rest = yes[2] ?? "";
    // price markers first
    let price: number | null = null;
    let qty: number | null = null;
    let r = rest;
    const pm = /(?:@|rs\.?|inr|₹|price|rate)\s*:?\s*(\d[\d,]*)/.exec(r) ?? /(\d[\d,]*)\s*(?:\/-|rupees)/.exec(r);
    if (pm) {
      price = Number(pm[1]!.replace(/,/g, ""));
      r = r.replace(pm[0], " ");
    }
    const qm = /(\d+)\s*(?:nos?|pcs?|qty|units?)\b|(?:qty|nos?)\s*:?\s*(\d+)/.exec(r);
    if (qm) {
      qty = Number(qm[1] ?? qm[2]);
      r = r.replace(qm[0], " ");
    }
    const nums = [...r.matchAll(/\d[\d,]*/g)].map((m) => Number(m[0].replace(/,/g, "")));
    if (qty === null && price === null && nums.length >= 2) {
      qty = nums[0]!;
      price = nums[1]!;
    } else if (qty === null && nums.length >= 1) {
      if (price === null && nums[0]! >= 50) price = nums[0]!;
      else qty = nums[0]!;
      if (price === null && nums[1] !== undefined) price = nums[1]!;
    } else if (price === null && nums.length >= 1) price = nums[0]!;
    const parts = [qty !== null ? `quantity ${qty}` : null, price !== null ? `Rs ${price}` : null].filter(Boolean);
    return { answer: "yes", qty, price, partText: null, partId: null, note: `Read as: have it${parts.length ? `, ${parts.join(" at ")}` : ""}` };
  }
  const eq = /^(?:have|got|hai|available|avl|only|alternative|alt|instead|can give)\s*:?\s*(.+)$/.exec(s);
  if (eq) {
    let rest = eq[1]!;
    let price: number | null = null;
    let qty: number | null = null;
    const pm = /(?:@|rs\.?|₹)\s*(\d[\d,]*)/.exec(rest);
    if (pm) {
      price = Number(pm[1]!.replace(/,/g, ""));
      rest = rest.replace(pm[0], " ");
    }
    const qm = /(\d+)\s*(?:nos?|pcs?)\b|\bqty\s*(\d+)/.exec(rest);
    if (qm) {
      qty = Number(qm[1] ?? qm[2]);
      rest = rest.replace(qm[0], " ");
    }
    const partText = rest.trim().toUpperCase();
    const id = identify(partText);
    return {
      answer: "equivalent",
      qty,
      price,
      partText,
      partId: id.partId,
      note: id.partId ? `Read as: has ${partLabel(PART_BY_ID[id.partId]!)} instead` : `Read as: has "${partText}" instead (part not recognised)`,
    };
  }
  return none;
}
