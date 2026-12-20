import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AREA_BY_ID, PART_BY_ID, fmtMinuteOfDay, nextShiftEnd, partLabel, startOfIstDay, type RequestListItem, type RequestView } from "@partping/shared";
import { PageHeader, FieldRow, SectionTitle, Empty } from "../components/ui.tsx";
import { PartSearch } from "../components/PartSearch.tsx";
import { api, ApiFailure } from "../lib/api.ts";
import { useApp } from "../lib/store.ts";
import { useDocumentTitle, useResource, useSimNow } from "../lib/hooks.ts";
import { fmtDuration, fmtInr, fmtTime, meterValues, statusLabel } from "../lib/format.ts";

function toMinutes(s: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  return h < 24 && mi < 60 ? h * 60 + mi : null;
}

export default function RequestPage() {
  useDocumentTitle("Report a line down");
  const meta = useApp((s) => s.meta);
  const factoryId = useApp((s) => s.factoryId);
  const setFactoryId = useApp((s) => s.setFactoryId);
  const now = useSimNow(1000);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const factories = useMemo(() => (meta?.holders ?? []).filter((h) => h.kind === "factory").sort((a, b) => a.name.localeCompare(b.name)), [meta]);
  const factory = factories.find((f) => f.id === factoryId) ?? factories[0];

  const [partText, setPartText] = useState("");
  const [partId, setPartId] = useState<string | null>(null);
  const [machineId, setMachineId] = useState<string | null>(null);
  const [qty, setQty] = useState("1");
  const [lineDown, setLineDown] = useState("");
  const [cost, setCost] = useState("");
  const [deadlineKind, setDeadlineKind] = useState<"shift" | "next" | "custom">("shift");
  const [deadlineCustom, setDeadlineCustom] = useState("");
  const [error, setError] = useState<ApiFailure | null>(null);
  const [busy, setBusy] = useState(false);

  // part from the command palette (?part=)
  useEffect(() => {
    const p = params.get("part");
    if (p && PART_BY_ID[p]) {
      setPartId(p);
      setPartText(partLabel(PART_BY_ID[p]!));
    }
  }, [params]);
  useEffect(() => {
    if (factory?.costPerHour) setCost(String(factory.costPerHour));
    setMachineId(null);
  }, [factory?.id, factory?.costPerHour]);
  useEffect(() => {
    if (!lineDown && now) {
      const m = Math.floor(((now - startOfIstDay(now)) / 60000 - 35) / 5) * 5;
      setLineDown(fmtMinuteOfDay(Math.max(0, m)));
    }
  }, [now, lineDown]);

  const day = now ? startOfIstDay(now) : 0;
  const lineDownMin = toMinutes(lineDown);
  const lineDownAt = lineDownMin === null ? NaN : day + lineDownMin * 60000;
  const shiftEnd = factory && now ? nextShiftEnd(factory.shiftEnds, now) : NaN;
  const nextShift = factory && now ? nextShiftEnd(factory.shiftEnds, shiftEnd + 60000) : NaN;
  const customMin = toMinutes(deadlineCustom);
  const deadlineAt = deadlineKind === "shift" ? shiftEnd : deadlineKind === "next" ? nextShift : customMin === null ? NaN : (() => {
    const t = day + customMin * 60000;
    return t <= now ? t + 86400000 : t;
  })();
  const costNum = Number(cost.replace(/[,\s]/g, ""));
  const meter = Number.isFinite(lineDownAt) && Number.isFinite(costNum) ? meterValues(lineDownAt, now, costNum) : null;
  const machine = factory?.machines.find((m) => m.id === machineId);

  const recent = useResource(() => api.get<RequestListItem[]>("/api/requests"), [], (e) => e.type === "request");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!factory) return;
    setBusy(true);
    setError(null);
    try {
      const v = await api.post<RequestView>("/api/requests", {
        factoryId: factory.id,
        partText,
        partId,
        machineId,
        qty: Number(qty),
        lineDownAt,
        costPerHour: costNum,
        deadlineAt,
      });
      useApp.getState().setLastRequestId(v.request.id);
      navigate(`/request/${v.request.id}`);
    } catch (err) {
      setError(err instanceof ApiFailure ? err : new ApiFailure(0, String(err)));
    } finally {
      setBusy(false);
    }
  };

  const fe = (f: string) => error?.fieldError(f);
  const mine = (recent.data ?? []).filter((r) => r.factoryId === factory?.id).slice(0, 5);

  return (
    <>
      <PageHeader kicker="Requester · maintenance" title="Line down: find the part">
        <span className="text-[14px] text-ink-2 max-w-[44ch]">PartPing searches nearby factory stores, dealers and repair shops and ranks them by expected time to restart.</span>
      </PageHeader>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
        <form onSubmit={submit} noValidate aria-label="Report a line down" className="grid gap-6 content-start">
          {error && !error.fields.length ? (
            <div role="alert" className="border border-ink px-4 py-3 bg-paper">
              <strong>{error.unreachable ? "Server not reachable." : "Could not send."}</strong> {error.message}
            </div>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <FieldRow label="Factory" htmlFor="factory" error={fe("factoryId")}>
              <select id="factory" className="field" value={factory?.id ?? ""} onChange={(e) => setFactoryId(e.target.value)}>
                {factories.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} · {AREA_BY_ID[f.areaId]?.short}
                  </option>
                ))}
              </select>
            </FieldRow>
            <FieldRow label="Cost of downtime per hour (Rs)" htmlFor="cost" error={fe("costPerHour")} hint="Lost output, idle crew and penalties for this line">
              <input id="cost" className="field mono" inputMode="numeric" value={cost} onChange={(e) => setCost(e.target.value)} aria-invalid={fe("costPerHour") ? "true" : undefined} aria-describedby={fe("costPerHour") ? "cost-error" : undefined} />
            </FieldRow>
          </div>

          <fieldset className="grid gap-3">
            <legend className="label mb-1">Search by machine (optional)</legend>
            <div className="flex flex-wrap gap-2">
              {factory?.machines.map((m) => (
                <button type="button" key={m.id} className={`btn btn-sm ${machineId === m.id ? "btn-ink" : ""}`} aria-pressed={machineId === m.id} onClick={() => setMachineId(machineId === m.id ? null : m.id)}>
                  {m.name}
                </button>
              ))}
            </div>
            {machine ? (
              <div className="border border-ink bg-paper px-3 py-2">
                <p className="label mb-1">Usual parts on {machine.name}</p>
                <div className="flex flex-wrap gap-2">
                  {machine.usualParts.map((pid) => {
                    const p = PART_BY_ID[pid]!;
                    return (
                      <button
                        type="button"
                        key={pid}
                        className={`btn btn-sm pn ${partId === pid ? "btn-primary" : ""}`}
                        onClick={() => {
                          setPartId(pid);
                          setPartText(partLabel(p));
                        }}
                      >
                        {partLabel(p)}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </fieldset>

          <FieldRow label="Part number or description" htmlFor="part" error={fe("partText")}>
            <PartSearch
              id="part"
              value={partText}
              partId={partId}
              error={fe("partText")}
              onChange={(t, p) => {
                setPartText(t);
                setPartId(p);
              }}
            />
          </FieldRow>

          <div className="grid gap-4 sm:grid-cols-3">
            <FieldRow label="Quantity" htmlFor="qty" error={fe("qty")}>
              <input id="qty" className="field mono" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} aria-invalid={fe("qty") ? "true" : undefined} />
            </FieldRow>
            <FieldRow label="Line stopped at (today)" htmlFor="linedown" error={fe("lineDownAt")} hint="24-hour time, Nagpur">
              <input id="linedown" className="field mono" placeholder="08:10" value={lineDown} onChange={(e) => setLineDown(e.target.value)} aria-invalid={fe("lineDownAt") ? "true" : undefined} />
            </FieldRow>
            <FieldRow label="Deadline" htmlFor="deadline" error={fe("deadlineAt")}>
              <select id="deadline" className="field" value={deadlineKind} onChange={(e) => setDeadlineKind(e.target.value as typeof deadlineKind)}>
                <option value="shift">End of shift {Number.isFinite(shiftEnd) ? `(${fmtTime(shiftEnd)})` : ""}</option>
                <option value="next">End of next shift {Number.isFinite(nextShift) ? `(${fmtTime(nextShift)})` : ""}</option>
                <option value="custom">Custom time</option>
              </select>
            </FieldRow>
          </div>
          {deadlineKind === "custom" ? (
            <FieldRow label="Custom deadline" htmlFor="deadline-custom" hint="24-hour time; earlier than now means tomorrow">
              <input id="deadline-custom" className="field mono max-w-[200px]" placeholder="16:30" value={deadlineCustom} onChange={(e) => setDeadlineCustom(e.target.value)} />
            </FieldRow>
          ) : null}

          <div className="rule-t pt-4 flex flex-wrap items-center gap-4 justify-between">
            <div aria-live="polite">
              {meter && meter.minutes > 0 ? (
                <p className="text-[15px]">
                  <span className="text-alarm font-bold mono">{fmtInr(meter.rupees)}</span> lost so far · stopped <span className="mono">{fmtDuration(meter.minutes)}</span> ago
                </p>
              ) : (
                <p className="text-ink-2 text-[14px]">The downtime meter starts from the time the line stopped.</p>
              )}
            </div>
            <button type="submit" className="btn btn-primary !min-h-[48px] !px-6 !text-[16px]" disabled={busy || !factory}>
              {busy ? "Searching..." : "Find the part"}
            </button>
          </div>
        </form>

        <aside className="grid gap-6 content-start">
          {factory ? (
            <section aria-labelledby="factory-h">
              <SectionTitle id="factory-h">Your factory</SectionTitle>
              <p className="font-semibold">{factory.name}</p>
              <p className="text-ink-2 text-[14px]">
                {AREA_BY_ID[factory.areaId]?.name} · shifts end {factory.shiftEnds.map((m) => fmtMinuteOfDay(m)).join(" and ")}
              </p>
              <p className="text-[14px] mt-2">
                Usual wait for a part here without PartPing: <span className="mono font-semibold">{fmtDuration((AREA_BY_ID[factory.areaId]?.usualWaitHours ?? 6) * 60)}</span>
              </p>
            </section>
          ) : null}
          <section aria-labelledby="recent-h">
            <SectionTitle id="recent-h">Recent requests</SectionTitle>
            {recent.loading && !recent.data ? <p className="text-ink-2 text-[14px]">Loading...</p> : null}
            {recent.error ? <p className="text-ink-2 text-[14px]">{recent.error.unreachable ? "Server not reachable." : recent.error.message}</p> : null}
            {recent.data && mine.length === 0 ? <Empty title="No requests from this factory yet">When a line stops, report it here. Past requests and their outcomes appear in this list.</Empty> : null}
            <ul className="grid gap-2">
              {mine.map((r) => (
                <li key={r.id}>
                  <Link to={r.status === "dispatched" || r.status === "at-gate" || r.status === "fitting" || r.status === "running" ? `/track/${r.id}` : `/request/${r.id}`} className="block border border-ink bg-paper px-3 py-2 hover:bg-paper-2">
                    <span className="pn font-semibold">{r.partLabel}</span>
                    <span className="text-[13px] text-ink-2 block">
                      {fmtTime(r.lineDownAt)} · {statusLabel(r.status)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="how-h">
            <SectionTitle id="how-h">How options are ranked</SectionTitle>
            <ol className="text-[14px] grid gap-1 list-decimal pl-5">
              <li>Identify the part and every interchangeable equivalent.</li>
              <li>Find stock nearby and score how likely it is really on the shelf.</li>
              <li>Add reply time, travel at this hour and fitting time.</li>
              <li>Rank by expected time to restart, not distance.</li>
            </ol>
            <Link to="/how-it-works" className="text-[14px] underline mt-2 inline-block">
              See the engine, module by module
            </Link>
          </section>
        </aside>
      </div>
    </>
  );
}
