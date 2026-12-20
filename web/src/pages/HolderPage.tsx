import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AREA_BY_ID, fmtDuration, fmtMinuteOfDay, fmtInr, fmtTime, parseReply, type HolderStockView, type InboxItem } from "@partping/shared";
import { api, ApiFailure } from "../lib/api.ts";
import { useApp } from "../lib/store.ts";
import { useDocumentTitle, useResource, useSimNow } from "../lib/hooks.ts";
import { agoLabel, kindLabel, modeLabel, pct, statusLabel, styleLabel } from "../lib/format.ts";
import { Empty, ErrorState, Loading, PageHeader, SectionTitle, Stat } from "../components/ui.tsx";
import { PingChip } from "../components/request/PartTag.tsx";

const OPEN = new Set(["sent", "seen"]);

export default function HolderPage() {
  useDocumentTitle("Holder inbox");
  const holderId = useApp((s) => s.holderId);
  const role = useApp((s) => s.role);
  const meta = useApp((s) => s.meta);
  // Opening the inbox makes this browser the live holder (the simulation stops answering for it).
  useEffect(() => {
    if (role !== "holder") useApp.getState().setRole("holder");
  }, [role]);
  const holder = meta?.holders.find((h) => h.id === holderId);
  const inbox = useResource(
    () => api.get<InboxItem[]>(`/api/holders/${holderId}/inbox`),
    [holderId],
    (e) => (e.type === "ping" && e.holderId === holderId) || e.type === "request",
  );
  const stock = useResource(
    () => api.get<HolderStockView>(`/api/holders/${holderId}/stock`),
    [holderId],
    (e) => e.type === "stock" && e.holderId === holderId,
  );
  const now = useSimNow(1000);
  const items = inbox.data ?? [];
  const open = items.filter((i) => OPEN.has(i.ping.status) && i.request.status === "pinging");
  const past = items.filter((i) => !open.includes(i));

  return (
    <>
      <PageHeader kicker={`Holder · ${holder ? kindLabel(holder.kind) : ""}`} title={holder ? holder.name : "Holder inbox"}>
        <HolderPicker />
      </PageHeader>
      {holder ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8 rule-b pb-6">
          <Stat label="Replies to pings" value={pct(holder.replyRate)} sub={`usually within ${Math.round(holder.replyMin)} min`} />
          <Stat label="Stock list accuracy" value={pct(holder.accuracy)} sub={styleLabel(holder.stockStyle)} />
          <Stat label="Reliability" value={pct(holder.reliability)} sub={`${holder.pings} pings so far`} />
          <Stat label="Open" value={`${fmtMinuteOfDay(holder.opensAt)}–${fmtMinuteOfDay(holder.closesAt)}`} sub={`${AREA_BY_ID[holder.areaId]?.short} · ${holder.lines} lines listed`} />
        </div>
      ) : null}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px] items-start">
        <section aria-labelledby="inbox-h" className="grid gap-4 min-w-0">
          <SectionTitle id="inbox-h" right={<span className="text-[13px] text-ink-2">{open.length} waiting for you</span>}>
            Pings
          </SectionTitle>
          {inbox.error && !inbox.data ? <ErrorState error={inbox.error} retry={inbox.reload} /> : null}
          {!inbox.data && !inbox.error ? <Loading label="Loading pings" /> : null}
          {inbox.data && open.length === 0 ? (
            <Empty title="No one needs a part from you right now">
              When a nearby line stops and your list shows the part, the ping lands here. Answer with one tap or a one-line text such as <span className="mono">YES 2 450</span>.
            </Empty>
          ) : null}
          <AnimatePresence initial={false}>
            {open.map((it) => (
              <motion.div key={it.ping.id} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }}>
                <PingCard it={it} now={now} onDone={inbox.reload} />
              </motion.div>
            ))}
          </AnimatePresence>

          {past.length ? (
            <>
              <h3 className="label mt-4">Earlier</h3>
              <ul className="grid gap-2">
                {past.slice(0, 20).map((it) => (
                  <li key={it.ping.id} className="border border-ink bg-paper px-4 py-3 grid gap-1 text-[14px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="pn font-semibold">{it.request.partLabel}</span>
                      <span className="text-ink-2">for {it.request.factoryName}</span>
                      <span className="flex-1" />
                      <PingChip ping={it.ping} />
                    </div>
                    <p className="text-[13px] text-ink-2">
                      Pinged {fmtTime(it.ping.sentAt)}
                      {it.ping.answeredAt ? ` · answered ${fmtTime(it.ping.answeredAt)}` : ""}
                      {it.ping.reply?.text ? ` · "${it.ping.reply.text}"` : ""}
                      {it.ping.status === "cancelled" ? " · filled by another holder" : ""}
                    </p>
                    {it.request.handoverCode ? (
                      <p className="border-l-4 border-ink pl-3 py-1">
                        Yours. {modeLabel(it.request.pickupMode ?? "runner")}: hand over the part when the runner says code <span className="mono font-bold bg-signal px-1">{it.request.handoverCode}</span>. Status: {statusLabel(it.request.status)}.
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </section>

        <aside className="grid gap-6">
          <ShelfPanel stock={stock.data} error={stock.error} now={now} reload={stock.reload} holderId={holderId} />
        </aside>
      </div>
    </>
  );
}

function HolderPicker() {
  const meta = useApp((s) => s.meta);
  const holderId = useApp((s) => s.holderId);
  const setHolderId = useApp((s) => s.setHolderId);
  const groups = useMemo(() => (["dealer", "factory", "repair"] as const).map((k) => ({ k, items: (meta?.holders ?? []).filter((h) => h.kind === k).sort((a, b) => a.name.localeCompare(b.name)) })), [meta]);
  return (
    <label className="grid gap-1">
      <span className="label">You are answering as</span>
      <select className="field min-w-[260px]" value={holderId} onChange={(e) => setHolderId(e.target.value)}>
        {groups.map((g) => (
          <optgroup key={g.k} label={kindLabel(g.k)}>
            {g.items.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

function PingCard({ it, now, onDone }: { it: InboxItem; now: number; onDone: () => void }) {
  const [text, setText] = useState("");
  const [equiv, setEquiv] = useState(false);
  const [equivText, setEquivText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ApiFailure | null>(null);
  const seenSent = useRef(false);
  const parsed = useMemo(() => (text.trim() ? parseReply(text) : null), [text]);
  useEffect(() => {
    if (it.ping.status === "sent" && !seenSent.current) {
      seenSent.current = true;
      api.post(`/api/pings/${it.ping.id}/seen`).catch(() => {});
    }
  }, [it.ping.id, it.ping.status]);
  const send = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
      onDone();
    } catch (e) {
      setErr(e instanceof ApiFailure ? e : new ApiFailure(0, String(e)));
    } finally {
      setBusy(false);
    }
  };
  const r = it.request;
  const line = it.line;
  const qty = Math.min(r.qty, line?.qty ?? r.qty) || r.qty;
  const left = (r.deadlineAt - now) / 60000;
  const lostSoFar = ((now - r.lineDownAt) / 3600000) * r.costPerHour;
  const yes = () => send(() => api.post(`/api/pings/${it.ping.id}/reply`, { answer: "yes", qty, price: line?.price ?? null }));
  const no = () => send(() => api.post(`/api/pings/${it.ping.id}/reply`, { answer: "no" }));
  const eq = () => send(() => api.post(`/api/pings/${it.ping.id}/reply`, { answer: "equivalent", partText: equivText, qty }));
  const sendText = () => send(() => api.post(`/api/pings/${it.ping.id}/text`, { text }));
  const textId = `reply-${it.ping.id}`;
  return (
    <article className="border-2 border-ink bg-paper p-4 sm:p-5" aria-labelledby={`ping-${it.ping.id}`} data-ping={it.ping.id}>
      <div className="grid gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className={r.urgency === "critical" ? "chip chip-alarm" : r.urgency === "high" ? "chip chip-ink" : "chip"}>{r.urgency === "critical" ? "LINE DOWN · URGENT" : r.urgency === "high" ? "LINE DOWN" : "NEEDED TODAY"}</span>
          <PingChip ping={it.ping} />
          <span className="text-[13px] text-ink-2 ml-auto mono">pinged {fmtTime(it.ping.sentAt)}</span>
        </div>
        <h3 id={`ping-${it.ping.id}`} className="text-[20px] font-bold leading-tight">
          <span className="pn">{r.partLabel}</span> × <span className="mono">{r.qty}</span>
        </h3>
        <p className="text-[14px]">
          {r.partName}. For <span className="font-semibold">{r.factoryName}</span>, {r.factoryArea} ({r.km} km). Needed by <span className="mono">{fmtTime(r.deadlineAt)}</span>
          {left > 0 ? <span className="text-ink-2"> ({fmtDuration(left)} left)</span> : null}. Their line has been down {fmtDuration((now - r.lineDownAt) / 60000)}: <span className="mono text-alarm font-semibold">{fmtInr(Math.round(lostSoFar))}</span> lost.
        </p>
        {line ? (
          <p className="text-[13px] border border-rule bg-paper-2 px-3 py-2">
            Your list: <span className="mono">"{line.rawText}"</span> · qty <span className="mono">{line.qtyRaw || "?"}</span> · {line.shelf || "no shelf"} · confirmed {agoLabel(line.lastConfirmedAt, now)}
            {line.price !== null ? (
              <>
                {" "}
                · <span className="mono">{fmtInr(line.price)}</span>
              </>
            ) : null}
          </p>
        ) : null}

        <div className="grid sm:grid-cols-3 gap-2">
          <button className="btn btn-primary !min-h-[52px] !text-[16px]" disabled={busy} onClick={yes}>
            Have it{qty > 1 ? ` (${qty})` : ""}
          </button>
          <button className="btn !min-h-[52px]" disabled={busy} aria-expanded={equiv} onClick={() => setEquiv((e) => !e)}>
            Have an equivalent
          </button>
          <button className="btn !min-h-[52px]" disabled={busy} onClick={no}>
            Don't have it
          </button>
        </div>
        {equiv ? (
          <div className="flex gap-2 flex-wrap items-end">
            <label className="grid gap-1 flex-1 min-w-[200px]">
              <span className="label">Which part do you have?</span>
              <input className="field pn" value={equivText} placeholder="e.g. 6205 ZZ" onChange={(e) => setEquivText(e.target.value)} />
            </label>
            <button className="btn btn-ink" disabled={busy || !equivText.trim()} onClick={eq}>
              Offer it
            </button>
          </div>
        ) : null}

        <div className="grid gap-1">
          <label htmlFor={textId} className="label">
            Or reply in one line
          </label>
          <div className="flex gap-2">
            <input
              id={textId}
              className="field mono"
              value={text}
              placeholder="YES 2 450 · NO · HAVE 6205 ZZ"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && parsed && parsed.answer !== "unknown") sendText();
              }}
              aria-describedby={`${textId}-parse`}
              aria-invalid={parsed?.answer === "unknown" ? "true" : undefined}
            />
            <button className="btn btn-ink shrink-0" disabled={busy || !parsed || parsed.answer === "unknown"} onClick={sendText}>
              Send
            </button>
          </div>
          <p id={`${textId}-parse`} className="text-[13px] min-h-[20px]" aria-live="polite">
            {parsed ? (
              parsed.answer === "unknown" ? (
                <span className="text-ink-2">{parsed.note}</span>
              ) : (
                <span>
                  Reads as <span className="chip chip-ink">{parsed.answer.toUpperCase()}</span>
                  {parsed.qty !== null ? (
                    <>
                      {" "}
                      quantity <span className="mono font-semibold">{parsed.qty}</span>
                    </>
                  ) : null}
                  {parsed.price !== null ? (
                    <>
                      {" "}
                      at <span className="mono font-semibold">{fmtInr(parsed.price)}</span>
                    </>
                  ) : null}
                  {parsed.partText ? (
                    <>
                      {" "}
                      part <span className="pn font-semibold">{parsed.partText}</span>
                    </>
                  ) : null}
                </span>
              )
            ) : null}
          </p>
        </div>
        {err ? (
          <p role="alert" className="text-[14px] border-l-4 border-alarm pl-3">
            {err.message}
          </p>
        ) : null}
        <details className="text-[13px]">
          <summary className="cursor-pointer text-ink-2 min-h-[32px] flex items-center">Message preview (shown in the app only, not sent by SMS or WhatsApp)</summary>
          <p className="mono border border-dashed border-ink px-3 py-2 mt-1 whitespace-pre-wrap">{it.preview}</p>
        </details>
      </div>
    </article>
  );
}

function ShelfPanel({ stock, error, now, reload, holderId }: { stock: HolderStockView | null; error: ApiFailure | null; now: number; reload: () => void; holderId: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  if (error && !stock) return <ErrorState error={error} retry={reload} />;
  if (!stock) return <Loading label="Loading your shelf" />;
  const lines = [...stock.lines].filter((l) => l.partId).sort((a, b) => a.freshness - b.freshness);
  const stale = lines.filter((l) => l.freshness < 0.5).length;
  const confirm = async (lineId: string) => {
    setBusy(lineId);
    try {
      await api.patch(`/api/stock/lines/${lineId}`, { confirm: true });
      reload();
    } finally {
      setBusy(null);
    }
  };
  const recountAll = async () => {
    setBusy("all");
    try {
      const r = await api.post<{ confirmed: number }>(`/api/stock/recount`, { holderId });
      setDone(`Marked ${r.confirmed} lines as counted today.`);
      reload();
    } finally {
      setBusy(null);
    }
  };
  return (
    <section aria-labelledby="shelf-h" className="border border-ink bg-paper">
      <div className="px-4 py-3 border-b border-ink">
        <h2 id="shelf-h" className="font-bold text-[16px]">
          Your shelf
        </h2>
        <p className="text-[13px] text-ink-2">
          {lines.length} parts listed · <span className="mono text-ink">{stale}</span> doubtful. Confirming keeps you near the top when a line stops nearby.
        </p>
      </div>
      <ul className="max-h-[520px] overflow-y-auto scroll-thin" data-lenis-prevent>
        {lines.slice(0, 40).map((l) => (
          <li key={l.id} className="px-4 py-2 border-b border-rule grid grid-cols-[1fr_auto] gap-x-3 items-center text-[13px]">
            <span className="min-w-0">
              <span className="pn font-semibold block truncate">{l.partLabel}</span>
              <span className="text-ink-2">
                qty <span className="mono">{l.qtyRaw || "?"}</span> · {agoLabel(l.lastConfirmedAt, now)} · <span className="mono">{pct(l.freshness)}</span>
              </span>
            </span>
            <button className="btn btn-sm" disabled={busy !== null} onClick={() => confirm(l.id)} aria-label={`Confirm ${l.partLabel} is on the shelf`}>
              {busy === l.id ? "..." : "Still here"}
            </button>
          </li>
        ))}
      </ul>
      <div className="p-4 grid gap-2">
        <button className="btn btn-ink" disabled={busy !== null} onClick={recountAll}>
          {busy === "all" ? "Saving..." : "I counted the shelf today"}
        </button>
        {done ? (
          <p className="text-[13px]" role="status">
            {done}
          </p>
        ) : null}
      </div>
    </section>
  );
}
