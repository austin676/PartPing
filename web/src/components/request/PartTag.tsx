// An option card styled as a manila stock tag: punched hole, mono part number, fit stamp.
import { AREA_BY_ID, fmtDuration, fmtInr, type Ping, type SearchOption } from "@partping/shared";
import { agoLabel, kindLabel, modeLabel, pct, statusLabel } from "../../lib/format.ts";

export function FitStamp({ fit }: { fit: "exact" | "caveat" }) {
  return fit === "exact" ? <span className="stamp-exact">EXACT</span> : <span className="stamp-caveat">FITS WITH CAVEAT</span>;
}

export function PingChip({ ping }: { ping: Ping }) {
  const cls =
    ping.status === "yes" || ping.status === "equivalent"
      ? "chip chip-signal"
      : ping.status === "no" || ping.status === "no-reply" || ping.status === "cancelled"
        ? "chip chip-muted"
        : ping.status === "seen"
          ? "chip chip-ink"
          : "chip";
  return (
    <span className={cls}>
      W{ping.wave} · {statusLabel(ping.status)}
      {ping.reply?.by === "holder" ? " (live)" : ""}
    </span>
  );
}

export function PartTag({
  o,
  now,
  ping,
  best,
  selected,
  comparing,
  onExplain,
  onSelect,
  onCompare,
}: {
  o: SearchOption;
  now: number;
  ping?: Ping;
  best?: boolean;
  selected?: boolean;
  comparing?: boolean;
  onExplain: () => void;
  onSelect: () => void;
  onCompare: () => void;
}) {
  const p = o.outlook;
  const lowP = p.pInTime < 0.5;
  return (
    <article
      className={`tag ${selected ? "outline-2 outline-ink outline-offset-0" : ""}`}
      aria-labelledby={`opt-${o.id}-h`}
      data-option={o.holderId}
      onMouseEnter={onSelect}
    >
      <span className="tag-hole" aria-hidden="true" />
      <div className="flex items-start gap-3 pl-7">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="mono text-[12px] text-ink-2">#{o.rank}</span>
            <h3 id={`opt-${o.id}-h`} className="pn font-bold text-[18px] leading-tight">
              {o.brand ? `${o.brand} ` : ""}
              {o.mpn}
            </h3>
            <FitStamp fit={o.fit} />
            {best ? <span className="chip chip-signal">BEST NOW</span> : null}
          </div>
          <p className="text-[14px] mt-1">
            <span className="font-semibold">{o.holderName}</span>
            <span className="text-ink-2">
              {" "}
              · {kindLabel(o.holderKind)} · {AREA_BY_ID[o.areaId]?.short} · {o.reach.km.toFixed(1)} km
            </span>
          </p>
          {o.caveat ? <p className="text-[13px] mt-1 border-l-2 border-ink pl-2">{o.caveat}</p> : null}
        </div>
        <div className="text-right shrink-0">
          <div className="mono text-[26px] font-bold leading-none tabular-nums">{fmtDuration(p.expectedMinutes)}</div>
          <div className="label mt-1">expected to restart</div>
        </div>
      </div>

      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2 mt-3 pl-7 text-[13px]">
        <div>
          <dt className="label">P(in time)</dt>
          <dd className={`mono font-bold text-[16px] ${lowP ? "" : ""}`}>
            <span className={!lowP ? "bg-signal px-1" : ""}>{pct(p.pInTime)}</span>
          </dd>
        </div>
        <div>
          <dt className="label">Saves vs usual</dt>
          <dd className="mono font-bold text-[16px]">{p.savesRs > 0 ? fmtInr(Math.round(p.savesRs / 100) * 100) : "–"}</dd>
        </div>
        <div>
          <dt className="label">Price · qty</dt>
          <dd className="mono">
            {o.price !== null ? fmtInr(o.price) : "ask"} · {o.qtyAvailable === null ? "?" : `${o.qtyApprox ? "~" : ""}${o.qtyAvailable}`}
          </dd>
        </div>
        <div>
          <dt className="label">Last confirmed</dt>
          <dd>
            {agoLabel(o.lastConfirmedAt, now)} <span className="mono text-ink-2">({pct(o.freshness.p)})</span>
          </dd>
        </div>
        <div>
          <dt className="label">Condition</dt>
          <dd>{o.condition === "new" ? "New" : o.condition === "used-good" ? "Used, good" : "Refurbished"}</dd>
        </div>
        <div>
          <dt className="label">Holder record</dt>
          <dd>
            <span className="mono">{pct(o.reliability)}</span> reliable · replies ~<span className="mono">{Math.round(o.replyMinutes)}m</span>
          </dd>
        </div>
        <div>
          <dt className="label">Pickup</dt>
          <dd>{modeLabel(o.mode)}</dd>
        </div>
        <div>
          <dt className="label">Range</dt>
          <dd className="mono">
            {fmtDuration(p.p10)}–{fmtDuration(p.p90)}
          </dd>
        </div>
      </dl>
      {o.alsoHas.length ? <p className="pl-7 mt-2 text-[12px] text-ink-2">Also on this shelf: {o.alsoHas.join(", ")}</p> : null}

      <div className="flex flex-wrap items-center gap-2 mt-3 pl-7">
        {ping ? <PingChip ping={ping} /> : null}
        <span className="flex-1" />
        <label className="inline-flex items-center gap-1.5 text-[13px] cursor-pointer min-h-[32px]">
          <input type="checkbox" checked={!!comparing} onChange={onCompare} className="accent-ink w-4 h-4" />
          Compare
        </label>
        <button className="btn btn-sm" onClick={onExplain}>
          Explain
        </button>
      </div>
    </article>
  );
}
