import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  PART_BY_ID,
  identify,
  ledgerEntry,
  partLabel,
  type ColumnMap,
  type HolderStockView,
  type ImportCommitResponse,
  type ImportPreviewResponse,
  type IngestReport,
  type IngestRow,
  type LedgerResponse,
  type MappedField,
  type RowOutcome,
} from "@partping/shared";
import sample from "../../../fixtures/messy-stock.csv?raw";
import { api, ApiFailure } from "../lib/api.ts";
import { useApp } from "../lib/store.ts";
import { useDocumentTitle, useResource, useSimNow } from "../lib/hooks.ts";
import { agoLabel, kindLabel, pct, styleLabel } from "../lib/format.ts";
import { Bar, Empty, ErrorState, FieldRow, Loading, PageHeader, SectionTitle, Segmented, Stat } from "../components/ui.tsx";

type Tab = "import" | "ledger" | "fresh";
const OUTCOME_LABEL: Record<RowOutcome, string> = { clean: "Clean", fixed: "Fixed automatically", "needs-look": "Needs a look", rejected: "Rejected" };
const OUTCOME_CHIP: Record<RowOutcome, string> = { clean: "chip", fixed: "chip chip-signal", "needs-look": "chip chip-ink", rejected: "chip chip-muted" };
const FIELDS: { key: MappedField; label: string }[] = [
  { key: "part", label: "Part" },
  { key: "qty", label: "Quantity" },
  { key: "price", label: "Price" },
  { key: "shelf", label: "Shelf" },
  { key: "date", label: "Last checked" },
  { key: "condition", label: "Condition" },
];

export default function StockPage() {
  useDocumentTitle("Stock list");
  const holderId = useApp((s) => s.holderId);
  const meta = useApp((s) => s.meta);
  const holder = meta?.holders.find((h) => h.id === holderId);
  const [tab, setTab] = useState<Tab>("import");
  return (
    <>
      <PageHeader kicker="Holder · stock list" title="Your stock, as it really is">
        <HolderSelectInline />
      </PageHeader>
      {holder ? (
        <p className="text-[14px] text-ink-2 -mt-2 mb-6">
          {holder.name} · {kindLabel(holder.kind)} · keeps stock as: {styleLabel(holder.stockStyle).toLowerCase()} · {holder.lines} lines listed · list accuracy {pct(holder.accuracy)}
        </p>
      ) : null}
      <div className="mb-6">
        <Segmented
          label="Stock tools"
          value={tab}
          onChange={setTab}
          options={[
            { value: "import", label: "Import a list" },
            { value: "ledger", label: "Ledger entry" },
            { value: "fresh", label: "Freshness" },
          ]}
        />
      </div>
      {tab === "import" ? <ImportTool holderId={holderId} /> : tab === "ledger" ? <LedgerTool holderId={holderId} /> : <FreshnessTool holderId={holderId} />}
    </>
  );
}

