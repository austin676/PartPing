import { useMemo } from "react";
import { Link } from "react-router-dom";
import { AREAS, AREA_BY_ID, fmtDuration, fmtInr, fmtTime, type Pickup } from "@partping/shared";
import { api } from "../lib/api.ts";
import { NO_HOLDERS, useApp } from "../lib/store.ts";
import { useDocumentTitle, useResource, useSimNow } from "../lib/hooks.ts";
import { kindLabel, pct, statusLabel, styleLabel } from "../lib/format.ts";
import { Empty, ErrorState, Loading, PageHeader, SectionTitle, Stat } from "../components/ui.tsx";
import { MapView } from "../components/map/MapView.tsx";

interface NetworkView {
  now: number;
  coverage: { family: string; label: string; byArea: Record<string, number> }[];
  pipeline: { stage: number; holders: { id: string; name: string; kind: string; areaId: string; joinedAt: number; lines: number; staleShare: number; pings: number; style: string }[] }[];
  prospects: { name: string; kind: string; areaId: string; status: string; next: string }[];
  open: { id: string; factoryId: string; partLabel: string; status: string; lineDownAt: number; costPerHour: number; confirmedHolderId: string | null; pickup: Pickup | null }[];
  live: string[];
}

const STAGE_LABEL = ["", "Anchor factories", "First dealers and shops", "Hingna filled in", "Butibori and MIHAN", "Latest to join"];

