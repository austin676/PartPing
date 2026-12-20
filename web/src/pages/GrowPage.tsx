import { useMemo } from "react";
import { type GrowthResult } from "@partping/shared";
import { api } from "../lib/api.ts";
import { useDocumentTitle, useResource } from "../lib/hooks.ts";
import { kindLabel, pct } from "../lib/format.ts";
import { ErrorState, Loading, PageHeader, SectionTitle, Stat } from "../components/ui.tsx";
import { ChartFrame, LineChart } from "../components/charts/charts.tsx";

export default function GrowPage() {
  useDocumentTitle("How the network grows");
  const res = useResource(() => api.get<GrowthResult>("/api/growth"), [], (e) => e.type === "stock" || e.type === "outcome");
  const g = res.data;
  const bands = useMemo(() => {
    if (!g) return [];
    return g.stages
      .map((s) => {
        const pts = g.points.filter((p) => p.stage === s.stage);
        return pts.length ? { from: pts[0]!.n - 0.5, to: pts[pts.length - 1]!.n + 0.5, label: `Stage ${s.stage}` } : null;
      })
      .filter(Boolean) as { from: number; to: number; label: string }[];
  }, [g]);
  if (res.error && !g) return <ErrorState error={res.error} retry={res.reload} />;
  if (!g) return <Loading label="Simulating the network as it grows (about 2 s)" lines={6} />;
  const first = g.points[0];
  const five = g.points[4];
  const last = g.points[g.points.length - 1]!;
  const half = g.points.find((p) => p.pFilled4h >= 0.5);
  const nine = g.points.find((p) => p.pFilled4h >= 0.9);
  return (
    <>
      <PageHeader kicker="Growth · network effect" title="Every holder that joins makes the next request faster">
        <span className="text-[14px] text-ink-2 max-w-[44ch]">The curve replays {g.samples} real-shaped requests against the network as it was at each size: same parts, same stock, same travel times.</span>
      </PageHeader>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8 rule-b pb-6">
        <Stat label="First member only" value={pct(first?.pFilled4h ?? 0)} sub="filled within 4 h" />
        <Stat label="Five anchor factories" value={pct(five?.pFilled4h ?? 0)} sub="the pilot" />
        <Stat label="Half the requests filled" value={half ? `${half.n} holders` : "–"} sub="filled within 4 h" />
        <Stat label={`Today: ${last.n} holders`} value={pct(last.pFilled4h)} sub={nine ? `90% reached at ${nine.n} holders` : "filled within 4 h"} highlight />
      </div>

      <ChartFrame
        title="Chance a line-down request is filled within 4 hours, as holders join"
        note="Each point adds one holder in the order they joined. Yellow: the network today."
        table={{ head: ["Holders", "Stage", "Joined", "Type", "Filled in 4 h"], rows: g.points.map((p) => [p.n, p.stage, p.holderName, kindLabel(p.kind), pct(p.pFilled4h)]) }}
      >
        <LineChart
          ariaLabel={`Fill chance rises from ${pct(first?.pFilled4h ?? 0)} with one holder to ${pct(last.pFilled4h)} with ${last.n}`}
          points={g.points.map((p) => ({
            x: p.n,
            y: p.pFilled4h,
            tip: (
              <>
                <span className="block">
                  {p.n} holders · stage {p.stage}
                </span>
                <span className="block">+ {p.holderName}</span>
                <span className="mono font-semibold">{pct(p.pFilled4h)}</span> filled in 4 h
              </>
            ),
          }))}
          xFmt={(x) => String(Math.round(x))}
          yFmt={(y) => pct(y)}
          yDomain={[0, 1]}
          bands={bands}
          highlightIndex={g.points.length - 1}
          height={360}
          width={1200}
          xLabel="Holders in the network"
        />
      </ChartFrame>

      <section aria-labelledby="stages-h" className="mt-8">
        <SectionTitle id="stages-h">Five stages, and what each needs</SectionTitle>
        <ol className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          {g.stages.map((s) => (
            <li key={s.stage} className="border border-ink bg-paper p-4 grid gap-2 content-start">
              <span className="label">Stage {s.stage}</span>
              <h3 className="font-bold text-[16px] leading-tight">{s.label}</h3>
              <p className="mono text-[22px] font-bold">
                <span className={s.stage === g.stages[g.stages.length - 1]!.stage ? "bg-signal px-1" : ""}>{pct(s.pFilled4h)}</span>
              </p>
              <p className="text-[12px] text-ink-2 -mt-1">filled in 4 h with {s.holders} holders</p>
              <p className="text-[13px]">
                <span className="font-semibold">Adds: </span>
                {s.adds}
              </p>
              <p className="text-[13px]">
                <span className="font-semibold">Needs: </span>
                {s.needs}
              </p>
              <p className="text-[13px] text-ink-2">{s.target}</p>
            </li>
          ))}
        </ol>
      </section>
      <section aria-labelledby="method-h" className="mt-8 max-w-[80ch]">
        <SectionTitle id="method-h">How this is computed</SectionTitle>
        <p className="text-[14px]">{g.method}</p>
      </section>
    </>
  );
}
