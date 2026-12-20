// The Downtime Meter: live rupees and minutes lost since the line stopped. Stops when the line restarts.
import { fmtDuration, fmtInr, fmtTime } from "@partping/shared";
import { useSimNowRaf } from "../../lib/hooks.ts";
import { meterValues } from "../../lib/format.ts";

export function DowntimeMeter({ lineDownAt, costPerHour, deadlineAt, restartedAt, compact = false }: { lineDownAt: number; costPerHour: number; deadlineAt: number; restartedAt: number | null; compact?: boolean }) {
  const live = useSimNowRaf(restartedAt === null);
  const now = restartedAt ?? live;
  const { minutes, rupees } = meterValues(lineDownAt, now, costPerHour);
  const left = (deadlineAt - now) / 60000;
  const stopped = restartedAt !== null;
  return (
    <div className={`grid ${compact ? "gap-1" : "gap-2"}`} aria-label="Downtime meter">
      <div className="flex items-baseline gap-3 flex-wrap">
        <span className={`mono font-bold tabular-nums ${compact ? "text-[26px]" : "text-[40px] sm:text-[48px]"} leading-none ${stopped ? "text-ink" : "text-alarm"}`} aria-live="off">
          {fmtInr(Math.round(rupees))}
        </span>
        <span className="label">{stopped ? "total lost" : "lost so far"}</span>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-[14px]">
        <span>
          <span className="text-ink-2">{stopped ? "Stopped for " : "Down for "}</span>
          <span className="mono font-semibold">{fmtDuration(minutes)}</span>
        </span>
        <span>
          <span className="text-ink-2">Since </span>
          <span className="mono font-semibold">{fmtTime(lineDownAt)}</span>
        </span>
        <span>
          <span className="text-ink-2">Rate </span>
          <span className="mono font-semibold">{fmtInr(costPerHour)}/h</span>
          <span className="text-ink-2 mono"> = {fmtInr(Math.round(costPerHour / 60))}/min</span>
        </span>
        {!stopped ? (
          <span>
            <span className="text-ink-2">Deadline </span>
            <span className="mono font-semibold">{fmtTime(deadlineAt)}</span>
            <span className="text-ink-2"> ({left > 0 ? `${fmtDuration(left)} left` : "passed"})</span>
          </span>
        ) : (
          <span>
            <span className="text-ink-2">Restarted </span>
            <span className="mono font-semibold">{fmtTime(restartedAt)}</span>
          </span>
        )}
      </div>
    </div>
  );
}