export default function NetworkPage() {
  useDocumentTitle("Network desk");
  const holders = useApp((s) => s.meta?.holders ?? NO_HOLDERS);
  const res = useResource(() => api.get<NetworkView>("/api/network"), [], (e) => e.type === "request" || e.type === "stock" || e.type === "holders");
  const now = useSimNow(1000);
  const byId = useMemo(() => new Map(holders.map((h) => [h.id, h])), [holders]);
  const v = res.data;
  const areas = AREAS.filter((a) => (v?.coverage ?? []).some((c) => (c.byArea[a.id] ?? 0) > 0));
  const requests = useMemo(
    () =>
      (v?.open ?? [])
        .map((o) => {
          const f = byId.get(o.factoryId);
          return f ? { id: o.id, x: f.x, y: f.y, label: o.partLabel } : null;
        })
        .filter(Boolean) as { id: string; x: number; y: number; label: string }[],
    [v, byId],
  );
  if (res.error && !v) return <ErrorState error={res.error} retry={res.reload} />;
  if (!v) return <Loading label="Loading the network" lines={6} />;
  const down = v.open.filter((o) => o.status !== "running");
  const lossNow = down.reduce((s, o) => s + ((now - o.lineDownAt) / 3600000) * o.costPerHour, 0);
  const members = v.pipeline.reduce((s, p) => s + p.holders.length, 0);
  const maxCov = Math.max(1, ...v.coverage.flatMap((c) => Object.values(c.byArea)));

  return (
    <>
      <PageHeader kicker="Network desk" title="Who has what, and what is stuck">
        <span className="text-[14px] text-ink-2 max-w-[44ch]">The desk watches open requests, coverage by part family and area, and the onboarding pipeline.</span>
      </PageHeader>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8 rule-b pb-6">
        <Stat label="Lines down now" value={down.length} alarm={down.length > 0} sub={down.length ? `${fmtInr(Math.round(lossNow))} lost so far` : "all running"} />
        <Stat label="Members" value={members} sub={`${holders.filter((h) => h.kind === "factory").length} factories · ${holders.filter((h) => h.kind === "dealer").length} dealers · ${holders.filter((h) => h.kind === "repair").length} repair`} />
        <Stat label="Holders online in the app" value={v.live.length} sub={v.live.length ? v.live.map((id) => byId.get(id)?.name ?? id).join(", ") : "others answered by the simulation"} />
        <Stat label="Prospects" value={v.prospects.length} sub="next names to sign" />
      </div>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_440px] items-start">
        <div className="grid gap-6 min-w-0">
          <MapView holders={holders} ringMinutes={null} requests={requests} highlight={new Set(v.live)} lit={new Set(v.live)} height={460} ariaLabel={`Map of ${holders.length} member holders and ${requests.length} open requests`} />
          <section aria-labelledby="cov-h">
            <SectionTitle id="cov-h" right={<span className="text-[13px] text-ink-2">holders with stock, by family and area</span>}>
              Coverage
            </SectionTitle>
            <div className="overflow-x-auto border border-ink bg-paper">
              <table className="w-full text-[13px] min-w-[640px]">
                <caption className="sr-only">Number of holders with stock of each part family in each area</caption>
                <thead>
                  <tr className="border-b border-ink">
                    <th className="text-left px-3 py-2 font-semibold">Family</th>
                    {areas.map((a) => (
                      <th key={a.id} className="px-2 py-2 font-semibold text-center">
                        {a.short}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {v.coverage.map((c) => (
                    <tr key={c.family} className="border-b border-rule">
                      <th scope="row" className="text-left px-3 py-1.5 font-normal">
                        {c.label}
                      </th>
                      {areas.map((a) => {
                        const n = c.byArea[a.id] ?? 0;
                        const k = n / maxCov;
                        return (
                          <td key={a.id} className="px-1 py-1 text-center">
                            <span
                              className="mono inline-flex items-center justify-center w-full min-w-[36px] h-[26px] border border-rule"
                              style={{ background: n === 0 ? "transparent" : `rgba(17,20,24,${0.08 + k * 0.82})`, color: k > 0.45 ? "#FAFAF7" : "#111418" }}
                            >
                              {n === 0 ? <span className="text-ink-2">gap</span> : n}
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <aside className="grid gap-6 min-w-0">
          <section aria-labelledby="open-h">
            <SectionTitle id="open-h">Open requests</SectionTitle>
            {v.open.length === 0 ? (
              <Empty title="No open requests">Every line in the network is running.</Empty>
            ) : (
              <ul className="grid gap-2">
                {v.open.slice(0, 8).map((o) => {
                  const f = byId.get(o.factoryId);
                  const tracked = ["dispatched", "at-gate", "fitting"].includes(o.status);
                  return (
                    <li key={o.id}>
                      <Link to={tracked ? `/track/${o.id}` : `/request/${o.id}`} className="block border border-ink bg-paper px-3 py-2 hover:bg-paper-2">
                        <span className="flex items-baseline gap-2">
                          <span className="pn font-semibold">{o.partLabel}</span>
                          <span className="chip ml-auto">{statusLabel(o.status)}</span>
                        </span>
                        <span className="text-[13px] block">
                          {f?.name} · {AREA_BY_ID[f?.areaId ?? ""]?.short}
                        </span>
                        <span className="text-[13px] text-ink-2 block">
                          down since <span className="mono">{fmtTime(o.lineDownAt)}</span> ({fmtDuration((now - o.lineDownAt) / 60000)}) ·{" "}
                          <span className="mono text-alarm">{fmtInr(Math.round(((now - o.lineDownAt) / 3600000) * o.costPerHour))}</span>
                          {o.pickup ? ` · ETA ${fmtTime(o.pickup.arriveAt)}` : ""}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
            {v.open.length > 8 ? <p className="text-[13px] text-ink-2 mt-2">and {v.open.length - 8} more</p> : null}
          </section>
          <section aria-labelledby="pros-h">
            <SectionTitle id="pros-h">Prospects</SectionTitle>
            <ul className="grid gap-2 text-[13px]">
              {v.prospects.map((p) => (
                <li key={p.name} className="border-b border-rule pb-2">
                  <span className="font-semibold">{p.name}</span> <span className="text-ink-2">· {kindLabel(p.kind)} · {AREA_BY_ID[p.areaId]?.short}</span>
                  <span className="block">{p.status}</span>
                  <span className="block text-ink-2">Next: {p.next}</span>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>

      <section aria-labelledby="pipe-h" className="mt-8">
        <SectionTitle id="pipe-h" right={<span className="text-[13px] text-ink-2">order of joining; stale = not confirmed in 60 days</span>}>
          Onboarding pipeline
        </SectionTitle>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          {v.pipeline.map((p) => (
            <div key={p.stage} className="border border-ink bg-paper">
              <div className="px-3 py-2 border-b border-ink">
                <span className="label block">Stage {p.stage}</span>
                <span className="font-semibold">{STAGE_LABEL[p.stage]}</span>
                <span className="text-[12px] text-ink-2 block">
                  {p.holders.length} holders{p.holders[0] ? ` · joined ${Math.round((now - Math.min(...p.holders.map((h) => h.joinedAt))) / 86400000)} days ago` : ""}
                </span>
              </div>
              <ul className="max-h-[300px] overflow-y-auto scroll-thin" data-lenis-prevent>
                {p.holders.map((h) => (
                  <li key={h.id} className="px-3 py-1.5 border-b border-rule text-[12px]">
                    <span className="font-semibold block truncate">{h.name}</span>
                    <span className="text-ink-2">
                      {h.lines} lines · {pct(h.staleShare)} stale · {styleLabel(h.style).toLowerCase()}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