function HolderSelectInline() {
  const meta = useApp((s) => s.meta);
  const holderId = useApp((s) => s.holderId);
  const setHolderId = useApp((s) => s.setHolderId);
  const groups = useMemo(() => (["dealer", "factory", "repair"] as const).map((k) => ({ k, items: (meta?.holders ?? []).filter((h) => h.kind === k).sort((a, b) => a.name.localeCompare(b.name)) })), [meta]);
  return (
    <label className="grid gap-1">
      <span className="label">Stock of</span>
      <select className="field min-w-[260px]" value={holderId} onChange={(e) => setHolderId(e.target.value)}>
        {groups.map((g) => (
          <optgroup key={g.k} label={kindLabel(g.k)}>
            {g.items.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

interface RowFix {
  partId?: string;
  partText?: string;
  qtyRaw?: string;
  include?: boolean;
}

function ImportTool({ holderId }: { holderId: string }) {
  const [text, setText] = useState("");
  const [report, setReport] = useState<IngestReport | null>(null);
  const [mapping, setMapping] = useState<ColumnMap | null>(null);
  const [fixes, setFixes] = useState<Record<number, RowFix>>({});
  const [filter, setFilter] = useState<RowOutcome | "all">("all");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<ApiFailure | null>(null);
  const [result, setResult] = useState<ImportCommitResponse | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const preview = async (t = text, m: ColumnMap | null = mapping) => {
    setBusy("preview");
    setErr(null);
    setResult(null);
    try {
      const r = await api.post<ImportPreviewResponse>("/api/stock/import/preview", { holderId, text: t, mapping: m ?? undefined });
      setReport(r.report);
      setMapping(r.report.mapping);
      setFixes({});
    } catch (e) {
      setErr(e instanceof ApiFailure ? e : new ApiFailure(0, String(e)));
    } finally {
      setBusy(null);
    }
  };
  const loadSample = () => {
    setText(sample);
    setMapping(null);
    void preview(sample, null);
  };
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    const t = await f.text();
    setText(t);
    setMapping(null);
    void preview(t, null);
  };

  const effective = (r: IngestRow) => {
    const fx = fixes[r.row] ?? {};
    const partId = fx.partId ?? r.partId;
    const qtyRaw = fx.qtyRaw ?? r.qtyRaw;
    const qtyOk = fx.qtyRaw !== undefined ? /\d/.test(fx.qtyRaw) : r.qty !== null;
    const fixedByUser = (fx.partId !== undefined || fx.qtyRaw !== undefined) && !!partId && qtyOk;
    const auto = r.outcome === "clean" || r.outcome === "fixed";
    const include = fx.include ?? (auto || fixedByUser);
    return { partId, qtyRaw, include: include && !!partId && qtyOk, fixedByUser };
  };
  const rows = report?.rows ?? [];
  const toImport = rows.filter((r) => effective(r).include);
  const commit = async () => {
    setBusy("commit");
    setErr(null);
    try {
      const res = await api.post<ImportCommitResponse>("/api/stock/import/commit", {
        holderId,
        rows: toImport.map((r) => {
          const e = effective(r);
          return { row: r.row, partText: r.partText, partId: e.partId, qtyRaw: e.qtyRaw, priceRaw: r.priceRaw, shelf: r.shelf, condition: r.condition, confirmedAt: r.confirmedAt };
        }),
      });
      setResult(res);
    } catch (e) {
      setErr(e instanceof ApiFailure ? e : new ApiFailure(0, String(e)));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="grid gap-6">
      <section aria-labelledby="src-h" className="grid gap-3">
        <SectionTitle id="src-h">1. Bring the list as it is</SectionTitle>
        <p className="text-[14px] text-ink-2 max-w-[70ch]">Paste rows from a spreadsheet or billing export, or upload a CSV. Columns, spelling, units and dates can be messy: the cleaner reads them and shows every change it makes.</p>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary" onClick={loadSample} disabled={busy !== null}>
            Load the sample messy list (40 rows)
          </button>
          <button className="btn" onClick={() => fileRef.current?.click()} disabled={busy !== null}>
            Upload CSV
          </button>
          <input ref={fileRef} type="file" accept=".csv,.txt,.tsv,text/csv,text/plain" className="sr-only" aria-label="Upload a CSV file" onChange={(e) => onFile(e.target.files?.[0])} />
        </div>
        <FieldRow label="Or paste rows" htmlFor="paste" error={err?.fieldError("text")}>
          <textarea id="paste" className="field mono !text-[13px] min-h-[140px]" value={text} onChange={(e) => setText(e.target.value)} placeholder={"Item, Qty, Rate, Rack\n6205 2rs, approx 10, Rs 160, R1-1"} spellCheck={false} />
        </FieldRow>
        <div>
          <button className="btn btn-ink" disabled={!text.trim() || busy !== null} onClick={() => preview(text, null)}>
            {busy === "preview" ? "Reading..." : "Read the list"}
          </button>
        </div>
        {err && !err.fields.length ? (
          <p role="alert" className="border-l-4 border-alarm pl-3 text-[14px]">
            {err.message}
          </p>
        ) : null}
      </section>

      {report ? (
        <>
          <section aria-labelledby="map-h" className="grid gap-3">
            <SectionTitle id="map-h" right={<span className="text-[13px] text-ink-2">delimiter "{report.delimiter === "\t" ? "tab" : report.delimiter}" · {report.hasHeader ? "header row found" : "no header row"}</span>}>
              2. Check the columns
            </SectionTitle>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {FIELDS.map((f) => (
                <label key={f.key} className="grid gap-1">
                  <span className="label">{f.label}</span>
                  <select
                    className="field !text-[13px]"
                    value={mapping?.[f.key] ?? ""}
                    onChange={(e) => {
                      const next = { ...(mapping ?? report.mapping), [f.key]: e.target.value === "" ? null : Number(e.target.value) } as ColumnMap;
                      setMapping(next);
                      void preview(text, next);
                    }}
                  >
                    <option value="">Not in this list</option>
                    {(report.headers.length ? report.headers : (report.rows[0]?.cells ?? []).map((_, i) => `Column ${i + 1}`)).map((h, i) => (
                      <option key={i} value={i}>
                        {h || `Column ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </section>

          <section aria-labelledby="rep-h" className="grid gap-3">
            <SectionTitle id="rep-h">3. Cleaning report</SectionTitle>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {(Object.keys(OUTCOME_LABEL) as RowOutcome[]).map((o) => (
                <button key={o} className={`text-left border p-3 ${filter === o ? "border-ink border-2 bg-paper-2" : "border-ink bg-paper"}`} aria-pressed={filter === o} onClick={() => setFilter(filter === o ? "all" : o)}>
                  <span className="label block">{OUTCOME_LABEL[o]}</span>
                  <span className="mono text-[28px] font-bold">{report.counts[o]}</span>
                </button>
              ))}
            </div>
            <div className="border border-ink bg-paper overflow-x-auto">
              <table className="w-full text-[13px] min-w-[860px]">
                <caption className="sr-only">Rows read from the list and what the cleaner did</caption>
                <thead>
                  <tr className="border-b border-ink text-left">
                    <th className="px-3 py-2 font-semibold w-[44px]">Row</th>
                    <th className="px-3 py-2 font-semibold w-[150px]">Outcome</th>
                    <th className="px-3 py-2 font-semibold">As written</th>
                    <th className="px-3 py-2 font-semibold">Read as</th>
                    <th className="px-3 py-2 font-semibold">What happened</th>
                    <th className="px-3 py-2 font-semibold w-[70px]">Import</th>
                  </tr>
                </thead>
                <tbody>
                  {rows
                    .filter((r) => filter === "all" || r.outcome === filter)
                    .map((r) => (
                      <ReportRow key={r.row} r={r} fix={fixes[r.row] ?? {}} eff={effective(r)} onFix={(fx) => setFixes((all) => ({ ...all, [r.row]: { ...all[r.row], ...fx } }))} />
                    ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button className="btn btn-primary !min-h-[48px]" disabled={!toImport.length || busy !== null} onClick={commit}>
                {busy === "commit" ? "Importing..." : `Import ${toImport.length} rows`}
              </button>
              <span className="text-[13px] text-ink-2">Rows that need a look go in once you pick the part or give a count.</span>
            </div>
            {result ? (
              <div role="status" className="border-2 border-ink bg-paper p-4 grid gap-2">
                <p className="font-semibold">
                  Imported <span className="mono">{result.imported}</span> lines. They are searchable now.
                </p>
                {result.skipped.length ? (
                  <p className="text-[13px] text-ink-2">
                    Skipped {result.skipped.length}: {result.skipped.slice(0, 4).map((s) => `row ${s.row} (${s.reason})`).join("; ")}
                    {result.skipped.length > 4 ? "..." : ""}
                  </p>
                ) : null}
                {result.lines[0]?.partId ? (
                  <div className="flex flex-wrap gap-2">
                    {[...new Set(result.lines.map((l) => l.partId!))].slice(0, 4).map((pid) => (
                      <Link key={pid} className="btn btn-sm pn" to={`/request?part=${pid}`}>
                        Find {partLabel(PART_BY_ID[pid]!)}
                      </Link>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>
        </>
      ) : null}
    </div>
  );
}

function ReportRow({ r, fix, eff, onFix }: { r: IngestRow; fix: RowFix; eff: { partId: string | null; qtyRaw: string; include: boolean; fixedByUser: boolean }; onFix: (f: RowFix) => void }) {
  const [partInput, setPartInput] = useState("");
  const guess = useMemo(() => (partInput.trim().length >= 3 ? identify(partInput) : null), [partInput]);
  const needs = r.outcome === "needs-look";
  return (
    <tr className="border-b border-rule align-top">
      <td className="px-3 py-2 mono">{r.row}</td>
      <td className="px-3 py-2">
        <span className={OUTCOME_CHIP[r.outcome]}>{OUTCOME_LABEL[r.outcome]}</span>
        {eff.fixedByUser ? <span className="chip chip-signal mt-1">FIXED BY YOU</span> : null}
      </td>
      <td className="px-3 py-2 mono text-ink-2 break-all">{r.cells.join(" | ")}</td>
      <td className="px-3 py-2">
        {eff.partId ? <span className="pn font-semibold block">{partLabel(PART_BY_ID[eff.partId]!)}</span> : <span className="text-ink-2 block">part unknown</span>}
        <span className="mono">
          qty {r.qty ?? "?"}
          {r.qtyApprox ? " (approx)" : ""} · {r.price !== null ? `Rs ${r.price}` : "no price"} · {r.shelf || "no shelf"}
        </span>
        {r.confidence > 0 && r.confidence < 1 ? <span className="block text-ink-2">match {pct(r.confidence)}</span> : null}
      </td>
      <td className="px-3 py-2">
        <ul className="grid gap-0.5">
          {r.fixes.map((f, i) => (
            <li key={`f${i}`}>{f}</li>
          ))}
          {r.reasons.map((f, i) => (
            <li key={`r${i}`} className="text-ink-2">
              {f}
            </li>
          ))}
        </ul>
        {needs ? (
          <div className="grid gap-1 mt-2">
            <div className="flex gap-1 flex-wrap">
              <input className="field !min-h-[32px] !py-1 !text-[13px] pn max-w-[160px]" placeholder="Part number" aria-label={`Part for row ${r.row}`} value={partInput} onChange={(e) => setPartInput(e.target.value)} />
              <button className="btn btn-sm" disabled={!guess?.partId} onClick={() => guess?.partId && onFix({ partId: guess.partId })}>
                {guess?.partId ? `Use ${partLabel(PART_BY_ID[guess.partId]!)}` : "Use"}
              </button>
            </div>
            {r.qty === null ? <input className="field !min-h-[32px] !py-1 !text-[13px] mono max-w-[120px]" placeholder="Count" aria-label={`Quantity for row ${r.row}`} value={fix.qtyRaw ?? ""} onChange={(e) => onFix({ qtyRaw: e.target.value })} /> : null}
          </div>
        ) : null}
      </td>
      <td className="px-3 py-2">
        <input type="checkbox" className="w-4 h-4 accent-ink" aria-label={`Import row ${r.row}`} checked={eff.include} disabled={!eff.partId} onChange={(e) => onFix({ include: e.target.checked })} />
      </td>
    </tr>
  );
}

function LedgerTool({ holderId }: { holderId: string }) {
  const now = useSimNow(5000);
  const [part, setPart] = useState("");
  const [qty, setQty] = useState("");
  const [shelf, setShelf] = useState("");
  const [log, setLog] = useState<LedgerResponse[]>([]);
  const [err, setErr] = useState<ApiFailure | null>(null);
  const preview = useMemo(() => (part.trim() ? ledgerEntry(part, qty, shelf, now) : null), [part, qty, shelf, now]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      const r = await api.post<LedgerResponse>("/api/stock/ledger", { holderId, part, qty, shelf });
      setLog((l) => [r, ...l]);
      if (r.line) {
        setPart("");
        setQty("");
      }
    } catch (x) {
      setErr(x instanceof ApiFailure ? x : new ApiFailure(0, String(x)));
    }
  };
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <form onSubmit={submit} className="grid gap-4 content-start" noValidate>
        <p className="text-[14px] text-ink-2 max-w-[70ch]">For a paper register: type each line the way it is written. The cleaner reads it as you type.</p>
        <div className="grid sm:grid-cols-[1fr_140px_140px] gap-3">
          <FieldRow label="Part as written" htmlFor="lg-part" error={err?.fieldError("part")}>
            <input id="lg-part" className="field mono" value={part} onChange={(e) => setPart(e.target.value)} placeholder="brg 6205 zz" />
          </FieldRow>
          <FieldRow label="Qty" htmlFor="lg-qty" error={err?.fieldError("qty")}>
            <input id="lg-qty" className="field mono" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="2 nos" />
          </FieldRow>
          <FieldRow label="Shelf" htmlFor="lg-shelf">
            <input id="lg-shelf" className="field mono" value={shelf} onChange={(e) => setShelf(e.target.value)} placeholder="R2" />
          </FieldRow>
        </div>
        <div className="border border-ink bg-paper px-4 py-3 text-[14px] min-h-[64px]" aria-live="polite">
          {preview ? (
            <>
              <span className={OUTCOME_CHIP[preview.outcome]}>{OUTCOME_LABEL[preview.outcome]}</span>{" "}
              {preview.partId ? <span className="pn font-semibold">{partLabel(PART_BY_ID[preview.partId]!)}</span> : <span className="text-ink-2">part not recognised</span>}
              {preview.qty !== null ? <span className="mono"> × {preview.qty}</span> : null}
              <span className="block text-[13px] text-ink-2">{[...preview.fixes, ...preview.reasons].join(" · ")}</span>
            </>
          ) : (
            <span className="text-ink-2">The reading appears here.</span>
          )}
        </div>
        <div>
          <button className="btn btn-primary" type="submit" disabled={!part.trim()}>
            Add to stock
          </button>
        </div>
      </form>
      <aside>
        <SectionTitle>Added this session</SectionTitle>
        {log.length === 0 ? <p className="text-[14px] text-ink-2">Nothing yet.</p> : null}
        <ul className="grid gap-2">
          {log.map((l, i) => (
            <li key={i} className="border border-ink bg-paper px-3 py-2 text-[13px]">
              {l.line ? (
                <>
                  <span className="pn font-semibold">{partLabel(PART_BY_ID[l.line.partId!]!)}</span> × <span className="mono">{l.line.qty}</span> added
                </>
              ) : (
                <>
                  Not added: <span className="mono">{l.row.partText}</span> · {l.row.reasons.join("; ")}
                </>
              )}
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}

function FreshnessTool({ holderId }: { holderId: string }) {
  const now = useSimNow(5000);
  const res = useResource(() => api.get<HolderStockView>(`/api/holders/${holderId}/stock`), [holderId], (e) => e.type === "stock" && e.holderId === holderId);
  const [busy, setBusy] = useState(false);
  if (res.error && !res.data) return <ErrorState error={res.error} retry={res.reload} />;
  if (!res.data) return <Loading label="Loading stock" />;
  const lines = [...res.data.lines].filter((l) => l.partId).sort((a, b) => a.freshness - b.freshness);
  if (!lines.length) return <Empty title="No stock listed yet">Import a list or use ledger entry to add the first lines.</Empty>;
  const avg = lines.reduce((s, l) => s + l.freshness, 0) / lines.length;
  const confirmAll = async () => {
    setBusy(true);
    try {
      await api.post("/api/stock/recount", { holderId });
      res.reload();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Stat label="Lines" value={lines.length} />
        <Stat label="Average on-shelf chance" value={pct(avg)} highlight={avg >= 0.7} />
        <Stat label="Doubtful (< 50%)" value={lines.filter((l) => l.freshness < 0.5).length} />
        <Stat label="Not checked in 60 days" value={lines.filter((l) => now - l.lastConfirmedAt > 60 * 86400000).length} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn btn-primary" disabled={busy} onClick={confirmAll}>
          {busy ? "Saving..." : "Confirm all: I counted the shelf today"}
        </button>
        <span className="text-[13px] text-ink-2">Freshness falls as days pass since the last count, faster for parts that move often.</span>
      </div>
      <div className="border border-ink bg-paper overflow-x-auto">
        <table className="w-full text-[13px] min-w-[640px]">
          <caption className="sr-only">Stock lines by chance of being on the shelf</caption>
          <thead>
            <tr className="border-b border-ink text-left">
              <th className="px-3 py-2 font-semibold">Part</th>
              <th className="px-3 py-2 font-semibold">As written</th>
              <th className="px-3 py-2 font-semibold">Qty</th>
              <th className="px-3 py-2 font-semibold">Last confirmed</th>
              <th className="px-3 py-2 font-semibold w-[220px]">On the shelf</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.id} className="border-b border-rule">
                <td className="px-3 py-1.5 pn font-semibold">{l.partLabel}</td>
                <td className="px-3 py-1.5 mono text-ink-2">{l.rawText}</td>
                <td className="px-3 py-1.5 mono">{l.qtyRaw || "?"}</td>
                <td className="px-3 py-1.5">{agoLabel(l.lastConfirmedAt, now)}</td>
                <td className="px-3 py-1.5">
                  <span className="flex items-center gap-2"><span className="flex-1"><Bar value={l.freshness} label={pct(l.freshness)} highlight={l.freshness >= 0.7} /></span><span className="mono w-[40px] text-right">{pct(l.freshness)}</span></span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
