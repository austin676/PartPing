// 2D SVG map: every feature of the 3D map, drawn from our own data in km coordinates.
import { useMemo } from "react";
import { AREAS } from "@partping/shared";
import { BOUNDS, PLOTS, ROADS, ROAD_WIDTH, contourAt, getField } from "./model.ts";
import type { MapProps } from "./types.ts";

const pathOf = (pts: { x: number; y: number }[], close = false) =>
  pts.length ? `M${pts.map((p) => `${p.x.toFixed(3)},${(-p.y).toFixed(3)}`).join("L")}${close ? "Z" : ""}` : "";

export function Map2D(props: MapProps) {
  const { holders, origin, hour = 11, ringMinutes, highlight, lit, labels = [], route, runner, selectedId, onSelect, requests = [], height = 520, focus, zoom = 1 } = props;
  const field = useMemo(() => (origin ? getField(origin, hour) : null), [origin, hour]);
  const vb = useMemo(() => {
    const fullW = BOUNDS.maxX - BOUNDS.minX;
    const fullH = BOUNDS.maxY - BOUNDS.minY;
    if (!focus || zoom <= 1) return { x: BOUNDS.minX, y: -BOUNDS.maxY, w: fullW, h: fullH };
    const w = fullW / zoom;
    const h = fullH / zoom;
    const x = Math.min(BOUNDS.maxX - w, Math.max(BOUNDS.minX, focus.x - w / 2));
    const y = Math.min(-BOUNDS.minY - h, Math.max(-BOUNDS.maxY, -focus.y - h / 2));
    return { x, y, w, h };
  }, [focus, zoom]);
  const s = vb.w / 900; // ~1 css px in km at a 900 px wide map

  const rings = useMemo(() => {
    if (!field || ringMinutes == null) return null;
    const levels = [15, 30, 45, 60, 90].filter((m) => m < ringMinutes - 0.5);
    return {
      passed: levels.map((m) => ({ m, d: contourAt(field, m).map((l) => pathOf(l, true)).join(" ") })),
      front: contourAt(field, ringMinutes).map((l) => pathOf(l, true)).join(" "),
    };
  }, [field, ringMinutes]);

  const labelMap = new Map(labels.map((l) => [l.id, l]));
  return (
    <svg
      role="img"
      aria-label={props.ariaLabel}
      viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
      preserveAspectRatio="xMidYMid meet"
      className="block w-full bg-paper"
      style={{ height }}
    >
      <rect x={BOUNDS.minX} y={-BOUNDS.maxY} width={BOUNDS.maxX - BOUNDS.minX} height={BOUNDS.maxY - BOUNDS.minY} fill="#FAFAF7" />
      {/* grid: 5 km */}
      <g stroke="rgba(17,20,24,0.06)" strokeWidth={s}>
        {Array.from({ length: 12 }, (_, i) => Math.ceil(BOUNDS.minX / 5) * 5 + i * 5).map((x) => (
          <line key={`gx${x}`} x1={x} x2={x} y1={-BOUNDS.maxY} y2={-BOUNDS.minY} />
        ))}
        {Array.from({ length: 12 }, (_, i) => Math.ceil(BOUNDS.minY / 5) * 5 + i * 5).map((y) => (
          <line key={`gy${y}`} y1={-y} y2={-y} x1={BOUNDS.minX} x2={BOUNDS.maxX} />
        ))}
      </g>
      {/* active ring fill + passed rings */}
      {rings ? (
        <g>
          <path d={rings.front} fill="#F2C200" fillOpacity={0.32} fillRule="evenodd" stroke="#111418" strokeWidth={1.6 * s} />
          {rings.passed.map((r) => (
            <path key={r.m} d={r.d} fill="none" stroke="#111418" strokeOpacity={0.45} strokeWidth={s} strokeDasharray={`${4 * s} ${3 * s}`} />
          ))}
        </g>
      ) : null}
      {/* estate plots */}
      <g fill="#F3F2EC" stroke="rgba(17,20,24,0.45)" strokeWidth={0.6 * s}>
        {PLOTS.map((p, i) => (
          <rect key={i} x={p.x - p.w / 2} y={-p.y - p.d / 2} width={p.w} height={p.d} />
        ))}
      </g>
      {/* roads */}
      <g strokeLinecap="round" fill="none">
        {ROADS.map((r) => (
          <line
            key={r.id}
            x1={r.from.x}
            y1={-r.from.y}
            x2={r.to.x}
            y2={-r.to.y}
            stroke="#111418"
            strokeOpacity={r.type === "estate" || r.type === "inner" ? 0.55 : 0.9}
            strokeWidth={ROAD_WIDTH[r.type] * (r.type === "ring" ? 1.2 : 1) * Math.max(1, zoom * 0.6)}
          />
        ))}
      </g>
      {/* area labels */}
      <g fontFamily="Hanken Grotesk, sans-serif" fontWeight={700} fill="#5E6670">
        {AREAS.map((a) => (
          <text key={a.id} x={a.x} y={-a.y - a.radiusKm - 0.35} fontSize={11 * s} textAnchor="middle" letterSpacing={0.06 * s * 10}>
            {a.short.toUpperCase()}
          </text>
        ))}
      </g>
      {/* route */}
      {route && route.length > 1 ? (
        <g fill="none">
          <path d={pathOf(route)} stroke="#FAFAF7" strokeWidth={7 * s} strokeLinejoin="round" />
          <path d={pathOf(route)} stroke="#111418" strokeWidth={3.5 * s} strokeLinejoin="round" strokeDasharray={`${8 * s} ${4 * s}`} />
        </g>
      ) : null}
      {/* holders */}
      <g>
        {holders.map((h) => {
          const isLit = lit?.has(h.id);
          const isHi = highlight?.has(h.id);
          const sel = selectedId === h.id;
          const r = (isHi ? 5.5 : 3.6) * s * (sel ? 1.4 : 1);
          const fill = isLit ? "#F2C200" : isHi ? "#FAFAF7" : "#111418";
          const common = {
            fill,
            stroke: "#111418",
            strokeWidth: (sel ? 2.4 : 1.2) * s,
            style: { cursor: onSelect ? "pointer" : "default" },
            onClick: onSelect ? () => onSelect(h.id) : undefined,
          };
          return (
            <g key={h.id}>
              <title>{h.name}</title>
              {h.kind === "factory" ? (
                <rect x={h.x - r} y={-h.y - r} width={r * 2} height={r * 2} {...common} />
              ) : h.kind === "dealer" ? (
                <circle cx={h.x} cy={-h.y} r={r * 1.05} {...common} />
              ) : (
                <path d={`M${h.x},${-h.y - r * 1.2}L${h.x + r * 1.15},${-h.y + r}L${h.x - r * 1.15},${-h.y + r}Z`} {...common} />
              )}
            </g>
          );
        })}
      </g>
      {/* other open requests */}
      {requests.map((q) => (
        <g key={q.id}>
          <rect x={q.x - 7 * s} y={-q.y - 7 * s} width={14 * s} height={14 * s} fill="none" stroke="#C8322B" strokeWidth={2 * s} />
          <text x={q.x + 9 * s} y={-q.y + 4 * s} fontSize={11 * s} fill="#C8322B" fontWeight={700} fontFamily="JetBrains Mono, monospace">
            {q.label}
          </text>
        </g>
      ))}
      {/* origin factory */}
      {origin ? (
        <g>
          <rect x={origin.x - 8 * s} y={-origin.y - 8 * s} width={16 * s} height={16 * s} fill={origin.down ? "#C8322B" : "#111418"} stroke="#111418" strokeWidth={1.5 * s} />
          <g transform={`translate(${origin.x + 11 * s}, ${-origin.y - 10 * s})`}>
            <rect x={0} y={-12 * s} width={(origin.down ? 74 : 60) * s} height={17 * s} fill={origin.down ? "#C8322B" : "#111418"} />
            <text x={5 * s} y={1 * s} fontSize={11 * s} fill="#FFFFFF" fontWeight={700} fontFamily="JetBrains Mono, monospace">
              {origin.down ? "LINE DOWN" : "RUNNING"}
            </text>
          </g>
        </g>
      ) : null}
      {/* runner */}
      {runner ? <circle cx={runner.x} cy={-runner.y} r={6 * s} fill="#F2C200" stroke="#111418" strokeWidth={2 * s} /> : null}
      {/* labels */}
      <g fontFamily="JetBrains Mono, monospace">
        {holders
          .filter((h) => labelMap.has(h.id))
          .map((h) => {
            const l = labelMap.get(h.id)!;
            const w = Math.max(l.text.length, (l.sub ?? "").length) * 6.6 * s + 10 * s;
            return (
              <g key={`l-${h.id}`} transform={`translate(${h.x + 8 * s}, ${-h.y - 8 * s})`} style={{ pointerEvents: "none" }}>
                <rect x={0} y={-15 * s} width={w} height={(l.sub ? 30 : 18) * s} fill={l.strong ? "#F2C200" : "#FAFAF7"} stroke="#111418" strokeWidth={s} />
                <text x={5 * s} y={-2 * s} fontSize={11 * s} fontWeight={700} fill="#111418">
                  {l.text}
                </text>
                {l.sub ? (
                  <text x={5 * s} y={11 * s} fontSize={10 * s} fill="#111418">
                    {l.sub}
                  </text>
                ) : null}
              </g>
            );
          })}
      </g>
      {/* scale bar */}
      <g transform={`translate(${vb.x + vb.w - 70 * s}, ${vb.y + vb.h - 18 * s})`} fontFamily="JetBrains Mono, monospace">
        <line x1={0} x2={zoom > 1 ? 1 : 5} y1={0} y2={0} stroke="#111418" strokeWidth={2 * s} />
        <text x={0} y={-5 * s} fontSize={10 * s} fill="#111418">
          {zoom > 1 ? "1 km" : "5 km"}
        </text>
      </g>
    </svg>
  );
}
