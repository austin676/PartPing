import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { alongPolyline, fmtDuration, fmtInr, fmtTime, FIT_MINUTES, istHour, partLabel, PART_BY_ID, type RequestView, type XY } from "@partping/shared";
import { api, ApiFailure } from "../lib/api.ts";
import { NO_HOLDERS, useApp } from "../lib/store.ts";
import { useDocumentTitle, useResource, useSimNow, useSimNowRaf } from "../lib/hooks.ts";
import { modeLabel, statusLabel } from "../lib/format.ts";
import { Empty, ErrorState, Loading, SectionTitle, Stat } from "../components/ui.tsx";
import { MapView } from "../components/map/MapView.tsx";
import { routePoints } from "../components/map/model.ts";
import { DowntimeMeter } from "../components/request/DowntimeMeter.tsx";
import { StatusBand } from "./SearchPage.tsx";

const STEPS = ["confirmed", "dispatched", "at-gate", "fitting", "running"] as const;

function runnerAt(v: RequestView, now: number, factory: XY, holder: XY, toFactory: XY[]): XY | null {
  const p = v.request.pickup;
  if (!p) return null;
  if (v.request.status !== "dispatched") return v.request.status === "at-gate" || v.request.status === "fitting" ? factory : null;
  const toHolder = [...toFactory].reverse();
  if (p.mode === "runner" && now < p.atHolderAt) {
    const t = (now - p.departAt) / Math.max(1, p.atHolderAt - p.departAt);
    return alongPolyline(toHolder, Math.min(1, Math.max(0, t)));
  }
  if (now < p.handoverAt) return holder;
  const t = (now - p.handoverAt) / Math.max(1, p.arriveAt - p.handoverAt);
  return alongPolyline(toFactory, Math.min(1, Math.max(0, t)));
}

