import { useMemo, useState } from "react";
import { AREAS, AREA_BY_ID, FAMILIES, FAMILY_LABEL, fmtDate, fmtInr, fmtInrCompact, type Family, type Insights } from "@partping/shared";
import { api } from "../lib/api.ts";
import { useDocumentTitle, useResource, useSimNow } from "../lib/hooks.ts";
import { kindLabel, pct } from "../lib/format.ts";
import { Empty, ErrorState, Loading, PageHeader, SectionTitle, Segmented, Stat } from "../components/ui.tsx";
import { Bars, ChartFrame, HBars, LineChart } from "../components/charts/charts.tsx";

type Period = "30" | "60" | "120";

export default function InsightsPage() {
  useDocumentTitle("Insights");
  const now = useSimNow(60000);
  const [period, setPeriod] = useState<Period>("120");
  const [area, setArea] = useState("");
  const [family, setFamily] = useState<Family | "">("");
  // round "now" to the minute so the query does not refetch every render
  const to = Math.floor(now / 60000) * 60000;
  const from = to - Number(period) * 86400000;
  const res = useResource(
    () => api.get<Insights>(`/api/insights?from=${from}&to=${to + 60000}&area=${area}&family=${family}`),
    [period, area, family, to > 0],
    (e) => e.type === "outcome",
  );
  const v = res.data;

  return (
    <>
      <PageHeader kicker="Network desk · insights" title="What the network is doing">
        <span className="text-[14px] text-ink-2 max-w-[44ch]">Every number comes from closed requests: the 120 days of history plus every line you restart here.</span>
      </PageHeader>
      <div className="flex flex-wrap items-end gap-3 mb-6" role="group" aria-label="Filters">
        <Segmented label="Period" value={period} onChange={setPeriod} options={[{ value: "30", label: "30 days" }, { value: "60", label: "60 days" }, { value: "120", label: "120 days" }]} />
        <label className="grid gap-1">
          <span className="label">Area</span>
          <select className="field !min-h-[40px]" value={area} onChange={(e) => setArea(e.target.value)}>
            <option value="">All areas</option>
            {AREAS.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          <span className="label">Part family</span>
          <select className="field !min-h-[40px]" value={family} onChange={(e) => setFamily(e.target.value as Family | "")}>
            <option value="">All families</option>
            {FAMILIES.map((f) => (
              <option key={f} value={f}>
                {FAMILY_LABEL[f]}
              </option>
            ))}
          </select>
        </label>
        {res.loading && v ? <span className="text-[13px] text-ink-2 pb-2">Updating...</span> : null}
      </div>
      {res.error && !v ? <ErrorState error={res.error} retry={res.reload} /> : null}
      {!v && !res.error ? <Loading label="Computing insights" lines={6} /> : null}
      {v && v.totals.requests === 0 ? <Empty title="No requests match these filters">Widen the period or clear the area and family filters.</Empty> : null}
      {v && v.totals.requests > 0 ? <Body v={v} /> : null}
    </>
  );
}

function Body({ v }: { v: Insights }) {
  const t = v.totals;
  const weekly = v.weekly.filter((w) => w.requests > 0);
  const bestWeek = useMemo(() => weekly.reduce((b, w, i) => (w.savedRs > (weekly[b]?.savedRs ?? -1) ? i : b), 0), [weekly]);
  const fastest = useMemo(() => [...v.responseByKind].filter((r) => r.medianReplyMin !== null).sort((a, b) => a.medianReplyMin! - b.medianReplyMin!)[0]?.kind ?? null, [v]);
  const modeBucket = useMemo(() => v.confirmHistogram.reduce((b, h) => (h.count > b.count ? h : b), v.confirmHistogram[0] ?? { bucket: "", count: 0 }).bucket, [v]);
  const maxScore = Math.max(0.01, ...v.heatmap.cells.map((c) => c.score));
  const worst = v.heatmap.cells.reduce((b, c) => (c.score > (b?.score ?? -1) ? c : b), v.heatmap.cells[0]);
  return (
    <div className="grid gap-8">
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4 rule-b pb-6">
        <Stat label="Requests" value={t.requests} sub={`${t.liveRequests} open now`} />
        <Stat label="Filled" value={pct(t.fillRate)} sub={`${t.filled} of ${t.requests}`} highlight />
        <Stat label="Median to confirm" value={t.medianConfirmMin === null ? "–" : `${Math.round(t.medianConfirmMin)} min`} sub="from request to a yes" />
        <Stat label="Median downtime" value={t.medianDowntimeMin === null ? "–" : `${(t.medianDowntimeMin / 60).toFixed(1)} h`} sub="line down to running" />
        <Stat label="Downtime saved" value={`${Math.round(t.downtimeSavedHours)} h`} sub="against the usual wait" />
        <Stat label="Loss avoided" value={fmtInrCompact(t.rupeesSaved)} sub={fmtInr(Math.round(t.rupeesSaved))} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <ChartFrame
          title="Fill rate by week"
          note="Share of requests where a holder confirmed and the part arrived."
          table={{ head: ["Week of", "Requests", "Filled", "Fill rate"], rows: weekly.map((w) => [fmtDate(w.weekStart), w.requests, w.filled, pct(w.fillRate)]) }}
        >
          <LineChart
            ariaLabel={`Weekly fill rate, from ${pct(weekly[0]?.fillRate ?? 0)} to ${pct(weekly[weekly.length - 1]?.fillRate ?? 0)}`}
            points={weekly.map((w) => ({
              x: w.weekStart,
              y: w.fillRate,
              tip: (
                <>
                  <span className="block">Week of {fmtDate(w.weekStart)}</span>
                  <span className="mono font-semibold">{pct(w.fillRate)}</span> ({w.filled}/{w.requests})
                </>
              ),
            }))}
            xFmt={(x) => fmtDate(x)}
            yFmt={(y) => pct(y)}
            yDomain={[0, 1]}
            highlightIndex={weekly.length - 1}
          />
        </ChartFrame>
        <ChartFrame
          title="Loss avoided by week"
          note="Downtime cost saved against each area's usual wait. Best week in yellow."
          table={{ head: ["Week of", "Saved", "Hours saved"], rows: weekly.map((w) => [fmtDate(w.weekStart), fmtInr(Math.round(w.savedRs)), w.savedHours.toFixed(1)]) }}
        >
          <Bars
            ariaLabel="Rupees saved each week"
            data={weekly.map((w, i) => ({ key: String(i), label: fmtDate(w.weekStart).replace(/ \d{4}$/, ""), value: w.savedRs, tip: <><span className="block">Week of {fmtDate(w.weekStart)}</span><span className="mono font-semibold">{fmtInr(Math.round(w.savedRs))}</span></> }))}
            highlight={String(bestWeek)}
            fmt={(n) => (n === 0 ? "0" : `${(n / 1e5).toFixed(n < 1e6 ? 1 : 0)} L`)}
          />
        </ChartFrame>
        <ChartFrame title="Time to a confirmed yes" note="Minutes from request to the first yes. Most common bucket in yellow." table={{ head: ["Minutes", "Requests"], rows: v.confirmHistogram.map((h) => [h.bucket, h.count]) }}>
          <Bars ariaLabel="Histogram of minutes to confirmation" data={v.confirmHistogram.map((h) => ({ key: h.bucket, label: h.bucket, value: h.count }))} highlight={modeBucket} />
        </ChartFrame>
        <ChartFrame
          title="Who answers fastest"
          note="Median reply to a ping, by holder type. Fastest in yellow."
          table={{ head: ["Holder type", "Median reply", "Reply rate", "Pings"], rows: v.responseByKind.map((r) => [kindLabel(r.kind), r.medianReplyMin === null ? "–" : `${Math.round(r.medianReplyMin)} min`, pct(r.replyRate), r.pings]) }}
        >
          <HBars
            ariaLabel="Median reply minutes by holder type"
            data={v.responseByKind.map((r) => ({ key: r.kind, label: kindLabel(r.kind), value: r.medianReplyMin ?? 0 }))}
            highlight={fastest}
            fmt={(n) => `${Math.round(n)} min`}
          />
          <p className="px-2 text-[13px] text-ink-2">Reply rates: {v.responseByKind.map((r) => `${kindLabel(r.kind)} ${pct(r.replyRate)}`).join(" · ")}</p>
        </ChartFrame>
      </div>

      <section aria-labelledby="hm-h">
        <SectionTitle id="hm-h" right={<span className="text-[13px] text-ink-2">darker = more requests unfilled or slow (over 3 h)</span>}>
          Where the network is thin
        </SectionTitle>
        <div className="overflow-x-auto border border-ink bg-paper">
          <table className="w-full text-[13px] min-w-[700px]">
            <caption className="sr-only">Unfilled or slow requests by part family and area</caption>
            <thead>
              <tr className="border-b border-ink">
                <th className="text-left px-3 py-2 font-semibold">Family</th>
                {v.heatmap.areas.map((a) => (
                  <th key={a} className="px-2 py-2 font-semibold text-center">
                    {AREA_BY_ID[a]?.short ?? a}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {v.heatmap.families.map((f) => (
                <tr key={f} className="border-b border-rule">
                  <th scope="row" className="text-left px-3 py-1 font-normal">
                    {FAMILY_LABEL[f]}
                  </th>
                  {v.heatmap.areas.map((a) => {
                    const c = v.heatmap.cells.find((x) => x.family === f && x.areaId === a);
                    if (!c || c.requests === 0) return <td key={a} className="px-1 py-1 text-center text-ink-3">·</td>;
                    const k = c.score / maxScore;
                    const isWorst = c === worst;
                    return (
                      <td key={a} className="px-1 py-1">
                        <span
                          className="mono flex items-center justify-center h-[26px] min-w-[44px] border"
                          title={`${c.requests} requests, ${c.unfilled} unfilled, ${c.slow} slow`}
                          style={{ background: isWorst ? "#F2C200" : `rgba(17,20,24,${0.05 + k * 0.85})`, color: !isWorst && k > 0.45 ? "#FAFAF7" : "#111418", borderColor: isWorst ? "#111418" : "rgba(17,20,24,0.12)" }}
                        >
                          {c.unfilled + c.slow}/{c.requests}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {worst ? (
          <p className="text-[13px] mt-2">
            Thinnest spot: <span className="font-semibold">{FAMILY_LABEL[worst.family]}</span> in {AREA_BY_ID[worst.areaId]?.name}, {worst.unfilled + worst.slow} of {worst.requests} requests unfilled or slow.
          </p>
        ) : null}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="pool-h">
          <SectionTitle id="pool-h">Pool these spares</SectionTitle>
          <ul className="grid gap-2">
            {v.pooled.slice(0, 6).map((p) => (
              <li key={`${p.partId}-${p.areaId}`} className="border border-ink bg-paper px-3 py-2 text-[13px]">
                <span className="flex items-baseline gap-2">
                  <span className="pn font-semibold">{p.label}</span>
                  <span className="text-ink-2">{AREA_BY_ID[p.areaId]?.short}</span>
                  <span className="ml-auto mono">keep {p.suggestQty}</span>
                </span>
                <span className="block text-ink-2">{p.rationale}</span>
              </li>
            ))}
            {v.pooled.length === 0 ? <li className="text-[14px] text-ink-2">No part is short often enough to pool.</li> : null}
          </ul>
        </section>
        <section aria-labelledby="idle-h">
          <SectionTitle id="idle-h">Idle stock that could earn</SectionTitle>
          <ul className="grid gap-1">
            {v.idleStock.slice(0, 8).map((s) => (
              <li key={s.holderId} className="grid grid-cols-[1fr_auto] gap-3 border-b border-rule py-1 text-[13px]">
                <span>
                  <span className="font-semibold">{s.holderName}</span> <span className="text-ink-2">· {kindLabel(s.kind)} · {s.lines} lines unused 90+ days</span>
                </span>
                <span className="mono">{fmtInr(Math.round(s.valueRs))}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
