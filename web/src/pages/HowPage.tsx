import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { fmtDuration, fmtInr, fmtTime, type RequestListItem } from "@partping/shared";
import { api, ApiFailure } from "../lib/api.ts";
import { useApp } from "../lib/store.ts";
import { useDocumentTitle, useReducedMotion } from "../lib/hooks.ts";
import { PageHeader, SectionTitle } from "../components/ui.tsx";

interface Layer {
  key: string;
  title: string;
  modules: string;
  does: string;
  shows: { label: string; to: string };
  pulse: string[];
}

const LAYERS: Layer[] = [
  { key: "ui", title: "User interface", modules: "web: React pages", does: "Requester, holder and network desk views; live over server-sent events.", shows: { label: "Every page", to: "/request" }, pulse: ["clock"] },
  { key: "api", title: "API and validation", modules: "intake + zod", does: "Checks every request and reply; field errors go back inline.", shows: { label: "/request, /stock", to: "/request" }, pulse: ["intake"] },
  { key: "identify", title: "Part identification", modules: "identify", does: "Reads messy part text, finds the canonical part and its interchangeable equivalents.", shows: { label: "Autocomplete, fit stamps", to: "/request" }, pulse: ["identify"] },
  { key: "ingest", title: "Inventory ingestion", modules: "ingest", does: "Turns spreadsheets, exports and paper ledgers into clean stock lines.", shows: { label: "Cleaning report", to: "/stock" }, pulse: ["ingest"] },
  { key: "fresh", title: "Freshness and confidence", modules: "freshness", does: "Chance the part is really on the shelf, from age, habits and past accuracy.", shows: { label: "Last confirmed, Explain", to: "/request" }, pulse: ["freshness"] },
  { key: "reach", title: "Reach and routing", modules: "reach, isochrone", does: "Travel time over the road graph at this hour, per pickup mode; travel-time rings.", shows: { label: "Map rings, ETAs, route", to: "/request" }, pulse: ["reach"] },
  { key: "outlook", title: "Outlook and ranking", modules: "outlook, rank", does: "Adds reply, travel and fitting time as distributions; ranks by expected time to restart.", shows: { label: "P(in time), Filtered out", to: "/request" }, pulse: ["outlook", "rank"] },
  { key: "outreach", title: "Outreach", modules: "outreach", does: "Pings holders in parallel waves, parses one-line replies, reserves stock for 2 hours.", shows: { label: "Wave status, holder inbox", to: "/holder" }, pulse: ["outreach"] },
  { key: "fallback", title: "Fallback", modules: "fallback", does: "Equivalents with a caveat, repair routes, a safe workaround, out-of-area dealers.", shows: { label: "Fallback panel", to: "/request" }, pulse: ["fallback"] },
  { key: "track", title: "Fulfilment tracking", modules: "server tracking", does: "Pickup choice, moving runner, handover code at the gate, line restart.", shows: { label: "/track", to: "/request" }, pulse: ["tracking"] },
  { key: "learn", title: "Learning", modules: "learning", does: "Each outcome updates reply speed, reply rate and stock accuracy (moving averages).", shows: { label: "Track summary, scores", to: "/insights" }, pulse: ["learning"] },
  { key: "insights", title: "Insights and growth", modules: "insights, growth", does: "Fill rate, response times, thin spots, pooled spares and the network-effect curve.", shows: { label: "/insights, /grow", to: "/insights" }, pulse: ["insights", "growth"] },
];

type Pulse = { requestId: string; now: number; modules: Record<string, unknown> };

