// Part number search: fuzzy autocomplete (fuse.js) with highlighted matches, plus the engine's own
// identification shown underneath (canonical part, confidence, equivalents with fit level).
import { useId, useMemo, useRef, useState } from "react";
import Fuse from "fuse.js";
import { CATALOGUE, FAMILY_LABEL, PART_BY_ID, identify, partLabel, type Part } from "@partping/shared";
import { highlightRuns } from "../lib/format.ts";

interface Entry {
  part: Part;
  label: string;
  aliases: string;
}

const ENTRIES: Entry[] = CATALOGUE.map((p) => ({ part: p, label: partLabel(p), aliases: p.aliases.join("  ") }));
let fuse: Fuse<Entry> | null = null;
function getFuse() {
  if (!fuse)
    fuse = new Fuse(ENTRIES, {
      keys: [
        { name: "label", weight: 3 },
        { name: "aliases", weight: 2 },
        { name: "part.name", weight: 1 },
      ],
      includeMatches: true,
      threshold: 0.38,
      ignoreLocation: true,
      minMatchCharLength: 2,
    });
  return fuse;
}

export function PartSearch({
  id,
  value,
  partId,
  onChange,
  error,
}: {
  id: string;
  value: string;
  partId: string | null;
  onChange: (text: string, partId: string | null) => void;
  error?: string;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const results = useMemo(() => {
    const q = value.trim();
    if (q.length < 2) return [];
    // the engine's parser first (it understands "6205 2rs"), then fuzzy suggestions
    const id = identify(q);
    const fz = getFuse().search(q, { limit: 8 });
    const out: { entry: Entry; ranges: [number, number][]; engine: boolean }[] = [];
    if (id.partId) {
      const e = ENTRIES.find((x) => x.part.id === id.partId)!;
      const r = fz.find((x) => x.item.part.id === id.partId);
      out.push({ entry: e, ranges: ((r?.matches?.find((m) => m.key === "label")?.indices ?? []) as [number, number][]).slice(), engine: true });
    }
    for (const r of fz) {
      if (out.some((o) => o.entry.part.id === r.item.part.id)) continue;
      out.push({ entry: r.item, ranges: (r.matches?.find((m) => m.key === "label")?.indices ?? []) as [number, number][], engine: false });
    }
    return out.slice(0, 8);
  }, [value]);
  const identification = useMemo(() => (partId ? identify(PART_BY_ID[partId]!.mpn) : value.trim().length >= 2 ? identify(value) : null), [partId, value]);
  const chosen = partId ? PART_BY_ID[partId] : identification?.partId ? PART_BY_ID[identification.partId] : null;
  const select = (e: Entry) => {
    onChange(e.label, e.part.id);
    setOpen(false);
  };
  return (
    <div className="relative">
      <input
        ref={inputRef}
        id={id}
        className="field pn !text-[17px]"
        value={value}
        placeholder="e.g. 6205 2RS, B52, LC1D18M7"
        autoComplete="off"
        spellCheck={false}
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-invalid={error ? "true" : undefined}
        aria-describedby={error ? `${id}-error` : `${id}-ident`}
        aria-activedescendant={open && results[active] ? `${listId}-${active}` : undefined}
        onChange={(e) => {
          onChange(e.target.value, null);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (!open || !results.length) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => (a + 1) % results.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => (a - 1 + results.length) % results.length);
          } else if (e.key === "Enter") {
            e.preventDefault();
            select(results[active]!.entry);
          } else if (e.key === "Escape") setOpen(false);
        }}
      />
      {open && results.length > 0 ? (
        <ul id={listId} role="listbox" className="absolute z-30 left-0 right-0 mt-1 bg-paper border border-ink max-h-[320px] overflow-y-auto scroll-thin" data-lenis-prevent>
          {results.map((r, i) => (
            <li
              key={r.entry.part.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={`px-3 py-2 cursor-pointer border-b border-rule ${i === active ? "bg-paper-2" : ""}`}
              onMouseDown={(e) => {
                e.preventDefault();
                select(r.entry);
              }}
              onMouseEnter={() => setActive(i)}
            >
              <div className="flex items-baseline gap-2">
                <span className="pn font-semibold">
                  {highlightRuns(r.entry.label, r.ranges).map((run, k) => (run.hit ? <mark key={k} className="bg-signal text-ink">{run.t}</mark> : <span key={k}>{run.t}</span>))}
                </span>
                {r.engine ? <span className="chip chip-ink !min-h-[18px] !text-[10px]">BEST MATCH</span> : null}
                <span className="ml-auto label !text-[10px]">{FAMILY_LABEL[r.entry.part.family]}</span>
              </div>
              <div className="text-[13px] text-ink-2 truncate">{r.entry.part.name}</div>
            </li>
          ))}
        </ul>
      ) : null}
      <div id={`${id}-ident`} className="mt-2 text-[13px] min-h-[20px]" aria-live="polite">
        {chosen ? (
          <span>
            <span className="text-ink-2">Identified as </span>
            <span className="pn font-semibold">{partLabel(chosen)}</span>
            <span className="text-ink-2"> · {chosen.name}</span>
            {identification && identification.equivalents.length ? (
              <span className="text-ink-2">
                {" "}
                · {identification.equivalents.filter((e) => e.fit === "exact").length} exact equivalents, {identification.equivalents.filter((e) => e.fit === "caveat").length} with a caveat
              </span>
            ) : null}
          </span>
        ) : value.trim().length >= 2 && identification && !identification.partId ? (
          <span className="text-ink-2">{identification.notes[identification.notes.length - 1]}</span>
        ) : null}
      </div>
    </div>
  );
}
