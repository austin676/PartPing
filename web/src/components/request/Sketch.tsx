// Small distribution chart of time-to-restart (d3-shape area), with the deadline marked.
import { area, curveMonotoneX } from "d3-shape";
import { scaleLinear } from "d3-scale";

export function Sketch({ points, deadlineMin, p50, width = 440, height = 110, label }: { points: { m: number; p: number }[]; deadlineMin: number; p50: number; width?: number; height?: number; label: string }) {
  if (!points.length) return null;
  const maxM = Math.max(points[points.length - 1]!.m, Math.min(deadlineMin, 600) * 1.05, 60);
  const x = scaleLinear().domain([0, maxM]).range([8, width - 8]);
  const y = scaleLinear().domain([0, Math.max(...points.map((p) => p.p)) * 1.1]).range([height - 22, 6]);
  const inside = points.filter((p) => p.m <= deadlineMin);
  const a = area<{ m: number; p: number }>().x((d) => x(d.m)).y0(height - 22).y1((d) => y(d.p)).curve(curveMonotoneX);
  const ticks = x.ticks(5);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" role="img" aria-label={label} className="block">
      <path d={a(points) ?? ""} fill="#111418" fillOpacity={0.1} stroke="#111418" strokeWidth={1} />
      {inside.length > 1 ? <path d={a(inside) ?? ""} fill="#F2C200" fillOpacity={0.75} /> : null}
      <line x1={8} x2={width - 8} y1={height - 22} y2={height - 22} stroke="#111418" />
      {ticks.map((t) => (
        <g key={t} transform={`translate(${x(t)},${height - 22})`}>
          <line y2={4} stroke="#111418" />
          <text y={16} fontSize={10} textAnchor="middle" fill="#5E6670" fontFamily="JetBrains Mono, monospace">
            {t >= 60 ? `${Math.floor(t / 60)}h${t % 60 ? String(t % 60).padStart(2, "0") : ""}` : `${t}m`}
          </text>
        </g>
      ))}
      <line x1={x(p50)} x2={x(p50)} y1={6} y2={height - 22} stroke="#111418" strokeDasharray="2 2" />
      <text x={x(p50) + 4} y={14} fontSize={10} fill="#111418" fontFamily="JetBrains Mono, monospace">
        median
      </text>
      {deadlineMin <= maxM ? (
        <g>
          <line x1={x(deadlineMin)} x2={x(deadlineMin)} y1={2} y2={height - 22} stroke="#C8322B" strokeWidth={1.5} />
          <text x={x(deadlineMin) - 4} y={26} fontSize={10} fill="#C8322B" textAnchor="end" fontFamily="JetBrains Mono, monospace" fontWeight={700}>
            deadline
          </text>
        </g>
      ) : null}
    </svg>
  );
}
