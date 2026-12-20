import { useEffect, useId, useRef, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { ApiFailure } from "../lib/api.ts";

export function PageHeader({ kicker, title, children }: { kicker: string; title: ReactNode; children?: ReactNode }) {
  return (
    <header className="rule-b pb-4 mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <p className="label">{kicker}</p>
        <h1 className="text-[28px] leading-[36px] sm:text-[32px] sm:leading-[40px] font-bold tracking-tight">{title}</h1>
      </div>
      {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}
    </header>
  );
}

export function SectionTitle({ children, right, id }: { children: ReactNode; right?: ReactNode; id?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 rule-t pt-3 mb-3">
      <h2 id={id} className="text-[15px] font-bold uppercase tracking-[0.06em]">
        {children}
      </h2>
      {right}
    </div>
  );
}

export function Stat({ label, value, sub, alarm, highlight }: { label: string; value: ReactNode; sub?: ReactNode; alarm?: boolean; highlight?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="label">{label}</p>
      <p className={`mono text-[24px] leading-[32px] font-semibold ${alarm ? "text-alarm" : ""}`}>
        {highlight ? <span className="bg-signal px-1">{value}</span> : value}
      </p>
      {sub ? <p className="text-[13px] text-ink-2">{sub}</p> : null}
    </div>
  );
}

export function Loading({ label = "Loading", lines = 3 }: { label?: string; lines?: number }) {
  return (
    <div role="status" aria-live="polite" className="py-4">
      <p className="label mb-3">{label}...</p>
      <div className="space-y-2">
        {Array.from({ length: lines }, (_, i) => (
          <div key={i} className="skeleton h-6 border border-rule-2" style={{ width: `${92 - i * 14}%` }} />
        ))}
      </div>
    </div>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="border border-dashed border-ink-3 px-6 py-8 bg-paper">
      <p className="font-semibold text-[16px]">{title}</p>
      {children ? <div className="text-ink-2 text-[14px] mt-1 max-w-[60ch]">{children}</div> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ error, retry }: { error: ApiFailure; retry?: () => void }) {
  const down = error.unreachable;
  return (
    <div role="alert" className="border border-ink bg-paper px-6 py-6">
      <p className="label">{down ? "Server not reachable" : `Error ${error.status}`}</p>
      <p className="font-semibold text-[16px] mt-1">{down ? "PartPing's server is not answering." : error.message}</p>
      <p className="text-ink-2 text-[14px] mt-1">
        {down ? "Start it with npm run dev (or npm start after a build), then retry. Nothing you typed has been lost." : "Try again; if it keeps happening, reload the page."}
      </p>
      {retry ? (
        <button className="btn mt-4" onClick={retry}>
          Retry
        </button>
      ) : null}
    </div>
  );
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  size = "md",
}: {
  label: string;
  value: T;
  options: { value: T; label: string; title?: string }[];
  onChange: (v: T) => void;
  size?: "sm" | "md";
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const idx = options.findIndex((o) => o.value === value);
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex border border-ink bg-paper max-w-full overflow-x-auto scroll-thin">
      {options.map((o, i) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            role="radio"
            aria-checked={active}
            tabIndex={active || (idx < 0 && i === 0) ? 0 : -1}
            title={o.title}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                e.preventDefault();
                const n = (i + (e.key === "ArrowRight" ? 1 : -1) + options.length) % options.length;
                onChange(options[n]!.value);
                refs.current[n]?.focus();
              }
            }}
            className={`${size === "sm" ? "min-h-[32px] px-2.5 text-[13px]" : "min-h-[40px] px-3 text-[14px]"} font-semibold whitespace-nowrap border-r border-ink last:border-r-0 ${active ? "bg-ink text-paper" : "hover:bg-paper-2"}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Drawer({ open, onClose, title, children, width = 520 }: { open: boolean; onClose: () => void; title: string; children: ReactNode; width?: number }) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && panel.current) {
        const f = panel.current.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
        if (!f.length) return;
        const first = f[0]!;
        const last = f[f.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      prev?.focus();
    };
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-50">
          <motion.div className="absolute inset-0 bg-ink/30" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby={id}
            tabIndex={-1}
            className="absolute right-0 top-0 h-full bg-paper border-l border-ink overflow-y-auto scroll-thin outline-none"
            style={{ width: `min(${width}px, 100vw)` }}
            initial={{ x: 40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 40, opacity: 0 }}
            transition={{ type: "tween", ease: [0.22, 1, 0.36, 1], duration: 0.28 }}
            data-lenis-prevent
          >
            <div className="sticky top-0 bg-paper rule-b px-6 py-4 flex items-center justify-between gap-4 z-10">
              <h2 id={id} className="font-bold text-[18px]">
                {title}
              </h2>
              <button className="btn btn-sm" onClick={onClose} aria-label="Close">
                Close <span className="mono text-ink-2">Esc</span>
              </button>
            </div>
            <div className="px-6 py-5">{children}</div>
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>
  );
}

export function FieldRow({ label, htmlFor, error, hint, children }: { label: string; htmlFor: string; error?: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <label htmlFor={htmlFor} className="label block mb-1">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} className="text-alarm text-[13px] mt-1 font-semibold" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-ink-2 text-[13px] mt-1">{hint}</p>
      ) : null}
    </div>
  );
}

export function Bar({ value, max = 1, label, highlight }: { value: number; max?: number; label?: string; highlight?: boolean }) {
  const w = Math.max(0, Math.min(1, value / max));
  return (
    <div className="h-2 w-full border border-ink bg-paper" role="img" aria-label={label ?? `${Math.round(w * 100)}%`}>
      <div className={`h-full ${highlight ? "bg-signal" : "bg-ink"}`} style={{ width: `${w * 100}%` }} />
    </div>
  );
}