const isProb = (k: string) => /^(p|pInTime|pSuccess|confidence|fillRate|pFilled4h|pilotFive)$/.test(k);
function fmtValue(k: string, v: unknown): string {
  if (v === null || v === undefined) return "–";
  if (typeof v === "number") {
    if (isProb(k)) return `${Math.round(v * 100)}%`;
    if (/At$|^now$/.test(k) && v > 1e12) return fmtTime(v);
    if (/Minutes$|Min$|^minutes$|^p10$|^p90$/.test(k)) return fmtDuration(v);
    if (/Rs$|^costPerHour$|^rupeesSaved$/.test(k)) return fmtInr(Math.round(v));
    return String(Math.round(v * 100) / 100);
  }
  if (typeof v === "string" || typeof v === "boolean") return String(v);
  if (Array.isArray(v)) {
    if (!v.length) return "none";
    return v
      .slice(0, 4)
      .map((x) => (typeof x === "object" && x ? Object.values(x as Record<string, unknown>).filter((y) => typeof y !== "object").map((y, i) => fmtValue(Object.keys(x as object)[i] ?? "", y)).join(" ") : String(x)))
      .join("; ");
  }
  if (typeof v === "object") return Object.entries(v as Record<string, unknown>).map(([a, b]) => `${a} ${fmtValue(a, b)}`).join(", ");
  return String(v);
}

function Output({ data }: { data: unknown }) {
  if (data === null || data === undefined) return <p className="text-ink-2">Not reached by this request yet.</p>;
  if (typeof data !== "object") return <p className="mono">{String(data)}</p>;
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
      {Object.entries(data as Record<string, unknown>)
        .filter(([k]) => k !== "factors")
        .slice(0, 7)
        .map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-ink-2">{k}</dt>
            <dd className="mono break-words min-w-0">{fmtValue(k, v)}</dd>
          </div>
        ))}
    </dl>
  );
}

