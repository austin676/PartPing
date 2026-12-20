import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Fuse from "fuse.js";
import { AnimatePresence, motion } from "framer-motion";
import { CATALOGUE, partLabel } from "@partping/shared";
import { useApp } from "../lib/store.ts";
import { api } from "../lib/api.ts";
import { kindLabel, highlightRuns } from "../lib/format.ts";
import { NAV } from "./TopBar.tsx";

interface Item {
  id: string;
  group: "Pages" | "Actions" | "Parts" | "Holders";
  label: string;
  sub: string;
  keywords: string;
  run: () => void;
}

export function CommandPalette() {
  const open = useApp((s) => s.paletteOpen);
  const setOpen = useApp((s) => s.setPaletteOpen);
  const meta = useApp((s) => s.meta);
  const openingEnabled = useApp((s) => s.openingEnabled);
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(!useApp.getState().paletteOpen);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setOpen]);

  useEffect(() => {
    if (open) {
      setQ("");
      setActive(0);
      setTimeout(() => input.current?.focus(), 10);
    }
  }, [open]);

  const items = useMemo<Item[]>(() => {
    const close = () => setOpen(false);
    const clock = (patch: object) => api.post("/api/clock", patch).then((c) => useApp.getState().setClock(c as never)).catch(() => {});
    const list: Item[] = [
      ...NAV.map((n) => ({ id: `page-${n.to}`, group: "Pages" as const, label: n.label, sub: n.to, keywords: n.label, run: () => (navigate(n.to), close()) })),
      {
        id: "act-opening",
        group: "Actions",
        label: openingEnabled ? "Turn off the opening sequence" : "Turn on the opening sequence",
        sub: "Plays on every page load",
        keywords: "opening intro animation intro",
        run: () => (useApp.getState().setOpeningEnabled(!openingEnabled), close()),
      },
      { id: "act-play", group: "Actions", label: "Play / pause the simulation clock", sub: "Drives simulated holder replies and deliveries", keywords: "clock pause play time", run: () => (clock({ playing: !useApp.getState().clock.playing }), close()) },
      { id: "act-60", group: "Actions", label: "Clock speed 60x", sub: "One real second is one minute", keywords: "speed fast clock 60", run: () => (clock({ speed: 60 }), close()) },
      { id: "act-10", group: "Actions", label: "Clock speed 10x", sub: "Default demo speed", keywords: "speed clock 10", run: () => (clock({ speed: 10 }), close()) },
      { id: "act-1", group: "Actions", label: "Clock speed 1x", sub: "Real time", keywords: "speed clock real 1", run: () => (clock({ speed: 1 }), close()) },
      { id: "role-req", group: "Actions", label: "Switch role: Requester", sub: "Maintenance engineer at a factory", keywords: "role requester", run: () => (useApp.getState().setRole("requester"), navigate("/request"), close()) },
      { id: "role-hold", group: "Actions", label: "Switch role: Holder", sub: "Dealer, factory stores or repair shop", keywords: "role holder", run: () => (useApp.getState().setRole("holder"), navigate("/holder"), close()) },
      { id: "role-desk", group: "Actions", label: "Switch role: Network desk", sub: "Pilot coordinator", keywords: "role desk network", run: () => (useApp.getState().setRole("desk"), navigate("/network"), close()) },
    ];
    for (const p of CATALOGUE) list.push({ id: `part-${p.id}`, group: "Parts", label: partLabel(p), sub: p.name, keywords: `${p.mpn} ${p.aliases.join(" ")} ${p.brand ?? ""}`, run: () => (navigate(`/request?part=${encodeURIComponent(p.id)}`), close()) });
    for (const h of meta?.holders ?? [])
      list.push({
        id: `holder-${h.id}`,
        group: "Holders",
        label: h.name,
        sub: `${kindLabel(h.kind)} · ${meta?.areas.find((a) => a.id === h.areaId)?.name ?? h.areaId}`,
        keywords: `${h.subtype} ${h.contact.name}`,
        run: () => {
          if (useApp.getState().role === "holder") {
            useApp.getState().setHolderId(h.id);
            navigate("/holder");
          } else navigate(`/network?holder=${h.id}`);
          close();
        },
      });
    return list;
  }, [meta, navigate, openingEnabled, setOpen]);

  const fuse = useMemo(() => new Fuse(items, { keys: [{ name: "label", weight: 3 }, "keywords", "sub"], includeMatches: true, threshold: 0.35, ignoreLocation: true }), [items]);
  const results = useMemo(() => {
    if (!q.trim()) return items.filter((i) => i.group === "Pages" || i.group === "Actions").map((item) => ({ item, ranges: [] as [number, number][] }));
    return fuse.search(q, { limit: 24 }).map((r) => ({ item: r.item, ranges: (r.matches?.find((m) => m.key === "label")?.indices ?? []) as [number, number][] }));
  }, [q, fuse, items]);

  useEffect(() => setActive(0), [q]);

  return (
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-[60] flex items-start justify-center pt-[10vh] px-4">
          <motion.div className="absolute inset-0 bg-ink/30" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)} />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Command palette"
            className="relative w-full max-w-[640px] bg-paper border border-ink"
            initial={{ y: -8, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -8, opacity: 0 }}
            transition={{ duration: 0.18 }}
            onKeyDown={(e) => {
              if (e.key === "Escape") setOpen(false);
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((a) => Math.min(results.length - 1, a + 1));
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(0, a - 1));
              }
              if (e.key === "Enter") results[active]?.item.run();
            }}
          >
            <input
              ref={input}
              className="w-full px-4 py-4 text-[16px] bg-transparent rule-b outline-none focus-visible:!shadow-none focus-visible:!outline-none"
              placeholder="Go to a page, part number or holder..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search pages, parts and holders"
              role="combobox"
              aria-expanded="true"
              aria-controls="palette-list"
              aria-activedescendant={results[active] ? `pal-${results[active]!.item.id}` : undefined}
            />
            <ul id="palette-list" role="listbox" className="max-h-[50vh] overflow-y-auto scroll-thin" data-lenis-prevent>
              {results.length === 0 ? <li className="px-4 py-6 text-ink-2">Nothing matches "{q}".</li> : null}
              {results.map(({ item, ranges }, i) => (
                <li
                  key={item.id}
                  id={`pal-${item.id}`}
                  role="option"
                  aria-selected={i === active}
                  className={`px-4 py-2 flex items-baseline gap-3 cursor-pointer border-b border-rule ${i === active ? "bg-paper-2" : ""}`}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => item.run()}
                >
                  <span className="label w-[64px] shrink-0">{item.group}</span>
                  <span className={`font-semibold ${item.group === "Parts" ? "pn" : ""}`}>
                    {highlightRuns(item.label, ranges).map((r, k) => (r.hit ? <mark key={k} className="bg-signal text-ink">{r.t}</mark> : <span key={k}>{r.t}</span>))}
                  </span>
                  <span className="text-ink-2 text-[13px] truncate">{item.sub}</span>
                </li>
              ))}
            </ul>
            <p className="px-4 py-2 text-[12px] text-ink-2 rule-t">Arrow keys to move, Enter to open, Esc to close</p>
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>
  );
}