export default function TrackPage() {
  const { id = "" } = useParams();
  const holders = useApp((s) => s.meta?.holders ?? NO_HOLDERS);
  const res = useResource(() => api.get<RequestView>(`/api/requests/${id}`), [id], (e) => (e.type === "request" && e.id === id) || (e.type === "outcome" && e.requestId === id));
  const v = res.data;
  useDocumentTitle(v ? `Tracking ${partLabel(v.part)}` : "Track");
  const live = useSimNowRaf(!!v && v.request.status === "dispatched");
  const now = useSimNow(1000);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<ApiFailure | null>(null);

  const geo = useMemo(() => {
    if (!v?.request.pickup || !v.request.confirmed) return null;
    const h = v.holders[v.request.confirmed.holderId] ?? holders.find((x) => x.id === v.request.confirmed!.holderId);
    if (!h) return null;
    const factory = { x: v.factory.x, y: v.factory.y };
    const holder = { x: h.x, y: h.y };
    const toFactory = routePoints(v.request.pickup.route, holder, factory);
    return { h, factory, holder, toFactory };
  }, [v, holders]);

  if (res.error && !v) return <ErrorState error={res.error} retry={res.reload} />;
  if (!v) return <Loading label="Loading delivery" lines={5} />;
  const r = v.request;
  const p = r.pickup;
  if (!p || !r.confirmed) {
    return (
      <div className="grid gap-6">
        <div className="-mx-4 sm:-mx-6 -mt-6 sm:-mt-8">
          <StatusBand v={v} />
        </div>
        <Empty title="Nothing on the way yet" action={<Link className="btn btn-primary" to={`/request/${id}`}>Back to the options</Link>}>
          Tracking starts once a holder confirms and you choose how the part gets to the gate. Current status: {statusLabel(r.status)}.
        </Empty>
      </div>
    );
  }

  const act = async (key: string, fn: () => Promise<RequestView | unknown>) => {
    setBusy(key);
    setErr(null);
    try {
      const out = await fn();
      if (out && typeof out === "object" && "request" in out) res.setData(out as RequestView);
      else res.reload();
    } catch (e) {
      setErr(e instanceof ApiFailure ? e : new ApiFailure(0, String(e)));
    } finally {
      setBusy(null);
    }
  };
  const t = r.status === "dispatched" ? live : now;
  const runner = geo ? runnerAt(v, t, geo.factory, geo.holder, geo.toFactory) : null;
  const eta = p.arriveAt;
  const spare = (r.deadlineAt - eta) / 60000;
  const stepIdx = STEPS.indexOf(r.status as (typeof STEPS)[number]);
  const fitMin = FIT_MINUTES[PART_BY_ID[r.confirmed.partId]?.family ?? "bearing"] ?? 20;
  const s = r.summary;
  const leg =
    r.status !== "dispatched"
      ? null
      : p.mode === "runner" && t < p.atHolderAt
        ? `Runner riding to ${geo?.h.name}`
        : t < p.handoverAt
          ? `${p.mode === "holder-delivers" ? "Holder packing" : p.mode === "tempo" ? "Tempo loading" : "Runner at the counter"} at ${geo?.h.name}`
          : "On the way to your gate";
  const timeline = [
    { label: "Holder confirmed", at: r.confirmed.at, done: true },
    { label: p.mode === "runner" ? "Runner at the holder" : p.mode === "tempo" ? "Tempo at the holder" : "Holder starts packing", at: p.atHolderAt, done: r.status !== "dispatched" || t >= p.atHolderAt },
    { label: "Handed over (code checked by holder)", at: p.handoverAt, done: r.status !== "dispatched" || t >= p.handoverAt },
    { label: "At your gate", at: p.arriveAt, done: stepIdx >= 2 },
    { label: "Line running", at: r.restartedAt, done: r.restartedAt !== null },
  ];

  return (
    <div className="grid gap-6">
      <div className="-mx-4 sm:-mx-6 -mt-6 sm:-mt-8">
        <StatusBand v={v} />
      </div>
      <section className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)] items-start rule-b pb-6">
        <DowntimeMeter lineDownAt={r.lineDownAt} costPerHour={r.costPerHour} deadlineAt={r.deadlineAt} restartedAt={r.restartedAt} />
        <div className="grid grid-cols-2 gap-4">
          <Stat label="At the gate" value={fmtTime(eta)} sub={r.status === "dispatched" ? `in ${fmtDuration(Math.max(0, (eta - now) / 60000))}` : "arrived"} highlight={r.status === "dispatched"} />
          <Stat label="Against the deadline" value={fmtDuration(Math.abs(spare))} sub={`${spare >= 0 ? "spare before" : "late for"} the ${fmtTime(r.deadlineAt)} deadline`} alarm={spare < 0} />
          <Stat label="Pickup" value={`${p.km.toFixed(1)} km`} sub={`${modeLabel(p.mode)} from ${geo?.h.name ?? "the holder"}`} />
          <Stat label="Fitting" value={`~${fitMin} min`} sub="after the part reaches the line" />
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px] items-start">
        <div className="grid gap-3 min-w-0">
          <MapView
            holders={holders}
            origin={{ id: v.factory.id, name: v.factory.name, x: v.factory.x, y: v.factory.y, nodeId: v.factory.nodeId, lastMileKm: v.factory.lastMileKm, down: r.restartedAt === null }}
            hour={istHour(now)}
            ringMinutes={null}
            highlight={new Set([r.confirmed.holderId])}
            lit={new Set([r.confirmed.holderId])}
            labels={geo ? [{ id: geo.h.id, text: geo.h.name, sub: `${partLabel(PART_BY_ID[r.confirmed.partId]!)} × ${r.confirmed.qty}`, strong: true }] : []}
            route={geo?.toFactory ?? null}
            runner={runner}
            focus={geo ? { x: (geo.factory.x + geo.holder.x) / 2, y: (geo.factory.y + geo.holder.y) / 2 } : null}
            zoom={geo ? Math.max(1, Math.min(3.2, 14 / Math.max(2, Math.hypot(geo.factory.x - geo.holder.x, geo.factory.y - geo.holder.y)))) : 1}
            height={420}
            ariaLabel={`Route from ${geo?.h.name} to ${v.factory.name}. ${leg ?? statusLabel(r.status)}`}
          />
          <p className="text-[14px]" aria-live="polite">
            <span className="font-semibold">{leg ?? statusLabel(r.status)}</span>
            {r.status === "dispatched" ? <span className="text-ink-2"> · the yellow marker is the part</span> : null}
          </p>
        </div>

        <aside className="grid gap-6 min-w-0">
          <section aria-labelledby="steps-h" className="border border-ink bg-paper">
            <h2 id="steps-h" className="px-4 py-3 border-b border-ink font-bold text-[16px]">
              Delivery
            </h2>
            <ol className="p-4 grid gap-3">
              {timeline.map((s) => {
                const done = s.done;
                return (
                  <li key={s.label} className="grid grid-cols-[20px_1fr_auto] gap-2 items-center text-[14px]">
                    <span className={`w-3 h-3 border border-ink ${done ? "bg-ink" : "bg-paper"}`} aria-hidden="true" />
                    <span className={done ? "font-semibold" : "text-ink-2"}>
                      {s.label}
                      <span className="sr-only">{done ? " (done)" : " (pending)"}</span>
                    </span>
                    <span className="mono text-[13px]">{s.at ? `${done ? "" : "~"}${fmtTime(s.at)}` : "–"}</span>
                  </li>
                );
              })}
            </ol>
            <div className="px-4 pb-4 grid gap-3">
              {r.status === "dispatched" ? (
                <button className="btn" disabled={busy !== null} onClick={() => act("ff", () => api.post("/api/clock", { jumpMinutes: Math.ceil((eta - now) / 60000) + 1 }))}>
                  {busy === "ff" ? "Fast-forwarding..." : `Fast-forward to arrival (+${Math.ceil(Math.max(0, eta - now) / 60000) + 1} min)`}
                </button>
              ) : null}
              {r.status === "dispatched" || r.status === "at-gate" ? (
                <form
                  className="grid gap-1"
                  onSubmit={(e) => {
                    e.preventDefault();
                    act("gate", () => api.post<RequestView>(`/api/requests/${id}/gate`, { code }));
                  }}
                >
                  <label htmlFor="gate-code" className="label">
                    Gate check: handover code from the runner's slip
                  </label>
                  <div className="flex gap-2">
                    <input id="gate-code" className="field mono !text-[20px] tracking-[0.3em] max-w-[160px]" inputMode="numeric" maxLength={4} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} aria-invalid={err?.fieldError("code") ? "true" : undefined} />
                    <button className="btn btn-ink" type="submit" disabled={busy !== null || code.length !== 4}>
                      Check code
                    </button>
                  </div>
                  <p className="text-[12px] text-ink-2">
                    The holder's inbox shows the code to write on the slip. Pilot demo: <span className="mono text-ink">{p.handoverCode}</span>
                  </p>
                </form>
              ) : null}
              {r.status === "fitting" ? (
                <button className="btn btn-primary !min-h-[52px] !text-[16px]" disabled={busy !== null} onClick={() => act("run", () => api.post<RequestView>(`/api/requests/${id}/restart`))}>
                  {busy === "run" ? "Saving..." : "Line is running again"}
                </button>
              ) : null}
              {err ? (
                <p role="alert" className="text-[14px] border-l-4 border-alarm pl-3">
                  {err.message}
                </p>
              ) : null}
            </div>
          </section>

          <section aria-labelledby="tlog-h">
            <SectionTitle id="tlog-h">Event log</SectionTitle>
            <ol className="text-[13px] grid gap-1 max-h-[240px] overflow-y-auto scroll-thin" data-lenis-prevent>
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

      {s ? (
        <section aria-labelledby="sum-h" className="border-2 border-ink bg-paper p-4 sm:p-6 grid gap-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="sum-h" className="text-[22px] font-bold">
              Line running. Meter stopped at {fmtTime(r.restartedAt!)}.
            </h2>
            <Link to="/insights" className="btn">
              See it in Insights
            </Link>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Stat label="Downtime" value={fmtDuration(s.downtimeMinutes)} sub={`usual wait here ${fmtDuration(s.usualWaitMinutes)}`} />
            <Stat label="Time saved" value={fmtDuration(Math.max(0, s.savedMinutes))} highlight />
            <Stat label="Loss avoided" value={fmtInr(Math.round(Math.max(0, s.savedRs)))} sub={`lost ${fmtInr(Math.round(s.lostRs))}`} />
            <Stat label="Part + transport" value={fmtInr(Math.round(s.partCostRs + s.transportRs))} sub={`${fmtInr(Math.round(s.partCostRs))} part · ${fmtInr(Math.round(s.transportRs))} transport`} />
          </div>
          <div className="grid gap-6 md:grid-cols-2">
            <div>
              <h3 className="label mb-2">What the network learned</h3>
              <ul className="grid gap-1 text-[14px]">
                {s.learning.map((l, i) => (
                  <li key={i} className="border-b border-rule pb-1">
                    {l.text}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="label mb-2">What changed</h3>
              <ul className="grid gap-1 text-[14px]">
                {s.changes.map((c, i) => (
                  <li key={i} className="border-b border-rule pb-1">
                    {c}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