export default function HowPage() {
  useDocumentTitle("How it works");
  const lastRequestId = useApp((s) => s.lastRequestId);
  const reduced = useReducedMotion();
  const [pulse, setPulse] = useState<Pulse | null>(null);
  const [step, setStep] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearInterval(timer.current);
  }, []);

  const run = async () => {
    setBusy(true);
    setErr(null);
    try {
      let id = lastRequestId;
      if (!id) {
        const list = await api.get<RequestListItem[]>("/api/requests");
        id = list[0]?.id ?? null;
      }
      if (!id) {
        setErr("No request yet. Report a line down first, then come back.");
        return;
      }
      let p: Pulse;
      try {
        p = await api.get<Pulse>(`/api/requests/${id}/pulse`);
      } catch (e) {
        if (e instanceof ApiFailure && e.status === 404) {
          const list = await api.get<RequestListItem[]>("/api/requests");
          if (!list[0]) throw e;
          p = await api.get<Pulse>(`/api/requests/${list[0].id}/pulse`);
        } else throw e;
      }
      setPulse(p);
      if (timer.current) clearInterval(timer.current);
      if (reduced) {
        setStep(LAYERS.length - 1);
      } else {
        setStep(0);
        let i = 0;
        timer.current = setInterval(() => {
          i += 1;
          setStep(i);
          if (i >= LAYERS.length - 1 && timer.current) clearInterval(timer.current);
        }, 450);
      }
    } catch (e) {
      setErr(e instanceof ApiFailure ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader kicker="How it works" title="From a stopped line to a running one">
        <div className="grid gap-2 justify-items-start">
          <button className="btn btn-primary !min-h-[48px]" onClick={run} disabled={busy}>
            {busy ? "Running..." : "Run with my last request"}
          </button>
          <span className="text-[12px] text-ink-2 max-w-[36ch]">Lights each layer in order and shows what it really produced for that request.</span>
        </div>
      </PageHeader>
      {err ? (
        <p role="alert" className="border-l-4 border-alarm pl-3 mb-6">
          {err}{" "}
          <Link to="/request" className="underline">
            Report a line down
          </Link>
        </p>
      ) : null}
      {pulse ? (
        <p className="text-[14px] mb-4" role="status">
          Pulse for request <span className="mono">{pulse.requestId}</span> at {fmtTime(pulse.now)}.{" "}
          <Link className="underline" to={`/request/${pulse.requestId}`}>
            Open it
          </Link>
        </p>
      ) : null}

      <section aria-labelledby="arch-h">
        <SectionTitle id="arch-h">Architecture, layer by layer</SectionTitle>
        <ol className="grid gap-0">
          {LAYERS.map((l, i) => {
            const lit = pulse && step >= i;
            const current = pulse && step === i;
            return (
              <li key={l.key} className="grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-0 md:gap-4 relative">
                <div className={`border border-ink px-4 py-3 grid gap-1 ${lit ? "bg-signal" : "bg-paper"} ${current ? "outline-2 outline-ink" : ""} transition-colors duration-300`}>
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="mono text-[12px]">{String(i + 1).padStart(2, "0")}</span>
                    <h3 className="font-bold text-[16px]">{l.title}</h3>
                    <span className="mono text-[12px] ml-auto">{l.modules}</span>
                  </div>
                  <p className="text-[13px]">{l.does}</p>
                  <p className="text-[12px]">
                    Shows on:{" "}
                    <Link to={l.shows.to} className="underline">
                      {l.shows.label}
                    </Link>
                  </p>
                </div>
                <div className={`border border-ink border-t-0 md:border-t md:border-dashed px-4 py-3 text-[12px] ${pulse && lit ? "bg-paper" : "bg-paper/60 text-ink-2"}`} aria-live={current ? "polite" : undefined}>
                  {pulse && lit ? (
                    <div className="grid gap-2">
                      {l.pulse.map((k) => (
                        <div key={k}>
                          <p className="label mb-0.5">{k}</p>
                          <Output data={pulse.modules[k]} />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p>{pulse ? "..." : "Real output appears here when you run the pulse."}</p>
                  )}
                </div>
                {i < LAYERS.length - 1 ? (
                  <span className="h-4 w-px bg-ink mx-auto md:col-start-1 block" aria-hidden="true" />
                ) : null}
              </li>
            );
          })}
        </ol>
      </section>

      <section aria-labelledby="flow-h" className="mt-10 grid gap-4">
        <SectionTitle id="flow-h">The request flow, with its branches</SectionTitle>
        <ol className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {[
            ["Line down reported", "Part identified with equivalents. Options ranked by expected time to restart.", "Part not recognised: closest matches offered; nothing is guessed silently."],
            ["Wave 1 pinged", "Top 3 or 4 holders at once, 8 to 15 min timeout by urgency.", "All say no or stay silent: next wave goes out automatically."],
            ["Holder says yes", "Stock reserved for 2 hours. Other pings cancelled.", "Reservation lapses with no pickup: stock released, next option offered."],
            ["Pickup chosen", "Runner, holder delivers, or local tempo. Handover code issued.", "Holder closed for the chosen mode: that mode is greyed out with the reason."],
            ["At the gate", "Guard checks the 4-digit code from the slip.", "Wrong code: retry; attempts are counted on the request."],
            ["Line running", "Meter stops. Savings recorded. Holder scores and freshness update.", "Nobody has it: fallback panel with equivalents, repair and a safe workaround."],
          ].map(([t, main, branch], i) => (
            <li key={t} className="border border-ink bg-paper p-4 grid gap-2 content-start">
              <span className="label">Step {i + 1}</span>
              <h3 className="font-bold">{t}</h3>
              <p className="text-[13px]">{main}</p>
              <p className="text-[13px] border-l-2 border-ink pl-2 text-ink-2">
                <span className="font-semibold text-ink">Branch: </span>
                {branch}
              </p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="later-h" className="mt-10">
        <div className="border-2 border-dashed border-ink p-5 grid gap-2 max-w-[80ch]">
          <span className="label">Later phase, not in this pilot</span>
          <h2 id="later-h" className="font-bold text-[18px]">
            Payments
          </h2>
          <p className="text-[14px]">
            Today the requester and holder settle the way they already do: cash, credit account or invoice. A later phase would let the holder raise an invoice in the inbox and take payment at handover, with the delivery charge split by the pickup mode. Nothing in this pilot moves money.
          </p>
        </div>
      </section>
    </>
  );
}
