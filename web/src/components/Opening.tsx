// Opening sequence (~7 s). 3D on wide screens with WebGL, an SVG version otherwise. Skippable with the
// button or Esc, skipped entirely under prefers-reduced-motion, shown once per browser session, and it
// can be turned off from the Ctrl/Cmd+K palette.
import { Component, Suspense, lazy, useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useApp } from "../lib/store.ts";
import { hasWebGL, isSoftwareGL, mapPreference, useMediaQuery, useReducedMotion } from "../lib/hooks.ts";

const Scene3D = lazy(() => import("./opening/OpeningScene3D.tsx"));
const DURATION = 7200;
const SEEN_KEY = "partping-opening-seen";

const CAPTIONS: { at: number; text: string; sub?: string }[] = [
  { at: 0, text: "08:10, MIDC Hingna.", sub: "Line 2 at a fabrication unit." },
  { at: 1700, text: "The line stops.", sub: "Rs 18,000 an hour, from now." },
  { at: 2600, text: "One bearing. 6205-2RS.", sub: "Worth Rs 160." },
  { at: 3600, text: "PartPing looks nearby, by travel time.", sub: "Factory stores, dealers, repair shops." },
  { at: 5300, text: "Three holders have it.", sub: "Ping them all at once." },
];

class Boundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function Scene2D({ elapsed }: { elapsed: number }) {
  const stopped = elapsed > 1700;
  const glow = Math.min(1, Math.max(0, (elapsed - 2600) / 700));
  const r = elapsed < 3600 ? 0 : Math.min(1, (elapsed - 3600) / 2600) * 300;
  const holders: [number, number][] = [
    [470, 120],
    [170, 160],
    [520, 330],
  ];
  const run = (Math.min(elapsed, 1700) / 1000) * 70;
  return (
    <svg viewBox="0 0 680 420" className="w-full h-full" aria-hidden="true">
      <defs>
        <pattern id="hz" width="24" height="24" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="24" height="24" fill="#F2C200" />
          <rect width="12" height="24" fill="#111418" />
        </pattern>
        <clipPath id="belt">
          <rect x="190" y="196" width="300" height="40" />
        </clipPath>
      </defs>
      {r > 0 ? <circle cx="340" cy="216" r={r} fill="#F2C200" fillOpacity="0.3" stroke="#111418" strokeWidth="2" /> : null}
      {[...holders, [90, 330], [600, 60], [300, 380], [610, 220]].map(([x, y], i) => {
        const lit = i < 3 && Math.hypot(x! - 340, y! - 216) < r;
        return (
          <g key={i}>
            <line x1={x} x2={x} y1={y! + 10} y2={y! + 28} stroke="#111418" strokeWidth="2" />
            <rect x={x! - 10} y={y! - 10} width="20" height="20" fill={lit ? "#F2C200" : i < 3 ? "#FAFAF7" : "#111418"} stroke="#111418" strokeWidth="2" />
          </g>
        );
      })}
      <rect x="190" y="196" width="300" height="40" fill="#FAFAF7" stroke="#111418" strokeWidth="2" />
      <g clipPath="url(#belt)">
        {[0, 1, 2, 3, 4].map((i) => (
          <rect key={i} x={190 + ((i * 70 + run) % 350) - 30} y="202" width="28" height="28" fill="none" stroke="#111418" strokeWidth="2" />
        ))}
      </g>
      {stopped ? <rect x="186" y="244" width="308" height="14" fill="url(#hz)" stroke="#111418" /> : null}
      <circle cx="505" cy="216" r="14" fill="none" stroke="#111418" strokeWidth="6" />
      <circle cx="505" cy="216" r="14" fill="none" stroke="#F2C200" strokeWidth="4" opacity={glow} />
    </svg>
  );
}

export function Opening() {
  const enabled = useApp((s) => s.openingEnabled);
  const reduced = useReducedMotion();
  const wide = useMediaQuery("(min-width: 900px)");
  const [show, setShow] = useState(() => {
    try {
      return !sessionStorage.getItem(SEEN_KEY);
    } catch {
      return true;
    }
  });
  const [elapsed, setElapsed] = useState(0);
  const t0 = useRef(performance.now());
  const skipRef = useRef<HTMLButtonElement>(null);
  const active = show && enabled && !reduced;

  const finish = () => {
    try {
      sessionStorage.setItem(SEEN_KEY, "1");
    } catch {
      /* private mode */
    }
    setShow(false);
  };

  useEffect(() => {
    if (!active) return;
    t0.current = performance.now();
    skipRef.current?.focus();
    let raf = 0;
    const tick = () => {
      const e = performance.now() - t0.current;
      setElapsed(e);
      if (e >= DURATION) finish();
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
    };
  }, [active]);

  const caption = [...CAPTIONS].reverse().find((c) => elapsed >= c.at) ?? CAPTIONS[0]!;
  const flat = <Scene2D elapsed={elapsed} />;
  return (
    <AnimatePresence>
      {active ? (
        <motion.div
          key="opening"
          className="fixed inset-0 z-[100] bg-paper"
          role="dialog"
          aria-modal="true"
          aria-label="Opening: a line stops and PartPing finds the part nearby"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.5 } }}
        >
          <div className="absolute inset-0">
            {wide && hasWebGL() && (!isSoftwareGL() || mapPreference() === "3d") ? (
              <Boundary fallback={flat}>
                <Suspense fallback={flat}>
                  <Scene3D t0={t0.current} />
                </Suspense>
              </Boundary>
            ) : (
              <div className="absolute inset-0 flex items-center justify-center p-4">{flat}</div>
            )}
          </div>
          {elapsed > 1700 && elapsed < 3600 ? <div className="hazard absolute top-0 left-0 right-0 h-[14px]" aria-hidden="true" /> : null}
          <div className="absolute left-4 right-4 bottom-6 sm:left-10 sm:bottom-10 flex items-end justify-between gap-4 flex-wrap">
            <AnimatePresence mode="wait">
              <motion.div key={caption.text} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }} className="bg-paper border border-ink px-4 py-3 max-w-[560px]" aria-live="polite">
                <p className="text-[22px] sm:text-[30px] font-bold leading-tight">{caption.text}</p>
                {caption.sub ? <p className="text-[15px] text-ink-2 mt-1">{caption.sub}</p> : null}
              </motion.div>
            </AnimatePresence>
            <div className="flex items-center gap-3">
              <span className="h-[4px] w-[120px] bg-paper border border-ink relative" aria-hidden="true">
                <span className="absolute left-0 top-0 bottom-0 bg-ink" style={{ width: `${Math.min(100, (elapsed / DURATION) * 100)}%` }} />
              </span>
              <button ref={skipRef} className="btn" onClick={finish}>
                Skip intro <span className="mono text-[12px] text-ink-2">Esc</span>
              </button>
            </div>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
