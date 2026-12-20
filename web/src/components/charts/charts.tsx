// Small chart kit in the ledger style: ink marks on paper, one yellow highlight, recessive axes,
// hover tooltips with larger hit targets, and a table view for every chart. Single axis only.
import { useId, useState, type ReactNode } from "react";
import { scaleBand, scaleLinear } from "d3-scale";
import { area as d3area, curveMonotoneX, line as d3line } from "d3-shape";

const INK = "#111418";
const INK2 = "#5E6670";
const SIGNAL = "#F2C200";
const RULE = "rgba(17,20,24,0.12)";
const MONO = "JetBrains Mono, monospace";

export function ChartFrame({ title, note, children, table }: { title: string; note?: ReactNode; children: ReactNode; table: { head: string[]; rows: (string | number)[][] } }) {
  const [showTable, setShowTable] = useState(false);
  const id = useId();
  return (
    <figure className="border border-ink bg-paper grid" aria-labelledby={id}>
      <div className="px-4 pt-3 pb-1 flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <figcaption id={id} className="font-bold text-[15px]">
            {title}
          </figcaption>
          {note ? <p className="text-[13px] text-ink-2">{note}</p> : null}
        </div>
        <button className="btn btn-sm btn-ghost shrink-0" aria-pressed={showTable} onClick={() => setShowTable((s) => !s)}>
          {showTable ? "Chart" : "Table"}
        </button>
      </div>
      <div className="px-2 pb-3">
        {showTable ? (
          <div className="overflow-x-auto px-2 max-h-[320px] overflow-y-auto scroll-thin" data-lenis-prevent>
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-ink text-left">
                  {table.head.map((h) => (
                    <th key={h} className="py-1 pr-3 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((r, i) => (
                  <tr key={i} className="border-b border-rule">
                    {r.map((c, j) => (
                      <td key={j} className={`py-1 pr-3 ${typeof c === "number" || j > 0 ? "mono" : ""}`}>
                        {c}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          children
        )}
      </div>
    </figure>
  );
}

function Tip({ fx, fy, children }: { fx: number; fy: number; children: ReactNode }) {
  return (
    <div
      className="absolute pointer-events-none bg-ink text-paper text-[12px] px-2 py-1 leading-[16px] min-w-[120px] max-w-[220px] z-10"
      style={{ left: `clamp(0px, calc(${(fx * 100).toFixed(2)}% - 70px), calc(100% - 160px))`, top: `max(0px, calc(${(fy * 100).toFixed(2)}% - 56px))` }}
      role="status"
    >
      {children}
    </div>
  );
}

export interface BarDatum {
  key: string;
  label: string;
  value: number;
  tip?: ReactNode;
}

/** Vertical bars from a zero baseline. `highlight` is the one bar filled yellow. */
export function Bars({ data, highlight, fmt = String, height = 220, ariaLabel }: { data: BarDatum[]; highlight?: string | null; fmt?: (v: number) => string; height?: number; ariaLabel: string }) {
  const W = 640;
  const H = height;
  const m = { t: 12, r: 8, b: 34, l: 48 };
  const x = scaleBand<string>().domain(data.map((d) => d.key)).range([m.l, W - m.r]).paddingInner(0.25).paddingOuter(0.1);
  const max = Math.max(1, ...data.map((d) => d.value));
  const y = scaleLinear().domain([0, max]).nice(4).range([H - m.b, m.t]);
  const [hover, setHover] = useState<string | null>(null);
  const hd = data.find((d) => d.key === hover);
  const every = Math.ceil(data.length / 12);
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={ariaLabel} className="block" onMouseLeave={() => setHover(null)}>
        {y.ticks(4).map((t) => (
          <g key={t}>
            <line x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} stroke={RULE} />
            <text x={m.l - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill={INK2} fontFamily={MONO}>
              {fmt(t)}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const bx = x(d.key)!;
          const bw = x.bandwidth();
          const by = y(d.value);
          return (
            <g key={d.key}>
              <rect x={bx} y={by} width={bw} height={Math.max(0, H - m.b - by)} fill={d.key === highlight ? SIGNAL : INK} stroke={INK} strokeWidth={d.key === highlight ? 1 : 0} opacity={hover && hover !== d.key ? 0.55 : 1} />
              <rect x={bx - 2} y={m.t} width={bw + 4} height={H - m.b - m.t} fill="transparent" onMouseEnter={() => setHover(d.key)} />
              {i % every === 0 ? (
                <text x={bx + bw / 2} y={H - m.b + 16} textAnchor="middle" fontSize={11} fill={INK2} fontFamily={MONO}>
                  {d.label}
                </text>
              ) : null}
            </g>
          );
        })}
        <line x1={m.l} x2={W - m.r} y1={H - m.b} y2={H - m.b} stroke={INK} />
      </svg>
      {hd ? (
        <Tip fx={(x(hd.key)! + x.bandwidth() / 2) / W} fy={y(hd.value) / H}>
          {hd.tip ?? (
            <>
              <span className="block font-semibold">{hd.label}</span>
              <span className="mono">{fmt(hd.value)}</span>
            </>
          )}
        </Tip>
      ) : null}
    </div>
  );
}

/** Horizontal bars with direct value labels (few categories). */
export function HBars({ data, highlight, fmt = String, ariaLabel }: { data: BarDatum[]; highlight?: string | null; fmt?: (v: number) => string; ariaLabel: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <ul className="grid gap-2 px-2 py-1" aria-label={ariaLabel}>
      {data.map((d) => (
        <li key={d.key} className="grid grid-cols-[minmax(90px,140px)_1fr_auto] items-center gap-3 text-[13px]" title={typeof d.tip === "string" ? d.tip : undefined}>
          <span className="truncate">{d.label}</span>
          <span className="h-[14px] relative border-l border-ink">
            <span className="absolute left-0 top-0 bottom-0" style={{ width: `${(d.value / max) * 100}%`, background: d.key === highlight ? SIGNAL : INK, outline: d.key === highlight ? `1px solid ${INK}` : undefined }} />
          </span>
          <span className="mono min-w-[64px] text-right">{fmt(d.value)}</span>
        </li>
      ))}
    </ul>
  );
}

export interface LinePoint {
  x: number;
  y: number;
  tip?: ReactNode;
}

/** One line (2px ink) with optional light area, crosshair tooltip, bands behind and one highlighted point. */
export function LineChart({
  points,
  xFmt,
  yFmt,
  yDomain,
  height = 260,
  bands = [],
  highlightIndex,
  ariaLabel,
  xLabel,
  width = 640,
}: {
  width?: number;
  points: LinePoint[];
  xFmt: (v: number) => string;
  yFmt: (v: number) => string;
  yDomain?: [number, number];
  height?: number;
  bands?: { from: number; to: number; label: string }[];
  highlightIndex?: number;
  ariaLabel: string;
  xLabel?: string;
}) {
  const W = width;
  const H = height;
  const m = { t: 22, r: 12, b: xLabel ? 44 : 30, l: 48 };
  const xs = points.map((p) => p.x);
  const x = scaleLinear().domain([Math.min(...xs), Math.max(...xs)]).range([m.l, W - m.r]);
  const y = scaleLinear().domain(yDomain ?? [0, Math.max(...points.map((p) => p.y)) * 1.1 || 1]).nice(4).range([H - m.b, m.t]);
  const ln = d3line<LinePoint>().x((d) => x(d.x)).y((d) => y(d.y)).curve(curveMonotoneX);
  const ar = d3area<LinePoint>().x((d) => x(d.x)).y0(H - m.b).y1((d) => y(d.y)).curve(curveMonotoneX);
  const [hi, setHi] = useState<number | null>(null);
  const hp = hi !== null ? points[hi] : null;
  const hl = highlightIndex !== undefined ? points[highlightIndex] : null;
  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    points.forEach((p, i) => {
      if (Math.abs(x(p.x) - px) < Math.abs(x(points[best]!.x) - px)) best = i;
    });
    setHi(best);
  };
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={ariaLabel} className="block" onMouseMove={onMove} onMouseLeave={() => setHi(null)}>
        {bands.map((b, i) => (
          <g key={i}>
            <rect x={x(b.from)} y={m.t} width={Math.max(0, x(b.to) - x(b.from))} height={H - m.b - m.t} fill={i % 2 ? "rgba(17,20,24,0.04)" : "transparent"} />
            <line x1={x(b.from)} x2={x(b.from)} y1={m.t - 10} y2={H - m.b} stroke={RULE} />
            <text x={x(b.from) + 4} y={m.t - 2} fontSize={10} fill={INK2} fontFamily={MONO}>
              {x(b.to) - x(b.from) > 70 ? b.label : b.label.replace(/^Stage /, "S")}
            </text>
          </g>
        ))}
        {y.ticks(4).map((t) => (
          <g key={t}>
            <line x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} stroke={RULE} />
            <text x={m.l - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill={INK2} fontFamily={MONO}>
              {yFmt(t)}
            </text>
          </g>
        ))}
        {x.ticks(6).map((t) => (
          <text key={t} x={x(t)} y={H - m.b + 16} textAnchor="middle" fontSize={11} fill={INK2} fontFamily={MONO}>
            {xFmt(t)}
          </text>
        ))}
        {xLabel ? (
          <text x={(m.l + W - m.r) / 2} y={H - 6} textAnchor="middle" fontSize={11} fill={INK2}>
            {xLabel}
          </text>
        ) : null}
        <path d={ar(points) ?? ""} fill={INK} fillOpacity={0.06} />
        <path d={ln(points) ?? ""} fill="none" stroke={INK} strokeWidth={2} />
        <line x1={m.l} x2={W - m.r} y1={H - m.b} y2={H - m.b} stroke={INK} />
        {hl ? <circle cx={x(hl.x)} cy={y(hl.y)} r={5} fill={SIGNAL} stroke={INK} strokeWidth={1.5} /> : null}
        {hp ? (
          <g>
            <line x1={x(hp.x)} x2={x(hp.x)} y1={m.t} y2={H - m.b} stroke={INK} strokeDasharray="2 3" />
            <circle cx={x(hp.x)} cy={y(hp.y)} r={4} fill={INK} stroke="#FAFAF7" strokeWidth={2} />
          </g>
        ) : null}
      </svg>
      {hp ? (
        <Tip fx={x(hp.x) / W} fy={y(hp.y) / H}>
          {hp.tip ?? (
            <>
              <span className="block">{xFmt(hp.x)}</span>
              <span className="mono font-semibold">{yFmt(hp.y)}</span>
            </>
          )}
        </Tip>
      ) : null}
    </div>
  );
}
