import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  AREA_BY_ID,
  PART_BY_ID,
  fmtDuration,
  fmtInr,
  fmtTime,
  istHour,
  partLabel,
  type FilteredOption,
  type Ping,
  type PickupMode,
  type RankMode,
  type RequestView,
  type SearchOption,
} from "@partping/shared";
import { api, ApiFailure } from "../lib/api.ts";
import { useDocumentTitle, useReducedMotion, useResource, useSimNow } from "../lib/hooks.ts";
import { NO_HOLDERS, useApp } from "../lib/store.ts";
import { kindLabel, modeLabel, pct, rankLabel, statusLabel } from "../lib/format.ts";
import { Empty, ErrorState, Loading, SectionTitle, Segmented } from "../components/ui.tsx";
import { MapView } from "../components/map/MapView.tsx";
import { routePoints } from "../components/map/model.ts";
import { DowntimeMeter } from "../components/request/DowntimeMeter.tsx";
import { FitStamp, PartTag, PingChip } from "../components/request/PartTag.tsx";
import { ExplainDrawer } from "../components/request/Explain.tsx";

const RANK_OPTIONS: { value: RankMode; label: string; title: string }[] = [
  { value: "fastest", label: "Fastest restart", title: "Lowest expected minutes until the line runs" },
  { value: "certain", label: "Most certain", title: "Highest chance of restarting before the deadline" },
  { value: "cost", label: "Lowest total cost", title: "Downtime loss plus part and transport cost" },
  { value: "exact", label: "Exact part only", title: "Hide equivalents that fit with a caveat" },
];

const REASON_LABEL: Record<FilteredOption["reasonCode"], string> = {
  closed: "Closed now",
  "misses-deadline": "Misses the deadline",
  "low-confidence": "Probably not on the shelf",
  "no-fit": "Does not fit",
  "short-qty": "Not enough quantity",
  reserved: "Reserved for another request",
  "not-exact": "Not the exact part",
  "already-declined": "Already said no",
};

export function StatusBand({ v }: { v: RequestView }) {
  const r = v.request;
  const down = r.restartedAt === null;
  const machine = v.factory.machines.find((m) => m.id === r.machineId);
  return (
    <div className={down ? "hazard border-y border-ink" : "bg-ink"} role="status">
      <div className="px-4 py-2 flex flex-wrap items-center gap-2">
        <span className={`mono font-bold text-[13px] px-2 py-1 ${down ? "bg-alarm text-white" : "bg-signal text-ink"}`}>{down ? "LINE DOWN" : "LINE RUNNING"}</span>
        <span className="bg-paper text-ink px-2 py-1 text-[13px] font-semibold border border-ink">
          {v.factory.name}
          {machine ? ` · ${machine.name}` : ""} · {AREA_BY_ID[v.factory.areaId]?.short}
        </span>
        <span className="bg-paper text-ink px-2 py-1 text-[13px] border border-ink">
          <span className="pn font-semibold">{partLabel(v.part)}</span> × <span className="mono">{r.qty}</span>
        </span>
        <span className="bg-paper text-ink px-2 py-1 text-[13px] border border-ink">{statusLabel(r.status)}</span>
      </div>
    </div>
  );
}

function useRing(target: number, key: string) {
  const reduced = useReducedMotion();
  const [m, setM] = useState(reduced ? target : 0);
  const started = useRef<string | null>(null);
  useEffect(() => {
    if (reduced) {
      setM(target);
      return;
    }
    if (started.current === key) {
      setM(target);
      return;
    }
    started.current = key;
    let raf = 0;
    const t0 = performance.now();
    const dur = 4200;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / dur);
      const e = 1 - Math.pow(1 - k, 3);
      setM(Math.max(1, target * e));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, key, reduced]);
  return m;
}

const reachMinutes = (o: SearchOption) => o.reach.modes.find((m) => m.mode === o.mode)?.minutes ?? o.outlook.p50;

