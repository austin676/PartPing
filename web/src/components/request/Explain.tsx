// Explain drawer: why an option scores what it does (freshness factors, outlook components, distribution).
import { fmtDuration, fmtInr, fmtTime, type Factor, type SearchOption } from "@partping/shared";
import { Drawer } from "../ui.tsx";
import { agoLabel, modeLabel, pct, styleLabel } from "../../lib/format.ts";
import { Sketch } from "./Sketch.tsx";
import { FitStamp } from "./PartTag.tsx";

function FactorList({ factors }: { factors: Factor[] }) {
  const max = Math.max(10, ...factors.map((f) => Math.abs(f.impactPp)));
  return (
    <ul className="grid gap-2">
      {factors.map((f) => (
        <li key={f.key} className="grid grid-cols-[1fr_auto] gap-x-3 text-[13px]">
          <span className="font-semibold">{f.label}</span>
          <span className="mono font-bold">
            {f.impactPp > 0 ? "+" : ""}
            {f.impactPp.toFixed(0)} pp
          </span>
          <span className="text-ink-2 col-span-2">{f.detail}</span>
          <span className="col-span-2 h-[6px] relative bg-paper-2 border border-rule mt-1" aria-hidden="true">
            <span
              className={`absolute top-0 bottom-0 ${f.impactPp >= 0 ? "bg-ink" : "bg-ink-3"}`}
              style={{ left: f.impactPp >= 0 ? "50%" : `${50 - (Math.abs(f.impactPp) / max) * 50}%`, width: `${(Math.abs(f.impactPp) / max) * 50}%` }}
            />
            <span className="absolute left-1/2 top-[-2px] bottom-[-2px] w-px bg-ink" />
          </span>
        </li>
      ))}
    </ul>
  );
}

export function ExplainDrawer({ o, open, onClose, now, deadlineAt, stockStyle }: { o: SearchOption | null; open: boolean; onClose: () => void; now: number; deadlineAt: number; stockStyle?: string }) {
  return (
    <Drawer open={open} onClose={onClose} title={o ? `Why ${o.brand ? `${o.brand} ` : ""}${o.mpn} at ${o.holderName}` : "Explain"}>
      {o ? (
        <div className="grid gap-6">
          <section>
            <div className="flex items-center gap-2 mb-2">
              <FitStamp fit={o.fit} />
              {o.caveat ? <span className="text-[13px]">{o.caveat}</span> : <span className="text-[13px] text-ink-2">Same part or a listed exact equivalent.</span>}
            </div>
            <p className="text-[14px]">
              Expected restart in <span className="mono font-bold">{fmtDuration(o.outlook.expectedMinutes)}</span> (median {fmtDuration(o.outlook.p50)}, 80% between {fmtDuration(o.outlook.p10)} and {fmtDuration(o.outlook.p90)}).
              Chance the line runs before the deadline at {fmtTime(deadlineAt)}: <span className="mono font-bold bg-signal px-1">{pct(o.outlook.pInTime)}</span>.
            </p>
          </section>
          <section>
            <h3 className="label mb-2">Time to restart, if the holder says yes</h3>
            <Sketch points={o.outlook.sketch} deadlineMin={(deadlineAt - now) / 60000} p50={o.outlook.p50} label="Distribution of minutes until the line runs" />
            <table className="w-full text-[13px] mt-2">
              <tbody>
                {o.outlook.components.map((c) => (
                  <tr key={c.label} className="border-b border-rule">
                    <td className="py-1">{c.label}</td>
                    <td className="py-1 mono text-right">{fmtDuration(c.median)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <section>
            <h3 className="label mb-2">Is it really on the shelf? {pct(o.freshness.p)}</h3>
            <p className="text-[13px] text-ink-2 mb-2">
              Last confirmed {agoLabel(o.lastConfirmedAt, now)}. Quantity written as <span className="mono">"{o.qtyRaw}"</span>
              {stockStyle ? `. Kept as: ${styleLabel(stockStyle).toLowerCase()}` : ""}.
            </p>
            <FactorList factors={o.freshness.factors} />
          </section>
          <section>
            <h3 className="label mb-2">What moves P(in time)</h3>
            <FactorList factors={o.outlook.factors} />
          </section>
          <section>
            <h3 className="label mb-2">Getting it to the gate</h3>
            <table className="w-full text-[13px]">
              <thead>
                <tr className="text-left border-b border-ink">
                  <th className="py-1 font-semibold">Mode</th>
                  <th className="py-1 font-semibold text-right">Minutes</th>
                  <th className="py-1 font-semibold text-right">Cost</th>
                </tr>
              </thead>
              <tbody>
                {o.reach.modes.map((m) => (
                  <tr key={m.mode} className={`border-b border-rule ${m.mode === o.mode ? "font-semibold" : ""}`}>
                    <td className="py-1">
                      {modeLabel(m.mode)}
                      {!m.available ? <span className="block text-ink-2 font-normal">{m.reason}</span> : <span className="block text-ink-2 font-normal">{m.detail}</span>}
                    </td>
                    <td className="py-1 mono text-right align-top">{m.available ? fmtDuration(m.minutes) : "–"}</td>
                    <td className="py-1 mono text-right align-top">{m.available ? fmtInr(m.costRs) : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-[13px] mt-2 text-ink-2">
              Expected loss with this option: <span className="mono text-ink">{fmtInr(Math.round(o.outlook.expectedLossRs))}</span>. Total cost including part and transport: <span className="mono text-ink">{fmtInr(Math.round(o.totalCostRs))}</span>.
            </p>
          </section>
        </div>
      ) : null}
    </Drawer>
  );
}