export default function SearchPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const holders = useApp((s) => s.meta?.holders ?? NO_HOLDERS);
  const res = useResource(
    () => api.get<RequestView>(`/api/requests/${id}`),
    [id],
    (e) => (e.type === "request" && e.id === id) || (e.type === "ping" && e.requestId === id) || e.type === "stock",
  );
  const v = res.data;
  useDocumentTitle(v ? `${partLabel(v.part)} for ${v.factory.name}` : "Request");
  useEffect(() => {
    if (id) useApp.getState().setLastRequestId(id);
  }, [id]);
  const now = useSimNow(1000);

  const [explain, setExplain] = useState<SearchOption | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [compare, setCompare] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<ApiFailure | null>(null);
  const [showFiltered, setShowFiltered] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const options = v?.options ?? [];
  const pingByHolder = useMemo(() => {
    const m = new Map<string, Ping>();
    for (const p of v?.request.outreach?.pings ?? []) m.set(p.holderId, p);
    return m;
  }, [v]);
  const ringTarget = Math.min(60, Math.max(20, ...options.slice(0, 3).map(reachMinutes)) + 3);
  const ring = useRing(ringTarget, id);
  const lit = useMemo(() => new Set(options.filter((o) => reachMinutes(o) <= ring).map((o) => o.holderId)), [options, ring]);
  const highlight = useMemo(() => new Set(options.map((o) => o.holderId)), [options]);
  const labels = useMemo(
    () =>
      options.slice(0, 3).map((o, i) => ({
        id: o.holderId,
        text: `#${o.rank} ${o.brand ? `${o.brand} ` : ""}${o.mpn}`,
        sub: `${fmtDuration(o.outlook.expectedMinutes)} · ${pct(o.outlook.pInTime)}`,
        strong: i === 0,
      })),
    [options],
  );
  const selOpt = options.find((o) => o.holderId === selected) ?? null;
  const origin = useMemo(
    () => (v ? { id: v.factory.id, name: v.factory.name, x: v.factory.x, y: v.factory.y, nodeId: v.factory.nodeId, lastMileKm: v.factory.lastMileKm, down: v.request.restartedAt === null } : null),
    [v],
  );
  const route = useMemo(() => {
    if (!v || !selOpt) return null;
    const h = v.holders[selOpt.holderId] ?? holders.find((x) => x.id === selOpt.holderId);
    if (!h) return null;
    return routePoints([...selOpt.reach.route].reverse(), { x: v.factory.x, y: v.factory.y }, { x: h.x, y: h.y });
  }, [v, selOpt, holders]);

  if (res.error && !v) return <ErrorState error={res.error} retry={res.reload} />;
  if (!v) return <Loading label="Ranking options" lines={6} />;

  const r = v.request;
  const act = async (key: string, fn: () => Promise<RequestView>) => {
    setBusy(key);
    setErr(null);
    try {
      res.setData(await fn());
    } catch (e) {
      setErr(e instanceof ApiFailure ? e : new ApiFailure(0, String(e)));
    } finally {
      setBusy(null);
    }
  };
  const setRank = (mode: RankMode) => act("rank", () => api.post<RequestView>(`/api/requests/${id}/rank`, { mode }));
  const ping = () => act("ping", () => api.post<RequestView>(`/api/requests/${id}/outreach`));
  const pickup = async (mode: PickupMode) => {
    setBusy("pickup");
    setErr(null);
    try {
      await api.post<RequestView>(`/api/requests/${id}/pickup`, { mode });
      navigate(`/track/${id}`);
    } catch (e) {
      setErr(e instanceof ApiFailure ? e : new ApiFailure(0, String(e)));
      setBusy(null);
    }
  };
  const toggleCompare = (oid: string) => setCompare((c) => (c.includes(oid) ? c.filter((x) => x !== oid) : [...c.slice(-1), oid]));
  const compared = compare.map((cid) => options.find((o) => o.id === cid)).filter(Boolean) as SearchOption[];
  const out = r.outreach;
  const confirmedOpt = r.confirmed ? options.find((o) => o.holderId === r.confirmed!.holderId) : null;
  const confirmedHolder = r.confirmed ? v.holders[r.confirmed.holderId] ?? holders.find((h) => h.id === r.confirmed!.holderId) : null;
  const best = options[0];
  const hour = istHour(now || v.now);
  const tracked = r.status === "dispatched" || r.status === "at-gate" || r.status === "fitting" || r.status === "running";
  const waveSize = out?.waveSize ?? (r.deadlineAt - now < 120 * 60000 ? 4 : 3);

  return (
    <div className="grid gap-6">
      <div className="-mx-4 sm:-mx-6 -mt-6 sm:-mt-8">
        <StatusBand v={v} />
      </div>

      <section className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)] items-start rule-b pb-6">
        <DowntimeMeter lineDownAt={r.lineDownAt} costPerHour={r.costPerHour} deadlineAt={r.deadlineAt} restartedAt={r.restartedAt} />
        <div className="grid gap-1 text-[14px]">
          <p>
            <span className="text-ink-2">Asked for </span>
            <span className="mono">"{r.partText}"</span>
            <span className="text-ink-2"> → </span>
            <span className="pn font-semibold">{partLabel(v.part)}</span>
            <span className="text-ink-2"> ({pct(v.identification.confidence)} match)</span>
          </p>
          <p className="text-ink-2">{v.part.name}</p>
          <p>
            <span className="mono font-semibold">{v.identification.equivalents.filter((e) => e.fit === "exact").length}</span> exact equivalents,{" "}
            <span className="mono font-semibold">{v.identification.equivalents.filter((e) => e.fit === "caveat").length}</span> that fit with a caveat. Usual wait in {AREA_BY_ID[v.factory.areaId]?.short}:{" "}
            <span className="mono font-semibold whitespace-nowrap">{fmtDuration(v.usualWaitMinutes)}</span>
          </p>
          {tracked ? (
            <Link to={`/track/${id}`} className="btn btn-primary mt-2 justify-self-start">
              Track the part to the gate
            </Link>
          ) : null}
        </div>
      </section>

      <MapView
        holders={holders}
        origin={origin}
        hour={hour}
        ringMinutes={ring}
        lit={lit}
        highlight={highlight}
        labels={labels}
        route={route}
        selectedId={selected}
        onSelect={(hid) => {
          setSelected(hid);
          document.querySelector(`[data-option="${hid}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
        }}
        height={440}
        ariaLabel={`Map of holders around ${v.factory.name}; travel-time ring at ${Math.round(ring)} minutes; ${lit.size} holders with the part inside it`}
      />
      <p className="text-[13px] text-ink-2 -mt-4" aria-live="polite">
        Ring: places a bike can reach in <span className="mono text-ink">{Math.round(ring)} min</span> at {String(Math.floor(hour)).padStart(2, "0")}:00 traffic. <span className="mono text-ink">{lit.size}</span> of {options.length} holders with the part are inside it.
      </p>

      {err ? (
        <div role="alert" className="border border-ink px-4 py-3">
          <strong>{err.unreachable ? "Server not reachable." : "That did not work."}</strong> {err.message}
        </div>
      ) : null}

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_400px] items-start">
        <section aria-labelledby="options-h" className="grid gap-4 min-w-0">
          <SectionTitle id="options-h" right={<span className="text-[13px] text-ink-2">{options.length} options · ranked by {rankLabel(r.rankMode).toLowerCase()}</span>}>
            Options
          </SectionTitle>
          <div className="flex flex-wrap items-center gap-3">
            <Segmented label="Rank options by" value={r.rankMode} options={RANK_OPTIONS} onChange={setRank} />
            {busy === "rank" ? <span className="text-[13px] text-ink-2">Re-ranking...</span> : null}
          </div>

          <AnimatePresence>
            {compared.length === 2 ? (
              <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="border border-ink bg-paper overflow-x-auto">
                <CompareTable a={compared[0]!} b={compared[1]!} onClose={() => setCompare([])} />
              </motion.div>
            ) : compared.length === 1 ? (
              <p className="text-[13px] text-ink-2">Tick one more option to compare side by side.</p>
            ) : null}
          </AnimatePresence>

          {options.length === 0 ? (
            <Empty title="No holder nearby can get this part to you in time">
              Nothing in the network passes the checks for this part right now. See why under "Filtered out" and use the fallback options.
            </Empty>
          ) : (
            <ol className="grid gap-4">
              {(showAll ? options : options.slice(0, 8)).map((o, i) => (
                <motion.li key={o.id} layout="position" transition={{ type: "spring", stiffness: 380, damping: 38 }}>
                  <PartTag
                    o={o}
                    now={now}
                    ping={pingByHolder.get(o.holderId)}
                    best={i === 0}
                    selected={selected === o.holderId}
                    comparing={compare.includes(o.id)}
                    onExplain={() => setExplain(o)}
                    onSelect={() => setSelected(o.holderId)}
                    onCompare={() => toggleCompare(o.id)}
                  />
                </motion.li>
              ))}
            </ol>
          )}
          {options.length > 8 ? (
            <button className="btn justify-self-start" aria-expanded={showAll} onClick={() => setShowAll((s) => !s)}>
              {showAll ? "Show the top 8 only" : `Show all ${options.length} options`}
            </button>
          ) : null}

          <section aria-labelledby="filtered-h" className="border border-ink bg-paper">
            <h3 id="filtered-h">
              <button className="w-full text-left px-4 py-3 flex items-center gap-2 font-semibold min-h-[44px]" aria-expanded={showFiltered} onClick={() => setShowFiltered((s) => !s)}>
                <span className="mono" aria-hidden="true">
                  {showFiltered ? "−" : "+"}
                </span>
                Filtered out <span className="mono text-ink-2 font-normal">({v.filtered.length})</span>
                <span className="text-[13px] text-ink-2 font-normal ml-auto hidden sm:inline">Every holder we skipped, and why</span>
              </button>
            </h3>
            {showFiltered ? (
              <ul className="border-t border-ink">
                {v.filtered.map((f) => (
                  <li key={f.id} className="px-4 py-2 border-b border-rule last:border-b-0 grid sm:grid-cols-[200px_1fr] gap-x-4 text-[13px]">
                    <span>
                      <span className="chip chip-muted">{REASON_LABEL[f.reasonCode]}</span>
                    </span>
                    <span>
                      <span className="font-semibold">{f.holderName}</span> <span className="text-ink-2">· {kindLabel(f.holderKind)} ·</span> <span className="pn">{f.mpn}</span>
                      <span className="block text-ink-2">{f.reason}</span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        </section>

        <aside className="grid gap-6 min-w-0" aria-label="Outreach">
          <section aria-labelledby="outreach-h" className="border border-ink bg-paper">
            <div className="px-4 py-3 border-b border-ink flex items-center justify-between gap-2">
              <h2 id="outreach-h" className="font-bold text-[16px]">
                Outreach
              </h2>
              <span className="text-[12px] text-ink-2">Messages are in-app previews</span>
            </div>
            <div className="p-4 grid gap-4">
              {r.status === "searching" ? (
                <>
                  <p className="text-[14px]">
                    Ping the top <span className="mono font-semibold">{Math.min(waveSize, options.length)}</span> holders at once. If nobody confirms within the timeout, the next wave goes out automatically. A yes reserves the stock for 2 hours.
                  </p>
                  <button className="btn btn-primary !min-h-[48px]" disabled={!options.length || busy === "ping"} onClick={ping}>
                    {busy === "ping" ? "Pinging..." : `Ping best ${Math.min(waveSize, options.length)} holders`}
                  </button>
                  {best ? (
                    <p className="text-[13px] text-ink-2">
                      Best now: {best.holderName}, {fmtDuration(best.outlook.expectedMinutes)} to restart, saves about {fmtInr(Math.round(best.outlook.savesRs / 100) * 100)} against the usual wait.
                    </p>
                  ) : null}
                </>
              ) : null}

              {out ? <Waves v={v} now={now} /> : null}

              {r.status === "confirmed" && r.confirmed ? (
                <div className="border-2 border-ink p-3 grid gap-3" role="status">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="chip chip-signal">CONFIRMED</span>
                    <FitStamp fit={r.confirmed.fit} />
                  </div>
                  <p className="text-[14px]">
                    <span className="font-semibold">{confirmedHolder?.name}</span> has <span className="pn font-semibold">{partLabel(PART_BY_ID[r.confirmed.partId]!)}</span> × <span className="mono">{r.confirmed.qty}</span>
                    {r.confirmed.price !== null ? (
                      <>
                        {" "}
                        at <span className="mono">{fmtInr(r.confirmed.price)}</span> each
                      </>
                    ) : null}
                    . Reserved until <span className="mono">{fmtTime(r.confirmed.at + 2 * 3600000)}</span>.
                  </p>
                  <p className="label">Choose pickup</p>
                  <div className="grid gap-2">
                    {(confirmedOpt?.reach.modes ?? []).map((m) => (
                      <button key={m.mode} className={`btn justify-between !h-auto !whitespace-normal w-full py-2 text-left ${m.mode === confirmedOpt?.mode ? "btn-primary" : ""}`} disabled={!m.available || busy === "pickup"} onClick={() => pickup(m.mode)}>
                        <span>
                          <span className="font-semibold block">{modeLabel(m.mode)}</span>
                          <span className="text-[12px] font-normal">{m.available ? m.detail : m.reason}</span>
                        </span>
                        <span className="mono text-right shrink-0 pl-2">
                          {m.available ? (
                            <>
                              {fmtDuration(m.minutes)}
                              <span className="block text-[12px] font-normal">{fmtInr(m.costRs)}</span>
                            </>
                          ) : (
                            "–"
                          )}
                        </span>
                      </button>
                    ))}
                    {!confirmedOpt ? (
                      <button className="btn btn-primary" disabled={busy === "pickup"} onClick={() => pickup("runner")}>
                        Send own runner
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {r.status === "unfilled" ? (
                <p className="text-[14px] border-l-4 border-alarm pl-3">Every holder on the list said no or did not reply. Use the fallback options below.</p>
              ) : null}
            </div>
          </section>

          {v.fallback ? <Fallback v={v} /> : null}

          <section aria-labelledby="log-h">
            <SectionTitle id="log-h">Event log</SectionTitle>
            <ol className="text-[13px] grid gap-1 max-h-[280px] overflow-y-auto scroll-thin" data-lenis-prevent>
              {[...r.events].reverse().map((e, i) => (
                <li key={i} className="grid grid-cols-[52px_1fr] gap-2 border-b border-rule pb-1">
                  <span className="mono text-ink-2">{fmtTime(e.at)}</span>
                  <span>{e.text}</span>
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>

      <ExplainDrawer o={explain} open={!!explain} onClose={() => setExplain(null)} now={now} deadlineAt={r.deadlineAt} stockStyle={explain ? (v.holders[explain.holderId] ?? holders.find((h) => h.id === explain.holderId))?.stockStyle : undefined} />
    </div>
  );
}

function Waves({ v, now }: { v: RequestView; now: number }) {
  const out = v.request.outreach!;
  const pingById = new Map(out.pings.map((p) => [p.id, p]));
  const name = (hid: string) => v.holders[hid]?.name ?? hid;
  return (
    <div className="grid gap-3">
      {out.waves.map((w) => {
        const open = w.closedAt === null;
        const left = Math.max(0, (w.timeoutAt - now) / 60000);
        return (
          <div key={w.n} className="grid gap-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-semibold text-[14px]">Wave {w.n}</span>
              <span className="text-[12px] text-ink-2 mono">
                {fmtTime(w.startedAt)} · {open ? `${Math.ceil(left)} min to timeout` : w.closedReason}
              </span>
            </div>
            <ul className="grid gap-1">
              {w.pingIds.map((pid) => {
                const p = pingById.get(pid)!;
                return (
                  <li key={pid} className="flex items-center justify-between gap-2 text-[13px] border-b border-rule pb-1">
                    <span className="min-w-0 truncate">{name(p.holderId)}</span>
                    <PingChip ping={p} />
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
      {out.exhausted && !out.confirmedPingId ? <p className="text-[13px] text-ink-2">No more holders to ping.</p> : null}
      {!out.confirmedPingId && !out.exhausted ? (
        <p className="text-[12px] text-ink-2">
          {out.queue.length - out.cursor} more in the queue · wave of {out.waveSize}, {out.timeoutMin} min timeout
        </p>
      ) : null}
    </div>
  );
}

function Fallback({ v }: { v: RequestView }) {
  const f = v.fallback!;
  return (
    <section aria-labelledby="fb-h" className="border border-ink bg-paper">
      <div className="px-4 py-3 border-b border-ink">
        <h2 id="fb-h" className="font-bold text-[16px]">
          If nobody has it
        </h2>
        <p className="text-[13px] text-ink-2">{f.summary}</p>
      </div>
      <div className="p-4 grid gap-4 text-[13px]">
        <div>
          <p className="label mb-1">Equivalents that fit with a caveat</p>
          {f.equivalents.length ? (
            <ul className="grid gap-1">
              {f.equivalents.map((e) => (
                <li key={e.optionId}>
                  <span className="pn font-semibold">{e.label}</span> at {e.holderName} · <span className="mono">{fmtDuration(e.minutes)}</span>, <span className="mono">{pct(e.pInTime)}</span>
                  <span className="block text-ink-2">{e.caveat}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-ink-2">None nearby.</p>
          )}
        </div>
        <div>
          <p className="label mb-1">Repair instead</p>
          {f.repair.length ? (
            <ul className="grid gap-1">
              {f.repair.map((rp) => (
                <li key={rp.holderId}>
                  <span className="font-semibold">{rp.holderName}</span> · <span className="mono">{fmtDuration(rp.minutes)}</span>
                  <span className="block">{rp.service}</span>
                  <span className="block text-ink-2">{rp.note}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-ink-2">No repair route for this part.</p>
          )}
        </div>
        <div>
          <p className="label mb-1">Keep running meanwhile</p>
          <p>{f.workaround}</p>
        </div>
        <div>
          <p className="label mb-1">Outside the area</p>
          <p>
            {f.outOfArea.name}, {f.outOfArea.town} · <span className="mono">{f.outOfArea.km} km</span>, about <span className="mono">{f.outOfArea.hours} h</span> · <span className="mono">{f.outOfArea.phone}</span>
          </p>
        </div>
      </div>
    </section>
  );
}

function CompareTable({ a, b, onClose }: { a: SearchOption; b: SearchOption; onClose: () => void }) {
  const rows: [string, (o: SearchOption) => string, (o: SearchOption) => number, "low" | "high"][] = [
    ["Expected to restart", (o) => fmtDuration(o.outlook.expectedMinutes), (o) => o.outlook.expectedMinutes, "low"],
    ["P(in time)", (o) => pct(o.outlook.pInTime), (o) => o.outlook.pInTime, "high"],
    ["On the shelf", (o) => pct(o.freshness.p), (o) => o.freshness.p, "high"],
    ["Holder reliability", (o) => pct(o.reliability), (o) => o.reliability, "high"],
    ["Usual reply", (o) => `${Math.round(o.replyMinutes)} min`, (o) => o.replyMinutes, "low"],
    ["Travel", (o) => fmtDuration(reachMinutes(o)), (o) => reachMinutes(o), "low"],
    ["Price", (o) => (o.price === null ? "ask" : fmtInr(o.price)), (o) => o.price ?? 1e9, "low"],
    ["Total cost", (o) => fmtInr(Math.round(o.totalCostRs)), (o) => o.totalCostRs, "low"],
    ["Saves vs usual", (o) => fmtInr(Math.round(o.outlook.savesRs)), (o) => o.outlook.savesRs, "high"],
  ];
  const better = (row: (typeof rows)[number], o: SearchOption, other: SearchOption) => {
    const x = row[2](o);
    const y = row[2](other);
    return row[3] === "low" ? x < y : x > y;
  };
  return (
    <table className="w-full text-[13px]">
      <caption className="sr-only">Comparison of two options</caption>
      <thead>
        <tr className="border-b border-ink">
          <th className="text-left px-3 py-2 font-semibold">
            Compare{" "}
            <button className="btn btn-sm ml-2" onClick={onClose}>
              Clear
            </button>
          </th>
          {[a, b].map((o) => (
            <th key={o.id} className="text-left px-3 py-2">
              <span className="pn font-bold block">
                {o.brand ? `${o.brand} ` : ""}
                {o.mpn}
              </span>
              <span className="font-normal text-ink-2">{o.holderName}</span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row[0]} className="border-b border-rule">
            <th scope="row" className="text-left px-3 py-1.5 font-normal text-ink-2">
              {row[0]}
            </th>
            {[a, b].map((o, i) => (
              <td key={o.id} className="px-3 py-1.5 mono">
                <span className={better(row, o, i === 0 ? b : a) ? "bg-signal px-1 font-bold" : ""}>{row[1](o)}</span>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
